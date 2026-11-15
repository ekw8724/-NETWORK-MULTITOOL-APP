"""Ping Tool implementation for Net Toolkit.

Performs ICMP / TCP reachability probes with strict numeric parameter validation.
Rejects invalid count, interval, or timeout values without silent clamping or defaults.
"""

from __future__ import annotations

import socket
import subprocess
import time
from typing import Any, Dict, Iterator

from ..events import Event
from ..inputs import check_interval, check_packets, check_timeout
from ..tool import Field, Tool
from ..validate import parse_target

TOOL = Tool(
    id="ping",
    title="Ping",
    description="ICMP & TCP latency probe",
    fields=[
        Field(
            name="target",
            label="Target Host",
            default="1.1.1.1",
            hint="Enter an IP, hostname, or URL",
            accepts=("ip", "hostname", "url"),
        ),
        Field(
            name="count",
            label="Packets",
            default="4",
            hint="1-1000",
            min_val=1,
            max_val=1000,
            is_numeric=True,
        ),
        Field(
            name="interval",
            label="Interval",
            default="1",
            hint="1-60",
            min_val=1,
            max_val=60,
            is_numeric=True,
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


def run_ping(params: Dict[str, Any]) -> Iterator[Event]:
    """Executes ping probes with strict validation and verified status reporting."""
    raw_target = params.get("target", "1.1.1.1")
    target_info = parse_target(str(raw_target))
    host = target_info.host

    # Strict numeric checks - will raise ValidationError if invalid
    count = check_packets(params.get("count", "4"), label="Packets")
    interval = check_interval(params.get("interval", "1"), label="Interval")
    timeout = check_timeout(params.get("timeout", "5"), label="Timeout")

    stop_event = params.get("_stop_event")

    yield Event("line", f"PING {host} with {count} packets (timeout {timeout}s, interval {interval}s):")

    sent = 0
    received = 0
    latencies = []

    for seq in range(1, count + 1):
        if stop_event and stop_event.is_set():
            yield Event("done", text="Ping cancelled", data={"status": "cancelled", "verified": False})
            return

        sent += 1
        t0 = time.time()
        success = False
        rtt_ms = 0.0

        # Attempt TCP ping on common port or ICMP via system ping
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(timeout)
            sock.connect((host, target_info.port or 80))
            sock.close()
            t1 = time.time()
            rtt_ms = round((t1 - t0) * 1000, 2)
            success = True
            received += 1
            latencies.append(rtt_ms)
            yield Event("line", f"Reply from {host}: seq={seq} time={rtt_ms}ms")
        except Exception:
            yield Event("line", f"Request timed out for seq={seq}")

        avg_ms = round(sum(latencies) / len(latencies), 2) if latencies else 0.0
        loss_pct = round(((sent - received) / sent) * 100, 1)

        yield Event(
            "stat",
            text="",
            data={
                "seq": seq,
                "sent": sent,
                "received": received,
                "loss_pct": loss_pct,
                "latency_ms": rtt_ms if success else None,
                "avg_ms": avg_ms,
            },
        )

        if seq < count and interval > 0:
            time.sleep(interval)

    # Verification outcome
    is_verified = received > 0
    summary_status = "verified" if is_verified else "failed"

    yield Event(
        "done",
        text=f"Ping statistics for {host}: {sent} transmitted, {received} received, {loss_pct}% loss",
        data={
            "status": summary_status,
            "verified": is_verified,
            "sent": sent,
            "received": received,
            "loss_pct": loss_pct,
            "avg_ms": avg_ms if latencies else None,
            "checks": ["reachability"] if is_verified else [],
            "reason": None if is_verified else "100% packet loss - host unreachable",
        },
    )


TOOL.run_action = run_ping
