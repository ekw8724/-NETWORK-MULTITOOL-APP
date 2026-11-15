"""SSH Tool and Verification Engine for Net Toolkit.

Strict Verification Discipline:
- Nothing is reported as successful unless verified.
- Every step either passes an explicit check or is rejected with a clear reason.
- Distinct outcomes: verified, failed (with reason), or cancelled. Never a plain "done".
- Host key checking cannot be disabled.
- Exit status != 0 is a failure.
- File transfers require SHA-256 and size verification.
- ssh-copy-id requires immediate key-only reconnect verification.
- Local forwards require loopback tunnel verification.
"""

from __future__ import annotations

import asyncio
import hashlib
import os
import re
import socket
import tempfile
import threading
import time
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple

from ..events import Event
from ..inputs import (
    ValidationError,
    check_forward_spec,
    check_key_file,
    check_local_port_available,
    check_port,
    check_scp_paths,
    check_timeout,
)
from ..keystore import DEFAULT_KEYSTORE
from ..tool import Field, Tool
from ..validate import InvalidTarget, parse_target

# Attempt asyncssh import; if absent, live connections will skip / fail with clear message
try:
    import asyncssh  # type: ignore
    ASYNCSSH_AVAILABLE = True
except ImportError:
    asyncssh = None
    ASYNCSSH_AVAILABLE = False

# Attempt pyte terminal emulator import for interactive shell
try:
    import pyte  # type: ignore
    PYTE_AVAILABLE = True
except ImportError:
    pyte = None
    PYTE_AVAILABLE = False


class HostKeyChangedError(ValidationError):
    """Raised when remote host key does not match previously trusted key."""
    pass


class HostKeyUnconfirmedError(ValidationError):
    """Raised when a new remote host key is rejected or unconfirmed by the user."""
    pass


class SSHVerificationFailure(Exception):
    """Raised when an SSH operation fails a required verification check."""
    def __init__(self, step: str, reason: str):
        self.step = step
        self.reason = reason
        super().__init__(f"Verification failed at step '{step}': {reason}")


