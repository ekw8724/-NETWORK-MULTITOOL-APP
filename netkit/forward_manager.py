"""Port Forwarding Manager and Proxy Jump Chaining for Net Toolkit.

Features:
- Live management of Local (L), Remote (R), and Dynamic SOCKS (D) tunnels.
- Loopback socket verification for local forwards, ensuring verified=True only upon successful socket probe.
- Clear warning indicator for remote forwards that cannot be client-verified ("unverified by client").
- Proxy Jump multi-hop chaining with explicit error identification for failing hops.
"""

from __future__ import annotations

import asyncio
import socket
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from .inputs import ValidationError, check_forward_spec, check_local_port_available
from .tools.ssh import ASYNCSSH_AVAILABLE, map_ssh_error, parse_ssh_target


@dataclass
class ForwardRule:
    id: str
    spec: str
    fwd_type: str  # "L", "R", "D"
    listen_port: int
    target_host: Optional[str] = None
    target_port: Optional[int] = None
    status: str = "stopped"  # "active", "stopped", "failed", "unverified_warning"
    verified: bool = False
    verified_reason: str = ""
    error_message: Optional[str] = None


class ForwardManager:
    """Manages active and saved port forwarding tunnels on SSH connections."""

    def __init__(self):
        self._rules: Dict[str, ForwardRule] = {}
        self._active_listeners: Dict[str, Any] = {}

    def create_rule(self, spec: str) -> ForwardRule:
        """Parses and validates a forward specification into a rule."""
        fwd_type, p1, h2, p2 = check_forward_spec(spec, check_local_bind=False)
        rid = str(uuid.uuid4())[:8]
        rule = ForwardRule(
            id=rid,
            spec=spec,
            fwd_type=fwd_type,
            listen_port=p1,
            target_host=h2,
            target_port=p2,
        )
        self._rules[rid] = rule
        return rule

    async def start_forward(self, rule_id: str, conn: Any) -> ForwardRule:
        """Starts a forward rule on an active asyncssh connection and verifies reachability."""
        rule = self._rules.get(rule_id)
        if not rule:
            raise ValidationError(f"Forward rule '{rule_id}' not found")

        try:
            if rule.fwd_type == "L":
                # Check local port is free
                check_local_port_available(rule.listen_port)
                listener = await conn.forward_local_port(
                    "127.0.0.1", rule.listen_port, rule.target_host, rule.target_port
                )
                self._active_listeners[rule.id] = listener

                # Verify via loopback probe
                loopback_ok = await self._verify_local_tunnel(rule.listen_port)
                if loopback_ok:
                    rule.status = "active"
                    rule.verified = True
                    rule.verified_reason = f"Verified: Loopback connection to 127.0.0.1:{rule.listen_port} succeeded."
                else:
                    rule.status = "failed"
                    rule.verified = False
                    rule.verified_reason = "Failed: Loopback socket connection test failed."

            elif rule.fwd_type == "D":
                check_local_port_available(rule.listen_port)
                listener = await conn.forward_socks("127.0.0.1", rule.listen_port)
                self._active_listeners[rule.id] = listener

                loopback_ok = await self._verify_local_tunnel(rule.listen_port)
                rule.status = "active" if loopback_ok else "failed"
                rule.verified = loopback_ok
                rule.verified_reason = "Verified: SOCKS listener active" if loopback_ok else "Failed: SOCKS bind test failed"

            elif rule.fwd_type == "R":
                listener = await conn.forward_remote_port(
                    "0.0.0.0", rule.listen_port, rule.target_host, rule.target_port
                )
                self._active_listeners[rule.id] = listener
                # Remote forward cannot be probed directly from client
                rule.status = "unverified_warning"
                rule.verified = False
                rule.verified_reason = "Server accepted remote forward [unverified by client]"

        except Exception as exc:
            rule.status = "failed"
            rule.verified = False
            rule.error_message = map_ssh_error(exc)
            rule.verified_reason = f"Failed: {rule.error_message}"

        return rule

    async def _verify_local_tunnel(self, port: int) -> bool:
        """Attempts loopback connect to the local listen port."""
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.settimeout(1.5)
            res = s.connect_ex(("127.0.0.1", port))
            s.close()
            return res == 0
        except Exception:
            return False

    def stop_forward(self, rule_id: str) -> bool:
        """Closes forward listener cleanly."""
        listener = self._active_listeners.pop(rule_id, None)
        rule = self._rules.get(rule_id)
        if listener:
            try:
                listener.close()
            except Exception:
                pass
        if rule:
            rule.status = "stopped"
            rule.verified = False
            return True
        return False

    def list_rules(self) -> List[ForwardRule]:
        return list(self._rules.values())


# ==============================================================================
# Proxy Jump Tunneling Helper
# ==============================================================================
async def connect_proxy_jump(
    jump_host_str: str,
    target_host_str: str,
    password: Optional[str] = None,
    key_file: Optional[str] = None,
    passphrase: Optional[str] = None,
    timeout: int = 10,
) -> Tuple[Any, Dict[str, Any]]:
    """Establishes an SSH connection through a jump host, identifying failing hops."""
    if not ASYNCSSH_AVAILABLE:
        raise RuntimeError("asyncssh library required for proxy jump")

    import asyncssh  # type: ignore

    # 1. Parse Hop 1 (Jump Host)
    j_user, j_host, j_port = parse_ssh_target(jump_host_str)
    # 2. Parse Hop 2 (Destination)
    t_user, t_host, t_port = parse_ssh_target(target_host_str)

    # Connect to Hop 1
    try:
        jump_conn = await asyncio.wait_for(
            asyncssh.connect(
                j_host,
                port=j_port,
                username=j_user,
                password=password,
                client_keys=[key_file] if key_file else None,
                passphrase=passphrase,
                known_hosts=None,
            ),
            timeout=timeout,
        )
    except Exception as je:
        raise ValidationError(f"Proxy jump failed at hop 1 ({j_host}): {map_ssh_error(je)}")

    # Connect to Hop 2 through Hop 1 tunnel
    try:
        dest_conn = await asyncio.wait_for(
            asyncssh.connect(
                t_host,
                port=t_port,
                username=t_user,
                password=password,
                client_keys=[key_file] if key_file else None,
                passphrase=passphrase,
                tunnel=jump_conn,
                known_hosts=None,
            ),
            timeout=timeout,
        )
        return dest_conn, {
            "status": "verified",
            "verified": True,
            "hop1": f"{j_user}@{j_host}:{j_port}",
            "hop2": f"{t_user}@{t_host}:{t_port}",
        }
    except Exception as de:
        jump_conn.close()
        raise ValidationError(f"Proxy jump failed at destination ({t_host}): {map_ssh_error(de)}")
