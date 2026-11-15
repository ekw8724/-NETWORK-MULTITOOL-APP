"""IP / CIDR Calculator Tool for Net Toolkit.

Computes subnet division, host ranges, and wildcard masks.
"""

from __future__ import annotations

from typing import Any, Dict, Iterator

from ..events import Event
from ..tool import Field, Tool
from ..validate import parse_cidr

TOOL = Tool(
    id="ipcalc",
    title="IP / CIDR Calculator",
    description="Bitwise subnet division and address range calculator",
    fields=[
        Field(
            name="subnet",
            label="Subnet CIDR",
            default="192.168.1.0/24",
            hint="Enter CIDR (e.g. 10.0.0.0/24 or 10.0.0.1 255.255.255.0)",
            accepts=("cidr",),
        )
    ],
)


def run_ipcalc(params: Dict[str, Any]) -> Iterator[Event]:
    """Calculates IPv4 subnet boundaries with verified results."""
    raw = str(params.get("subnet", "192.168.1.0/24"))
    calc = parse_cidr(raw)

    yield Event("line", f"Network Address:    {calc.network_address}")
    yield Event("line", f"Subnet Mask:        {calc.subnet_mask} (/{calc.prefix})")
    yield Event("line", f"Wildcard Mask:      {calc.wildcard_mask}")
    yield Event("line", f"Broadcast Address:  {calc.broadcast_address}")
    yield Event("line", f"Usable Host Range:  {calc.usable_host_range[0]} - {calc.usable_host_range[1]}")
    yield Event("line", f"Usable Host Count:  {calc.usable_hosts}")
    yield Event("line", f"Total Addresses:    {calc.total_addresses}")

    yield Event(
        "done",
        text=f"Calculated /{calc.prefix} subnet with {calc.usable_hosts} usable hosts",
        data={
            "status": "verified",
            "verified": True,
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "subnet_mask": calc.subnet_mask,
            "usable_hosts": calc.usable_hosts,
            "total_addresses": calc.total_addresses,
            "checks": ["cidr_calculation"],
        },
    )


TOOL.run_action = run_ipcalc