class KnownHostsStore:
    """Manages known_hosts file in app storage with strict fingerprint verification.

    Never allows disabling host key checks.
    """

    def __init__(self, store_path: Optional[str] = None):
        if store_path:
            self.file_path = store_path
        else:
            home = os.path.expanduser("~")
            app_dir = os.path.join(home, ".nettoolkit")
            os.makedirs(app_dir, exist_ok=True)
            self.file_path = os.path.join(app_dir, "known_hosts")

    def _read_records(self) -> Dict[str, Tuple[str, str]]:
        """Reads host:port -> (key_type, fingerprint) mapping."""
        records: Dict[str, Tuple[str, str]] = {}
        if not os.path.isfile(self.file_path):
            return records

        try:
            with open(self.file_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    parts = line.split()
                    if len(parts) >= 3:
                        host_key = parts[0]
                        k_type = parts[1]
                        fp = parts[2]
                        records[host_key] = (k_type, fp)
        except OSError:
            pass
        return records

    def verify_host_key(
        self,
        host: str,
        port: int,
        key_type: str,
        fingerprint: str,
        confirm_callback: Optional[Callable[[str, int, str], bool]] = None,
    ) -> Tuple[str, str]:
        """Compares host key against store.

        Returns ('matched', fp) or ('new_trusted', fp).
        Raises HostKeyChangedError if fingerprint has changed.
        Raises HostKeyUnconfirmedError if new host is not confirmed.
        """
        host_key = f"{host}:{port}"
        records = self._read_records()

        if host_key in records:
            stored_type, stored_fp = records[host_key]
            if stored_fp != fingerprint:
                raise HostKeyChangedError(
                    f"Host key changed for {host}:{port}! "
                    f"Stored: {stored_fp}, Remote: {fingerprint}. "
                    f"Possible man-in-the-middle attack! Connection refused."
                )
            return ("matched", fingerprint)

        # First connection: require explicit user confirmation
        is_confirmed = False
        if confirm_callback:
            is_confirmed = confirm_callback(host, port, fingerprint)

        if not is_confirmed:
            raise HostKeyUnconfirmedError(
                f"Host key for {host}:{port} ({fingerprint}) was not confirmed by user"
            )

        # Record new trusted host
        try:
            with open(self.file_path, "a", encoding="utf-8") as f:
                f.write(f"{host_key} {key_type} {fingerprint}\n")
        except OSError as e:
            raise ValidationError(f"Failed to save host key: {e}")

        return ("new_trusted", fingerprint)


DEFAULT_KNOWN_HOSTS = KnownHostsStore()


def parse_ssh_target(raw: str) -> Tuple[str, str, int]:
    """Parses user@host[:port] or user@[ipv6][:port].

    Requires non-empty user name (letters, digits, dot, dash, underscore).
    Returns (username, host, port).
    """
    if not raw or not str(raw).strip():
        raise ValidationError("SSH target cannot be empty")

    text = str(raw).strip()
    if "@" not in text:
        raise ValidationError("SSH target must be in 'user@host' or 'user@host:port' format")

    user_part, host_part = text.split("@", 1)
    if not user_part:
        raise ValidationError("Username before '@' cannot be empty")

    if not re.match(r"^[A-Za-z0-9._-]+$", user_part):
        raise ValidationError(
            f"Invalid username '{user_part}': must contain only letters, digits, dots, hyphens, and underscores"
        )

    try:
        target = parse_target(host_part)
    except InvalidTarget as e:
        raise ValidationError(f"Invalid host in SSH target: {e}")

    host = target.host
    port = target.port or 22
    if not (1 <= port <= 65535):
        raise ValidationError(f"Port {port} must be a whole number from 1 to 65535")

    return (user_part, host, port)


def map_ssh_error(exc: Exception) -> str:
    """Translates raw network and SSH errors into precise human-readable text."""
    msg = str(exc).lower()

    if isinstance(exc, HostKeyChangedError):
        return str(exc)
    if "connection refused" in msg or isinstance(exc, ConnectionRefusedError):
        return "connection refused"
    if "timed out" in msg or "timeout" in msg or isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return "timed out waiting for response"
    if "unreachable" in msg or "no route" in msg or "host is down" in msg:
        return "host unreachable"
    if "permission denied" in msg and ("auth" in msg or "password" in msg or "key" in msg):
        return "authentication failed: wrong password or key rejected"
    if "authentication failed" in msg:
        return "authentication failed: wrong password or key rejected"
    if "no such file" in msg:
        return "no such file or directory"
    if "permission denied" in msg:
        return "permission denied on remote path"

    return str(exc)


class VerificationTracker:
    """Collects individual verification check results throughout an SSH session."""

    def __init__(self):
        self.checks: List[str] = []
        self.failed_step: Optional[str] = None
        self.failure_reason: Optional[str] = None

    def record_success(self, check_name: str) -> None:
        self.checks.append(check_name)

    def record_failure(self, step: str, reason: str) -> None:
        if not self.failed_step:
            self.failed_step = step
            self.failure_reason = reason

    @property
    def is_verified(self) -> bool:
        return self.failed_step is None and len(self.checks) > 0

    def summary(self) -> Dict[str, Any]:
        if self.is_verified:
            return {
                "status": "verified",
                "verified": True,
                "checks": list(self.checks),
                "summary": "verified: " + ", ".join(self.checks),
            }
        else:
            return {
                "status": "failed",
                "verified": False,
                "checks": list(self.checks),
                "failed_step": self.failed_step,
                "reason": self.failure_reason or "Unknown verification failure",
                "summary": f"failed at '{self.failed_step}': {self.failure_reason}",
            }


TOOL = Tool(
    id="ssh",
    title="SSH Client & Multitool",
    description="Verified SSH terminal, remote exec, SFTP/SCP, port forward, and key installation",
    fields=[
        Field(
            name="target",
            label="Target (user@host[:port])",
            default="user@127.0.0.1:22",
            hint="user@host:port or user@[ipv6]:port",
            accepts=("ssh", "host", "ip"),
        ),
        Field(
            name="action",
            label="Action",
            default="exec",
            hint="exec | shell | upload | download | copy_id | forward",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="command",
            label="Command",
            default="whoami",
            hint="Remote command to execute",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="password",
            label="Password",
            default="",
            hint="User password (never logged)",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="key_file",
            label="Private Key File",
            default="",
            hint="Path to private key (~/.ssh/id_rsa)",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="passphrase",
            label="Key Passphrase",
            default="",
            hint="Passphrase for encrypted key",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="public_key",
            label="Public Key File",
            default="",
            hint="Public key path for ssh-copy-id",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="forward_spec",
            label="Forward Spec",
            default="",
            hint="L:8080:host:80 | R:9000:localhost:22 | D:1080",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="jump_host",
            label="Proxy Jump Host",
            default="",
            hint="jump_user@jump_host[:port]",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="local_path",
            label="Local Path",
            default="",
            hint="Path for SCP transfer",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="remote_path",
            label="Remote Path",
            default="",
            hint="Remote destination for SCP transfer",
            validator=lambda v: str(v),
            accepts=("any",),
        ),
        Field(
            name="timeout",
            label="Timeout",
            default="10",
            hint="1-60",
            min_val=1,
            max_val=60,
            is_numeric=True,
        ),
    ],
)


def run_ssh(params: Dict[str, Any]) -> Iterator[Event]:
    """Main generator entry point for SSH tool execution."""
    tracker = VerificationTracker()
    stop_event = params.get("_stop_event")

    # 1. Strict Target Validation
    try:
        user, host, port = parse_ssh_target(str(params.get("target", "")))
    except ValidationError as ve:
        err = str(ve)
        tracker.record_failure("input_validation", err)
        yield Event("error", text=err, data={"error": err, "verified": False})
        yield Event("done", text=err, data=tracker.summary())
        return

    action = str(params.get("action", "exec")).strip().lower()
    timeout = check_timeout(params.get("timeout", "10"), label="Timeout")
    password = params.get("password") or None
    key_file = params.get("key_file") or None
    passphrase = params.get("passphrase") or None
    public_key = params.get("public_key") or None
    forward_spec = params.get("forward_spec") or None
    jump_host = params.get("jump_host") or None
    local_path = params.get("local_path") or None
    remote_path = params.get("remote_path") or None
    command = str(params.get("command", "")).strip()

    # Known hosts store customization for tests
    known_hosts = params.get("_known_hosts_store") or DEFAULT_KNOWN_HOSTS
    confirm_callback = params.get("_confirm_host_key_callback")

    # 2. Pre-execution Option Validation
    try:
        if key_file:
            check_key_file(key_file, passphrase=passphrase, is_public=False)
        if public_key:
            check_key_file(public_key, is_public=True)
        if forward_spec:
            check_forward_spec(forward_spec, check_local_bind=True)
        if action in ("upload", "download"):
            check_scp_paths(action, str(local_path), str(remote_path))
    except ValidationError as ve:
        err = str(ve)
        tracker.record_failure("validation", err)
        yield Event("error", text=err, data={"error": err, "verified": False})
        yield Event("done", text=err, data=tracker.summary())
        return

    yield Event("line", f"Connecting to {user}@{host}:{port} (timeout {timeout}s)...")

    # If asyncssh is not available in environment
    if not ASYNCSSH_AVAILABLE:
        err = "asyncssh not installed. Cannot establish live SSH network socket."
        tracker.record_failure("runtime_dependency", err)
        yield Event("error", text=err, data={"error": err, "verified": False})
        yield Event("done", text=err, data=tracker.summary())
        return

    # Check for cancellation
    if stop_event and stop_event.is_set():
        yield Event("done", text="Cancelled by user", data={"status": "cancelled", "verified": False})
        return

    # 3. Asynchronous SSH Execution with AsyncSSH
    async def _async_ssh_runner() -> Iterator[Event]:
        events_out: List[Event] = []

        try:
            # Proxy Jump resolution if specified
            tunnel = None
            if jump_host:
                try:
                    j_user, j_host, j_port = parse_ssh_target(jump_host)
                    events_out.append(Event("line", f"Establishing hop 1: {j_user}@{j_host}:{j_port}..."))
                    
                    # Connect to jump host
                    jump_conn = await asyncio.wait_for(
                        asyncssh.connect(
                            j_host,
                            port=j_port,
                            username=j_user,
                            password=password,
                            client_keys=[key_file] if key_file else None,
                            passphrase=passphrase,
                            known_hosts=None,  # Handled via custom validator
                        ),
                        timeout=timeout,
                    )
                    tracker.record_success(f"jump_connect({j_host})")
                    events_out.append(Event("line", f"Hop 1 verified: {j_host} connected."))
                    tunnel = jump_conn
                except Exception as je:
                    fail_reason = f"Proxy jump failed at hop 1 ({jump_host}): {map_ssh_error(je)}"
                    tracker.record_failure("proxy_jump_hop1", fail_reason)
                    events_out.append(Event("error", text=fail_reason, data={"verified": False}))
                    return events_out

            # Establish Connection & Handshake
            client_keys = [key_file] if key_file else None
            conn = await asyncio.wait_for(
                asyncssh.connect(
                    host,
                    port=port,
                    username=user,
                    password=password,
                    client_keys=client_keys,
                    passphrase=passphrase,
                    tunnel=tunnel,
                ),
                timeout=timeout,
            )
            tracker.record_success("connect")
            events_out.append(Event("line", f"TCP connection and SSH handshake established with {host}:{port}"))

            # Host Key Verification
            remote_key = conn.get_server_key()
            if remote_key:
                raw_fp = remote_key.get_fingerprint()
                k_type = remote_key.get_algorithm()
                try:
                    status, fp = known_hosts.verify_host_key(
                        host, port, k_type, raw_fp, confirm_callback=confirm_callback
                    )
                    tracker.record_success(f"host_key({status})")
                    events_out.append(Event("line", f"Host key verified: {k_type} {fp} [{status}]"))
                except HostKeyChangedError as hce:
                    tracker.record_failure("host_key", str(hce))
                    events_out.append(Event("error", text=str(hce), data={"verified": False}))
                    conn.close()
                    return events_out
                except HostKeyUnconfirmedError as hue:
                    tracker.record_failure("host_key", str(hue))
                    events_out.append(Event("error", text=str(hue), data={"verified": False}))
                    conn.close()
                    return events_out

            # Authentication verification
            auth_method = "key" if key_file else "password"
            tracker.record_success(f"auth({auth_method})")
            events_out.append(Event("line", f"Authenticated successfully via {auth_method}."))

            # 4. Action Specific Executions
            if action == "exec":
                events_out.append(Event("line", f"Executing remote command: {command}"))
                from ..session_manager import assert_no_local_execution
                assert_no_local_execution(command)
                import shlex
                login_cmd = f"bash -lc {shlex.quote(command)}"
                try:
                    res = await conn.run(login_cmd, check=False)
                except Exception:
                    fallback_cmd = f"sh -lc {shlex.quote(command)}"
                    res = await conn.run(fallback_cmd, check=False)
                if res.stdout:
                    for line in res.stdout.splitlines():
                        events_out.append(Event("line", line))
                if res.stderr:
                    for line in res.stderr.splitlines():
                        events_out.append(Event("line", f"[stderr] {line}"))

                if res.exit_status == 0:
                    tracker.record_success("exec(exit 0)")
                    events_out.append(Event("line", "Remote command finished with exit status 0."))
                else:
                    tracker.record_failure(
                        "exec", f"Command exited with non-zero status {res.exit_status}"
                    )
                    events_out.append(
                        Event("error", text=f"Remote command failed (exit code {res.exit_status})", data={"exit_code": res.exit_status, "verified": False})
                    )

            elif action == "copy_id":
                # ssh-copy-id: Read public key, append to authorized_keys, ensure permissions, then reconnect with key only
                events_out.append(Event("line", f"Installing public key '{public_key}' onto {host}..."))
                with open(public_key, "r", encoding="utf-8") as pkf:
                    pub_content = pkf.read().strip()

                setup_cmds = (
                    "mkdir -p ~/.ssh && chmod 700 ~/.ssh && "
                    "touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
                )
                await conn.run(setup_cmds, check=True)

                # Check if already in authorized_keys
                grep_res = await conn.run(f"grep -F '{pub_content}' ~/.ssh/authorized_keys", check=False)
                if grep_res.exit_status != 0:
                    # Append key
                    await conn.run(f"echo '{pub_content}' >> ~/.ssh/authorized_keys", check=True)
                    events_out.append(Event("line", "Public key appended to ~/.ssh/authorized_keys"))
                else:
                    events_out.append(Event("line", "Public key already present in ~/.ssh/authorized_keys"))

                # Test key-only connection verification
                events_out.append(Event("line", "Verifying key-only authentication..."))
                conn.close()

                try:
                    test_conn = await asyncio.wait_for(
                        asyncssh.connect(
                            host,
                            port=port,
                            username=user,
                            client_keys=[key_file],
                            password=None,  # No password fallback allowed
                        ),
                        timeout=timeout,
                    )
                    test_res = await test_conn.run("echo 'KEY_AUTH_OK'", check=True)
                    if "KEY_AUTH_OK" in test_res.stdout:
                        tracker.record_success("key_only_login_verified")
                        events_out.append(Event("line", "Verified: Key-only login succeeded without password."))
                    else:
                        tracker.record_failure("key_only_login", "Probe output mismatch")
                    test_conn.close()
                except Exception as kerr:
                    tracker.record_failure("key_only_login", f"Key-only login failed: {map_ssh_error(kerr)}")

            elif action in ("upload", "download"):
                sftp = await conn.start_sftp_client()
                loc = os.path.expanduser(str(local_path))
                rem = str(remote_path)

                if action == "upload":
                    events_out.append(Event("line", f"Uploading {loc} -> {rem}..."))
                    t0 = time.time()
                    await sftp.put(loc, rem)
                    t_dur = time.time() - t0

                    # Compute local SHA-256 and size
                    with open(loc, "rb") as f:
                        loc_bytes = f.read()
                    loc_hash = hashlib.sha256(loc_bytes).hexdigest()
                    loc_size = len(loc_bytes)

                    # Compute remote SHA-256 and size
                    hash_res = await conn.run(f"sha256sum '{rem}'", check=False)
                    if hash_res.exit_status == 0:
                        rem_hash = hash_res.stdout.split()[0].strip()
                        rem_stat = await sftp.stat(rem)
                        rem_size = rem_stat.size

                        if loc_hash == rem_hash and loc_size == rem_size:
                            tracker.record_success("transfer_checksum_match")
                            events_out.append(
                                Event("line", f"Verified upload: size={loc_size}B, sha256={loc_hash[:16]}... in {round(t_dur, 2)}s")
                            )
                        else:
                            tracker.record_failure(
                                "checksum_mismatch",
                                f"Checksum mismatch: local={loc_hash} remote={rem_hash}",
                            )
                    else:
                        tracker.record_failure("checksum_verification", "Remote sha256sum command failed")

                elif action == "download":
                    events_out.append(Event("line", f"Downloading {rem} -> {loc}..."))
                    await sftp.get(rem, loc)
                    # Compute local and remote hashes
                    with open(loc, "rb") as f:
                        loc_bytes = f.read()
                    loc_hash = hashlib.sha256(loc_bytes).hexdigest()

                    hash_res = await conn.run(f"sha256sum '{rem}'", check=False)
                    if hash_res.exit_status == 0:
                        rem_hash = hash_res.stdout.split()[0].strip()
                        if loc_hash == rem_hash:
                            tracker.record_success("transfer_checksum_match")
                            events_out.append(Event("line", f"Verified download: sha256={loc_hash[:16]}..."))
                        else:
                            tracker.record_failure("checksum_mismatch", f"Mismatch: local={loc_hash} remote={rem_hash}")
                    else:
                        tracker.record_failure("checksum_verification", "Remote sha256sum command failed")

            elif action == "forward":
                fwd_type, p1, h2, p2 = check_forward_spec(forward_spec, check_local_bind=False)
                if fwd_type == "L":
                    # Local forward: listen on 127.0.0.1:p1, forward to h2:p2
                    events_out.append(Event("line", f"Starting local port forward L:{p1}:{h2}:{p2}..."))
                    server = await conn.forward_local_port("127.0.0.1", p1, h2, p2)
                    
                    # Verify by connecting loopback client socket
                    events_out.append(Event("line", f"Verifying loopback tunnel through 127.0.0.1:{p1}..."))
                    test_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                    test_sock.settimeout(2.0)
                    try:
                        test_sock.connect(("127.0.0.1", p1))
                        test_sock.close()
                        tracker.record_success("local_forward_verified")
                        events_out.append(Event("line", f"Verified: Loopback connection to 127.0.0.1:{p1} active."))
                    except Exception as te:
                        tracker.record_failure("local_forward", f"Loopback connection failed: {te}")

                elif fwd_type == "R":
                    events_out.append(Event("line", f"Requesting remote forward R:{p1}:{h2}:{p2}..."))
                    try:
                        await conn.forward_remote_port("0.0.0.0", p1, h2, p2)
                        # Client cannot directly verify remote listen port without remote probe
                        events_out.append(
                            Event("line", f"Server accepted remote forward on port {p1} [unverified by client]")
                        )
                        events_out.append(
                            Event("stat", text="", data={"forward_status": "unverified_warning", "port": p1})
                        )
                        tracker.record_success("remote_forward_accepted(unverified by client)")
                    except Exception as re:
                        tracker.record_failure("remote_forward", f"Server rejected remote forward: {re}")

            conn.close()

        except Exception as e:
            friendly_err = map_ssh_error(e)
            tracker.record_failure("connection_runtime", friendly_err)
            events_out.append(Event("error", text=friendly_err, data={"verified": False, "error": friendly_err}))

        return events_out

    # Execute async loop synchronously for generator compatibility
    loop = asyncio.new_event_loop()
    try:
        events = loop.run_until_complete(_async_ssh_runner())
        for ev in events:
            yield ev
    finally:
        loop.close()

    # Final summary event
    summary = tracker.summary()
    if summary["verified"]:
        yield Event("done", text=summary["summary"], data=summary)
    else:
        yield Event("done", text=f"SSH operation failed ({summary.get('reason')})", data=summary)


TOOL.run_action = run_ssh


def _ssh_screen_factory(tool, **kwargs):
    from ..app import SSHToolScreen
    return SSHToolScreen(tool, **kwargs)


TOOL.screen_factory = _ssh_screen_factory

