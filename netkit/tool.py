"""Tool definitions, field schemas, and type-acceptance checking for Net Toolkit."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Iterable, Optional, Sequence

from .validate import DetectionResult, detect_input


# Semantic kind aliases: 'ip' expands to ipv4, ipv6, and host_port
KIND_ALIASES = {
    "ip": {"ipv4", "ipv6", "host_port"},
    "host": {"hostname", "ipv4", "ipv6", "host_port"},
    "ssh": {"ssh_target", "host_port", "hostname", "ipv4", "ipv6"},
    "any": {"ipv4", "ipv6", "hostname", "url", "cidr", "host_port", "ssh_target"},
}


@dataclass
class Field:
    """Describes a single input field on a Tool screen.

    Attributes:
        name: Internal identifier (e.g. 'target')
        label: User-facing label (e.g. 'Target Host or IP')
        default: Default initial string value
        hint: Placeholder text shown in the input box
        accepts: Tuple of accepted network kinds (e.g. ('ip', 'hostname', 'url') or ('cidr',))
        min_val: Minimum integer value (for numeric options)
        max_val: Maximum integer value (for numeric options)
        is_numeric: True if this field expects a whole number
        validator: Optional custom validation callable taking string and returning None or raising
    """
    name: str
    label: str
    default: str = ""
    hint: str = ""
    accepts: tuple[str, ...] = ("ip", "hostname", "url")
    min_val: Optional[int] = None
    max_val: Optional[int] = None
    is_numeric: bool = False
    validator: Optional[Callable[[Any], Any]] = None

    def is_accepted(self, detected_kind: str) -> bool:
        """Checks if a detected kind matches any of the accepted kinds or aliases."""
        allowed_set: set[str] = set()
        for item in self.accepts:
            lower = item.lower()
            if lower in KIND_ALIASES:
                allowed_set.update(KIND_ALIASES[lower])
            else:
                allowed_set.add(lower)
        return detected_kind.lower() in allowed_set

    def validate_input(self, raw: str) -> DetectionResult:
        """Detects the input type and validates whether it matches this field's accepted kinds."""
        # 1. Numeric validation if specified
        if self.is_numeric or (self.min_val is not None and self.max_val is not None):
            if raw is None or not str(raw).strip():
                min_v = self.min_val if self.min_val is not None else 1
                max_v = self.max_val if self.max_val is not None else 65535
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized="",
                    message=f"{self.label} must be a whole number from {min_v} to {max_v}",
                )
            text = str(raw).strip()
            if not text.isdigit():
                min_v = self.min_val if self.min_val is not None else 1
                max_v = self.max_val if self.max_val is not None else 65535
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"{self.label} must be a whole number from {min_v} to {max_v}",
                )
            val = int(text)
            min_v = self.min_val if self.min_val is not None else 1
            max_v = self.max_val if self.max_val is not None else 65535
            if not (min_v <= val <= max_v):
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"{self.label} must be a whole number from {min_v} to {max_v}",
                )
            return DetectionResult(
                ok=True,
                kind="integer",
                normalized=str(val),
                message=f"Valid integer ({val})",
            )

        # 2. Custom validator callback if provided
        if self.validator:
            try:
                self.validator(raw)
                return DetectionResult(
                    ok=True,
                    kind="custom",
                    normalized=str(raw) if raw is not None else "",
                    message="Valid custom field",
                )
            except Exception as exc:
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=str(raw) if raw is not None else "",
                    message=str(exc),
                )

        # 3. Standard network detection
        res = detect_input(raw)
        if not res.ok:
            return res

        if not self.is_accepted(res.kind):
            accepted_desc = ", ".join(self.accepts)
            friendly_name = {
                "cidr": "CIDR subnets (e.g. 10.0.0.0/24)",
                "url": "web URLs (e.g. https://...)",
                "hostname": "hostnames",
                "ipv4": "IPv4 addresses",
                "ipv6": "IPv6 addresses",
                "host_port": "host:port endpoints",
            }.get(res.kind, res.kind)

            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=res.normalized,
                message=f"Input is a valid {res.kind}, but this tool only accepts [{accepted_desc}] (got {friendly_name})",
                host=res.host,
                port=res.port,
                scheme=res.scheme,
                prefix=res.prefix,
            )

        return res


@dataclass
class Tool:
    """Base class for Net Toolkit tools."""
    id: str
    title: str
    description: str
    fields: Sequence[Field]
    run_action: Optional[Callable] = None
    screen_factory: Optional[Callable[..., Any]] = None


# Pre-configured core tools
PING_TOOL = Tool(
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
        )
    ],
)

DNS_TOOL = Tool(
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
        )
    ],
)

PORT_SCAN_TOOL = Tool(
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
        )
    ],
)

IP_CALC_TOOL = Tool(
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
