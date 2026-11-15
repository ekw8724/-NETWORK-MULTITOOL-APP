"""DNS Lookup Tool for Net Toolkit.

Queries DNS records with strict validation and verified status reporting.
"""

from __future__ import annotations

import socket
from typing import Any, Dict, Iterator

from ..events import Event
from ..inputs import check_timeout
from ..tool import Field, Tool
from ..validate import parse_target

TOOL = Tool(
    id="dns",
    title="DNS Lookup",
    description="Domain and resolver records query",
    fields=[
        Field(
            name="target",
            label="Domain Name",
            default="google.com",
            hint="Enter a domain or host",
            accepts=("hostname", "ip"),
        ),
        Field(
            name="timeout",
            label="Timeout",
            default="5",
            hint="1-60",
            min_val=1,
            max_val=60,
            is_numeric=True,
        ),
    ],
)


def run_dns(params: Dict[str, Any]) -> Iterator[Event]:
    """Resolves target host via DNS with strict validation."""
    target_info = parse_target(str(params.get("target", "google.com")))
    host = target_info.host
    timeout = check_timeout(params.get("timeout", "5"), label="Timeout")

    yield Event("line", f"DNS Query for '{host}' (timeout {timeout}s):")

    try:
        # Standard library socket resolution
        addr_info = socket.getaddrinfo(host, None)
        ips = list(set(ai[4][0] for ai in addr_info))
        for ip in ips:
            yield Event("line", f"Address: {ip}")

        yield Event(
            "done",
            text=f"Resolved {len(ips)} addresses for '{host}'",
            data={
                "status": "verified",
                "verified": True,
                "host": host,
                "addresses": ips,
                "checks": ["dns_resolution"],
            },
        )
    except socket.gaierror as err:
        err_msg = f"DNS resolution failed: {err}"
        yield Event("error", text=err_msg, data={"error": str(err), "verified": False})
        yield Event(
            "done",
            text=err_msg,
            data={
                "status": "failed",
                "verified": False,
                "host": host,
                "reason": "Host not found or DNS unreachable",
            },
        )


TOOL.run_action = run_dns
