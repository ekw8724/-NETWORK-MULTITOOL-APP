"""TCP Port Scanner tool for Net Toolkit.

Sweeps TCP ports with strict concurrency and timeout parameter validation.
Rejects non-whole numbers, negatives, and out-of-range options.
"""

from __future__ import annotations

import socket
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Dict, Iterator, List

from ..events import Event
from ..inputs import check_concurrency, check_timeout
from ..tool import Field, Tool
from ..validate import parse_target

def _validate_ports_field(val: Any) -> str:
    _parse_port_list(str(val))
    return str(val)


TOOL = Tool(
    id="portscan",
    title="Port Scanner",
    description="TCP port sweep & service detector",
    fields=[
        Field(
            name="target",
            label="Target Host or IP",
            default="192.168.1.1",
            hint="Enter an IP, hostname or URL",
            accepts=("ip", "hostname", "url"),
        ),
        Field(
            name="ports",
            label="Port Range",
            default="21-25,80,443,8080",
            hint="e.g. 21-25,80,443",
            validator=_validate_ports_field,
        ),
        Field(
            name="concurrency",
            label="Concurrency",
            default="50",
            hint="1-500",
            min_val=1,
            max_val=500,
            is_numeric=True,
        ),
        Field(
            name="timeout",
            label="Timeout",
            default="2",
            hint="1-60",
            min_val=1,
            max_val=60,
            is_numeric=True,
        ),
    ],
)


def _parse_port_list(ports_str: str) -> List[int]:
    """Parses port specification string like '21-25,80,443' into unique list."""
    ports: List[int] = []
    if not ports_str or not str(ports_str).strip():
        return [22, 80, 443]

    parts = str(ports_str).split(",")
    for part in parts:
        clean = part.strip()
        if not clean:
            continue
        if "-" in clean:
            start_str, end_str = clean.split("-", 1)
            if not start_str.isdigit() or not end_str.isdigit():
                raise ValueError(f"Invalid port range '{clean}'. Must be integers.")
            s, e = int(start_str), int(end_str)
            if not (1 <= s <= 65535 and 1 <= e <= 65535 and s <= e):
                raise ValueError(f"Port range '{clean}' out of bounds (1-65535)")
            ports.extend(range(s, e + 1))
        else:
            if not clean.isdigit():
                raise ValueError(f"Port '{clean}' must be a whole number from 1 to 65535")
            p = int(clean)
            if not (1 <= p <= 65535):
                raise ValueError(f"Port {p} is out of bounds (1-65535)")
            ports.append(p)

    return sorted(list(set(ports)))


def run_portscan(params: Dict[str, Any]) -> Iterator[Event]:
    """Runs concurrent TCP port probe with strict validation."""
    target_info = parse_target(str(params.get("target", "127.0.0.1")))
    host = target_info.host

    timeout = check_timeout(params.get("timeout", "2"), label="Timeout")
    concurrency = check_concurrency(params.get("concurrency", "50"), label="Concurrency")
    port_list = _parse_port_list(str(params.get("ports", "21-25,80,443,8080")))

    yield Event("line", f"Starting TCP scan against {host} ({len(port_list)} ports, {concurrency} threads, {timeout}s timeout):")

    open_ports = []
    scanned = 0
    total = len(port_list)
    stop_event = params.get("_stop_event")

    def _probe_port(p: int) -> tuple[int, bool]:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(timeout)
        try:
            res = s.connect_ex((host, p))
            return p, (res == 0)
        except Exception:
            return p, False
        finally:
            try:
                s.close()
            except Exception:
                pass

    with ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = {executor.submit(_probe_port, p): p for p in port_list}
        for future in as_completed(futures):
            if stop_event and stop_event.is_set():
                yield Event("done", text="Scan cancelled", data={"status": "cancelled", "verified": False})
                return

            p, is_open = future.result()
            scanned += 1
            if is_open:
                open_ports.append(p)
                yield Event("line", f"Port {p}/tcp is OPEN")

            yield Event(
                "stat",
                text="",
                data={"scanned": scanned, "total": total, "open_count": len(open_ports)},
            )

    open_ports.sort()
    is_verified = True
    yield Event(
        "done",
        text=f"Scan complete: {len(open_ports)} open ports found out of {total} scanned.",
        data={
            "status": "verified",
            "verified": is_verified,
            "host": host,
            "open_ports": open_ports,
            "scanned": scanned,
            "checks": ["tcp_syn_connect"],
        },
    )


TOOL.run_action = run_portscan
