"""Target validation and smart input classification for Net Toolkit.

Classifies free-form network inputs (IPv4, IPv6, Hostname, URL, CIDR, Host:Port)
strictly offline with precise, human-friendly error messages.
"""

from __future__ import annotations

import ipaddress
import re
import urllib.parse
from dataclasses import dataclass
from typing import NamedTuple, Optional


class Target(NamedTuple):
    host: str
    kind: str
    port: Optional[int] = None
    scheme: Optional[str] = None
    user: Optional[str] = None


class InvalidTarget(ValueError):
    """Raised when an input cannot be parsed into a valid network Target."""
    pass


@dataclass(frozen=True)
class DetectionResult:
    ok: bool
    kind: str  # 'ipv4', 'ipv6', 'hostname', 'url', 'cidr', 'host_port', 'invalid'
    normalized: str
    message: str
    host: Optional[str] = None
    port: Optional[int] = None
    scheme: Optional[str] = None
    prefix: Optional[int] = None

    def __bool__(self) -> bool:
        return self.ok


def _check_port(port_str: str) -> tuple[bool, Optional[int], str]:
    """Validates integer port number 1-65535."""
    if not port_str:
        return False, None, "Port cannot be empty"
    try:
        val = int(port_str)
    except ValueError:
        return False, None, f"Port '{port_str}' must be a numeric integer"
    if not (1 <= val <= 65535):
        return False, None, f"Port {val} is out of range 1-65535"
    return True, val, ""


def _validate_ipv4_octets(text: str) -> tuple[bool, str]:
    """Strictly validates IPv4 octets, enforcing 4 octets 0-255 and banning leading zeros."""
    parts = text.split(".")
    if len(parts) != 4:
        return False, f"Incomplete IPv4 address: expected 4 octets, got {len(parts)}"

    for idx, octet in enumerate(parts, 1):
        if not octet:
            return False, f"Empty octet at position {idx}"
        if not octet.isdigit():
            return False, f"Octet {idx} ('{octet}') must contain only numeric digits"
        if len(octet) > 1 and octet.startswith("0"):
            return False, f"Leading zeros not allowed in IPv4 octet '{octet}'"
        val = int(octet)
        if not (0 <= val <= 255):
            return False, f"Octet {idx} ('{octet}') is out of range 0-255"

    return True, ""


def _validate_hostname_labels(name: str) -> tuple[bool, str, str]:
    """Validates RFC 1035/1123 hostname rules and converts IDN to punycode.

    Returns (is_valid, punycode_name, error_message).
    """
    if not name:
        return False, "", "Hostname cannot be empty"

    if ".." in name or name.startswith(".") or name.endswith("."):
        return False, "", "Hostname contains consecutive or trailing dots"

    if len(name) > 253:
        return False, "", f"Hostname length ({len(name)}) exceeds maximum of 253 characters"

    raw_labels = name.split(".")
    for raw_label in raw_labels:
        if not raw_label:
            return False, "", "Hostname contains consecutive or trailing dots"
        if len(raw_label) > 63:
            return False, "", f"Label '{raw_label}' exceeds maximum of 63 characters"
        if raw_label.startswith("-") or raw_label.endswith("-"):
            return False, "", f"Hostname label '{raw_label}' cannot begin or end with a hyphen"

    # Convert IDN to punycode
    try:
        punycode = name.encode("idna").decode("ascii").lower()
    except Exception as exc:
        return False, "", f"Internationalised domain encoding failed: {exc}"

    if len(punycode) > 253:
        return False, "", f"Hostname length ({len(punycode)}) exceeds maximum of 253 characters"

    labels = punycode.split(".")

    for idx, label in enumerate(labels, 1):
        if not label:
            return False, "", "Hostname contains consecutive or trailing dots"
        if len(label) > 63:
            return False, "", f"Label '{label}' exceeds maximum of 63 characters"
        if not re.match(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?$", label):
            if label.startswith("-") or label.endswith("-"):
                return False, "", f"Hostname label '{label}' cannot begin or end with a hyphen"
            return False, "", f"Hostname label '{label}' contains illegal characters"

    # If single label, accept standard local names or valid word
    if len(labels) == 1:
        return True, punycode, ""

    # Top-level domain cannot be all-numeric
    tld = labels[-1]
    if tld.isdigit():
        return False, "", f"Top-level domain '{tld}' cannot be purely numeric"

    return True, punycode, ""


def _parse_mask_to_prefix(mask_str: str) -> Optional[int]:
    """Converts a dotted decimal netmask (e.g. 255.255.255.0) to prefix integer (24)."""
    ok, _ = _validate_ipv4_octets(mask_str)
    if not ok:
        return None
    try:
        net = ipaddress.IPv4Network(f"0.0.0.0/{mask_str}", strict=False)
        return net.prefixlen
    except ValueError:
        return None


def detect_input(raw: str) -> DetectionResult:
    """Classifies free text as one of:

    ipv4, ipv6, hostname, url, cidr, host_port, or invalid.
    Never makes network calls.
    """
    if raw is None:
        return DetectionResult(
            ok=False,
            kind="invalid",
            normalized="",
            message="Target input cannot be None",
        )

    text = raw.strip()
    if not text:
        return DetectionResult(
            ok=False,
            kind="invalid",
            normalized="",
            message="Target input cannot be empty",
        )

    # Strip a single trailing dot from domains if not root alone
    if text.endswith(".") and len(text) > 1 and not text.endswith(".."):
        text = text[:-1]

    # -------------------------------------------------------------
    # 0. Intelligent Natural Language Word Problem Detection
    # -------------------------------------------------------------
    if _is_word_problem_text(text):
        wp = solve_word_problem(text)
        if wp and wp.get("is_word_problem"):
            norm = f"{wp['target_ip']}/{wp['prefix']}"
            return DetectionResult(
                ok=True,
                kind="word_problem",
                normalized=norm,
                message=f"Word Problem: {wp['title']} -> {wp['primary_answer']}",
                host=wp["target_ip"],
                prefix=wp["prefix"],
            )

    # -------------------------------------------------------------
    # 0b. SSH Target Notation (user@host or user@host:port or user@[ipv6]:port)
    # -------------------------------------------------------------
    if "@" in text and "://" not in text:
        user_cand, host_cand = text.split("@", 1)
        if not user_cand:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message="Username before '@' cannot be empty",
            )
        if not re.match(r"^[A-Za-z0-9._-]+$", user_cand):
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"Invalid username '{user_cand}': must contain only letters, digits, dots, hyphens, and underscores",
            )
        inner = detect_input(host_cand)
        if not inner.ok:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"Invalid host in SSH target: {inner.message}",
            )
        if inner.kind not in ("ipv4", "ipv6", "hostname", "host_port"):
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"Invalid host kind '{inner.kind}' in SSH target",
            )
        return DetectionResult(
            ok=True,
            kind="ssh_target",
            normalized=f"{user_cand}@{inner.normalized}",
            message=f"SSH target for user '{user_cand}' on {inner.normalized}",
            host=inner.host,
            port=inner.port,
        )

    # -------------------------------------------------------------
    # 1. CIDR Subnet Notation & Subnet Mask forms
    # -------------------------------------------------------------
    # Form A: "10.0.0.5 255.255.255.0" (space-separated mask form)
    if " " in text:

        parts = text.split()
        if len(parts) == 2:
            ip_candidate, mask_candidate = parts[0], parts[1]
            ipv4_ok, _ = _validate_ipv4_octets(ip_candidate)
            prefix = _parse_mask_to_prefix(mask_candidate)
            if ipv4_ok and prefix is not None:
                norm = f"{ip_candidate}/{prefix}"
                return DetectionResult(
                    ok=True,
                    kind="cidr",
                    normalized=norm,
                    message=f"IPv4 CIDR subnet (mask /{prefix})",
                    host=ip_candidate,
                    prefix=prefix,
                )
            elif ipv4_ok and prefix is None:
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"Invalid subnet mask '{mask_candidate}'",
                )

    # Form B: Standard CIDR with slash, e.g. "192.168.1.0/24" or "2001:db8::/32"
    if "/" in text and "://" not in text:
        slash_parts = text.split("/")
        if len(slash_parts) == 2:
            ip_str, prefix_str = slash_parts[0].strip(), slash_parts[1].strip()
            if not prefix_str.isdigit():
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"CIDR prefix '/{prefix_str}' must be a positive integer",
                )
            prefix_val = int(prefix_str)

            # Check if base is IPv4
            if "." in ip_str and ":" not in ip_str:
                ipv4_ok, err = _validate_ipv4_octets(ip_str)
                if not ipv4_ok:
                    return DetectionResult(
                        ok=False,
                        kind="invalid",
                        normalized=text,
                        message=f"Invalid IPv4 address in CIDR: {err}",
                    )
                if not (0 <= prefix_val <= 32):
                    return DetectionResult(
                        ok=False,
                        kind="invalid",
                        normalized=text,
                        message=f"IPv4 CIDR prefix '/{prefix_val}' must be between 0 and 32",
                    )
                norm = f"{ip_str}/{prefix_val}"
                return DetectionResult(
                    ok=True,
                    kind="cidr",
                    normalized=norm,
                    message=f"Valid IPv4 CIDR subnet (/{prefix_val})",
                    host=ip_str,
                    prefix=prefix_val,
                )

            # Check if base is IPv6
            if ":" in ip_str:
                try:
                    v6 = ipaddress.IPv6Address(ip_str)
                    if not (0 <= prefix_val <= 128):
                        return DetectionResult(
                            ok=False,
                            kind="invalid",
                            normalized=text,
                            message=f"IPv6 CIDR prefix '/{prefix_val}' must be between 0 and 128",
                        )
                    norm = f"{v6.compressed}/{prefix_val}"
                    return DetectionResult(
                        ok=True,
                        kind="cidr",
                        normalized=norm,
                        message=f"Valid IPv6 CIDR subnet (/{prefix_val})",
                        host=v6.compressed,
                        prefix=prefix_val,
                    )
                except ValueError:
                    return DetectionResult(
                        ok=False,
                        kind="invalid",
                        normalized=text,
                        message=f"Invalid IPv6 address '{ip_str}' in CIDR specification",
                    )

    # -------------------------------------------------------------
    # 2. URLs (requires scheme and host)
    # -------------------------------------------------------------
    if "://" in text:
        try:
            parsed = urllib.parse.urlsplit(text)
        except Exception:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message="Malformed URL format",
            )

        if not parsed.scheme:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message="URL is missing scheme (e.g. http:// or https://)",
            )

        if not parsed.netloc:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"URL '{parsed.scheme}://' is missing target host",
            )

        host_part = parsed.hostname or ""
        port_part = parsed.port

        if not host_part:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message="URL contains no valid host",
            )

        # Recursively test the extracted host
        host_detect = detect_input(host_part)
        if not host_detect.ok:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"Invalid host in URL: {host_detect.message}",
            )

        norm_url = urllib.parse.urlunsplit(parsed)
        return DetectionResult(
            ok=True,
            kind="url",
            normalized=norm_url,
            message=f"URL with target host '{host_detect.normalized}'",
            host=host_detect.normalized,
            port=port_part,
            scheme=parsed.scheme.lower(),
        )

    # -------------------------------------------------------------
    # 3. IPv6 with Brackets & Optional Port (e.g. [::1] or [::1]:22)
    # -------------------------------------------------------------
    if text.startswith("["):
        bracket_end = text.find("]")
        if bracket_end == -1:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message="Unclosed IPv6 bracket in '[...]' notation",
            )
        v6_candidate = text[1:bracket_end]
        remainder = text[bracket_end + 1:]

        try:
            v6_obj = ipaddress.IPv6Address(v6_candidate)
        except ValueError:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"'{v6_candidate}' is not a valid IPv6 address",
            )

        if remainder:
            if not remainder.startswith(":"):
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"Unexpected characters '{remainder}' after IPv6 bracket",
                )
            port_str = remainder[1:]
            port_ok, port_val, port_err = _check_port(port_str)
            if not port_ok:
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"Invalid port in '[{v6_obj.compressed}]:{port_str}': {port_err}",
                )
            norm = f"[{v6_obj.compressed}]:{port_val}"
            return DetectionResult(
                ok=True,
                kind="host_port",
                normalized=norm,
                message=f"IPv6 address with port {port_val}",
                host=v6_obj.compressed,
                port=port_val,
            )
        else:
            norm = v6_obj.compressed
            return DetectionResult(
                ok=True,
                kind="ipv6",
                normalized=norm,
                message="IPv6 address",
                host=norm,
            )

    # -------------------------------------------------------------
    # 4. Host:Port (e.g. 192.168.1.1:8080 or example.com:443)
    # -------------------------------------------------------------
    # Note: If it has multiple colons, it is an unbracketed IPv6 address, not host:port!
    if ":" in text and text.count(":") == 1 and not text.endswith(":"):
        host_cand, port_cand = text.split(":", 1)
        port_ok, port_val, port_err = _check_port(port_cand)
        if port_ok:
            inner_detect = detect_input(host_cand)
            if inner_detect.ok and inner_detect.kind in ("ipv4", "hostname"):
                norm = f"{inner_detect.normalized}:{port_val}"
                return DetectionResult(
                    ok=True,
                    kind="host_port",
                    normalized=norm,
                    message=f"{inner_detect.kind.upper()} host with port {port_val}",
                    host=inner_detect.normalized,
                    port=port_val,
                )
            elif not inner_detect.ok:
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"Invalid host in host:port: {inner_detect.message}",
                )
        else:
            inner_detect = detect_input(host_cand)
            if inner_detect.ok and inner_detect.kind in ("ipv4", "hostname"):
                return DetectionResult(
                    ok=False,
                    kind="invalid",
                    normalized=text,
                    message=f"Invalid port in '{text}': {port_err}",
                )

    # -------------------------------------------------------------
    # 5. IPv4 Address
    # -------------------------------------------------------------
    # Fast check: if all characters are digits or dots, or matches octet pattern
    if "." in text and all(c.isdigit() or c == "." for c in text):
        ipv4_ok, err_msg = _validate_ipv4_octets(text)
        if ipv4_ok:
            # Normalized IPv4
            obj = ipaddress.IPv4Address(text)
            return DetectionResult(
                ok=True,
                kind="ipv4",
                normalized=str(obj),
                message="IPv4 address",
                host=str(obj),
            )
        else:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"{text} is not a valid IPv4 address: {err_msg}",
            )

    # If it has 4 dotted segments with numeric intention (e.g. 999.1.1.1 or 01.2.3.4)
    parts_dotted = text.split(".")
    if len(parts_dotted) == 4 and any(p.isdigit() for p in parts_dotted):
        ipv4_ok, err_msg = _validate_ipv4_octets(text)
        if not ipv4_ok:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"{text} is not a valid IPv4 address: {err_msg}",
            )

    # -------------------------------------------------------------
    # 6. IPv6 Address (Unbracketed)
    # -------------------------------------------------------------
    if ":" in text:
        try:
            v6_obj = ipaddress.IPv6Address(text)
            norm = v6_obj.compressed
            return DetectionResult(
                ok=True,
                kind="ipv6",
                normalized=norm,
                message="IPv6 address",
                host=norm,
            )
        except ValueError:
            return DetectionResult(
                ok=False,
                kind="invalid",
                normalized=text,
                message=f"'{text}' is not a valid IPv6 address",
            )

    # -------------------------------------------------------------
    # 7. Hostname / Domain Name
    # -------------------------------------------------------------
    host_ok, punycode, host_err = _validate_hostname_labels(text)
    if host_ok:
        return DetectionResult(
            ok=True,
            kind="hostname",
            normalized=punycode,
            message="Hostname",
            host=punycode,
        )

    return DetectionResult(
        ok=False,
        kind="invalid",
        normalized=text,
        message=f"'{text}' is not a valid network target: {host_err}",
    )


def parse_target(raw: str) -> Target:
    """Parses a target string into a Target(host, kind, port, scheme).

    Maintains backwards compatibility with existing Net Toolkit tools.
    Reuses detect_input logic and raises InvalidTarget on failure.
    """
    res = detect_input(raw)
    if not res.ok:
        raise InvalidTarget(res.message)

    if res.kind == "url":
        return Target(
            host=res.host or res.normalized,
            kind="url",
            port=res.port,
            scheme=res.scheme,
        )

    if res.kind == "host_port":
        return Target(
            host=res.host or res.normalized,
            kind="host_port",
            port=res.port,
            scheme=None,
        )

    if res.kind == "cidr":
        return Target(
            host=res.host or res.normalized,
            kind="cidr",
            port=None,
            scheme=None,
        )

    if res.kind == "ssh_target":
        user_part = res.normalized.split("@", 1)[0]
        return Target(
            host=res.host or res.normalized.split("@", 1)[1],
            kind="ssh_target",
            port=res.port,
            scheme=None,
            user=user_part,
        )

    return Target(
        host=res.host or res.normalized,
        kind=res.kind,
        port=res.port,
        scheme=res.scheme,
    )


def parse_cidr(raw: str) -> SubnetCalculation:
    """Parses and validates a CIDR notation or IP/netmask string.

    Raises InvalidTarget if the input is not a valid subnet specification.
    """
    if raw is None or not str(raw).strip():
        raise InvalidTarget("Subnet CIDR cannot be empty")
    res = detect_input(str(raw))
    if not res.ok:
        raise InvalidTarget(res.message)
    if res.kind != "cidr":
        raise InvalidTarget(f"'{raw}' is not a valid CIDR subnet (detected as {res.kind})")
    try:
        return calculate_ipv4_subnet(res.normalized)
    except Exception as exc:
        raise InvalidTarget(f"Failed to calculate CIDR subnet: {exc}")



@dataclass(frozen=True)
class SubnetCalculation:
    """Detailed IPv4 subnet calculation results including RFC 3021 support."""
    network_address: str
    broadcast_address: str
    subnet_mask: str
    wildcard_mask: str
    usable_host_range: tuple[str, str]
    usable_hosts: int
    total_addresses: int
    prefix: int
    is_rfc3021: bool
    isp_gateway: str


def get_wildcard_mask(netmask_str: str) -> str:
    """Computes the bitwise inverse wildcard mask (255 - octet) from a dotted netmask."""
    octets = [int(o) for o in netmask_str.split(".")]
    wildcard_octets = [str(255 - o) for o in octets]
    return ".".join(wildcard_octets)


def calculate_ipv4_subnet(raw_input: str, custom_prefix: Optional[int] = None) -> SubnetCalculation:
    """Calculates IPv4 subnet boundaries, host counts, wildcard mask, and RFC 3021 logic.

    Accepts:
      - '10.10.10.4/31'
      - '192.168.100.85 255.255.255.240'
      - '192.168.100.85' with custom_prefix=28
    """
    text = raw_input.strip()
    prefix = custom_prefix

    # Handle space-separated mask e.g. "192.168.100.85 255.255.255.240"
    if " " in text:
        parts = text.split()
        ip_str = parts[0]
        mask_prefix = _parse_mask_to_prefix(parts[1])
        if mask_prefix is not None:
            prefix = mask_prefix
        text = ip_str

    if "/" in text:
        ip_str, p_str = text.split("/", 1)
        prefix = int(p_str)
        text = ip_str

    if prefix is None:
        prefix = 24

    if not (0 <= prefix <= 32):
        raise ValueError(f"Prefix /{prefix} must be between 0 and 32")

    octets = [int(o) for o in text.split(".")]
    ip_int = (octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]

    mask_int = 0 if prefix == 0 else ((0xFFFFFFFF << (32 - prefix)) & 0xFFFFFFFF)
    wildcard_int = (~mask_int) & 0xFFFFFFFF
    network_int = ip_int & mask_int

    def int_to_ip(val: int) -> str:
        return f"{(val >> 24) & 255}.{(val >> 16) & 255}.{(val >> 8) & 255}.{val & 255}"

    network_str = int_to_ip(network_int)
    mask_str = int_to_ip(mask_int)
    wildcard_str = int_to_ip(wildcard_int)

    if prefix == 31:
        # RFC 3021: Point-to-Point Links have exactly 2 usable hosts
        total_addresses = 2
        usable_hosts = 2
        first_usable = network_str
        last_usable = int_to_ip(network_int + 1)
        broadcast_str = "N/A (RFC 3021 Point-to-Point)"
        is_rfc3021 = True
    elif prefix == 32:
        # RFC 1122 Single Host Route
        total_addresses = 1
        usable_hosts = 1
        first_usable = network_str
        last_usable = network_str
        broadcast_str = "N/A (Single Host Route)"
        is_rfc3021 = False
    else:
        # Standard Subnetting (RFC 1878)
        total_addresses = 2 ** (32 - prefix)
        usable_hosts = max(0, total_addresses - 2)
        broadcast_int = network_int | wildcard_int
        broadcast_str = int_to_ip(broadcast_int)
        first_usable = int_to_ip(network_int + 1)
        last_usable = int_to_ip(broadcast_int - 1)
        is_rfc3021 = False

    return SubnetCalculation(
        network_address=network_str,
        broadcast_address=broadcast_str,
        subnet_mask=mask_str,
        wildcard_mask=wildcard_str,
        usable_host_range=(first_usable, last_usable),
        usable_hosts=usable_hosts,
        total_addresses=total_addresses,
        prefix=prefix,
        is_rfc3021=is_rfc3021,
        isp_gateway=last_usable,
    )


def solve_vlsm_allocation(base_cidr: str, required_hosts: int) -> SubnetCalculation:
    """Finds the optimal first sub-network block capable of hosting `required_hosts`.

    Accounts for 2 overhead addresses (network ID + broadcast ID).
    """
    needed_addresses = required_hosts + 2
    host_bits = 1
    while (2 ** host_bits) < needed_addresses:
        host_bits += 1
    prefix = 32 - host_bits

    base_ip = base_cidr.split("/")[0].strip() if "/" in base_cidr else base_cidr.strip()
    return calculate_ipv4_subnet(base_ip, prefix)


def _is_word_problem_text(text: str) -> bool:
    """Checks whether the text represents a natural language networking word problem."""
    if not text:
        return False
    trimmed = text.strip()
    parts = trimmed.split()
    # Reject standard two-part "IP Netmask" forms
    if len(parts) == 2 and parts[0].count(".") == 3 and parts[1].count(".") == 3:
        return False

    lower = trimmed.lower()

    # Direct match for shorthand natural language network queries like "172.16.50.0/24, need 30 hosts"
    has_ip = bool(re.search(r"\b(?:\d{1,3}\.){3}\d{1,3}(?:/\d{1,2})?\b", text))
    has_host_req = bool(
        re.search(r"(?:need|needs|require|requires|for|with|capacity of|want)\s*(\d+)\s*(?:hosts?|users?|devices?|nodes?|ips?|workstations?|pcs?)?", lower)
        or re.search(r"\b(\d+)\s*hosts?\b", lower)
    )
    if has_ip and has_host_req:
        return True

    keywords = [
        "router",
        "routers",
        "serial link",
        "point-to-point",
        "point to point",
        "usable host",
        "usable range",
        "department",
        "vlsm",
        "desktop",
        "printers",
        "gateway",
        "isp",
        "wildcard",
        "access control",
        "firewall",
        "rfc 3021",
        "subnet block",
        "allocat",
        "accounting database",
        "need",
        "hosts",
        "capacity",
    ]
    return any(k in lower for k in keywords) and (len(parts) >= 3 or "?" in trimmed or len(trimmed) > 25)


def solve_word_problem(text: str) -> dict:
    """Intelligently classifies and solves networking word problems from raw English text."""
    if not text:
        return {"is_word_problem": False}

    lower = text.lower()

    # Scenario 0: Shorthand Natural Language Host Requirement Query (e.g. "172.16.50.0/24, need 30 hosts")
    nl_match = re.search(
        r"(?:need|needs|require|requires|for|with|capacity of|want)\s*(\d+)\s*(?:hosts?|users?|devices?|nodes?|ips?|workstations?|pcs?)?",
        lower,
    ) or re.search(r"\b(\d+)\s*(?:usable\s*)?hosts?\b", lower)

    if (
        nl_match
        and "point-to-point" not in lower
        and "/31" not in lower
        and "rfc 3021" not in lower
        and "gateway" not in lower
        and "wildcard" not in lower
    ):
        needed_hosts = int(nl_match.group(1))
        ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})(?:/(\d{1,2}))?\b", text)
        base_ip = ip_match.group(1) if ip_match else "172.16.50.0"
        calc = solve_vlsm_allocation(base_ip, needed_hosts)
        return {
            "is_word_problem": True,
            "problem_type": "vlsm",
            "title": f"Natural Language Query ({needed_hosts} Hosts Requirement)",
            "target_ip": calc.network_address,
            "prefix": calc.prefix,
            "primary_answer": f"Prefix /{calc.prefix} · Subnet Mask: {calc.subnet_mask} ({calc.usable_hosts} usable hosts)",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": f"VLSM Sizing: {needed_hosts} hosts + 2 overhead = {needed_hosts + 2} addresses -> /{calc.prefix} ({calc.subnet_mask})",
        }

    # Scenario 1: Point-to-Point Link Exception (RFC 3021)
    if (
        "point-to-point" in lower
        or "point to point" in lower
        or "serial link" in lower
        or ("router" in lower and ("/31" in lower or "31" in lower))
        or "rfc 3021" in lower
    ):
        ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})(?:/31)?\b", text)
        target_ip = ip_match.group(1) if ip_match else "10.0.0.0"
        calc = calculate_ipv4_subnet(f"{target_ip}/31")
        return {
            "is_word_problem": True,
            "problem_type": "point_to_point",
            "title": "Point-to-Point Link Exception (RFC 3021)",
            "target_ip": calc.network_address,
            "prefix": 31,
            "primary_answer": f"Usable Host Range: {calc.usable_host_range[0]} — {calc.usable_host_range[1]} (2 usable hosts)",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": "RFC 3021 (Point-to-Point links discard network and broadcast address overhead)",
        }

    # Scenario 2: Department Allocation / VLSM
    if (
        "department" in lower
        or "vlsm" in lower
        or "desktop" in lower
        or ("printers" in lower and "computer" in lower)
        or "allocate" in lower
        or "allocation" in lower
    ):
        ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})(?:/\d{1,2})?\b", text)
        base_ip = ip_match.group(1) if ip_match else "172.16.0.0"

        comp_match = re.search(r"(\d+)\s*(?:desktop|pc|computer|workstation|client)", text, re.I)
        print_match = re.search(r"(\d+)\s*(?:network\s*)?printer", text, re.I)
        needed = 30
        if comp_match and print_match:
            needed = int(comp_match.group(1)) + int(print_match.group(1))
        else:
            host_search = re.search(r"(?:at least|hosting|needs?|capacity of|require|requires)\s*(\d+)", text, re.I)
            if host_search:
                needed = int(host_search.group(1))

        calc = solve_vlsm_allocation(base_ip, needed)
        return {
            "is_word_problem": True,
            "problem_type": "vlsm",
            "title": f"Subnet Allocation ({needed} Hosts VLSM)",
            "target_ip": calc.network_address,
            "prefix": calc.prefix,
            "primary_answer": f"Network: {calc.network_address}, Broadcast: {calc.broadcast_address}, Subnet Mask: {calc.subnet_mask} (/{calc.prefix})",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": f"VLSM: {needed} hosts + 2 overhead = {needed + 2} -> /{calc.prefix} block size {calc.total_addresses}",
        }

    # Scenario 3: Gateway Identification / Reverse Subnet Boundary Lookup
    if (
        "gateway" in lower
        or "isp" in lower
        or "reverse lookup" in lower
        or "last usable host" in lower
        or "first usable host" in lower
    ):
        ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})\b", text)
        target_ip = ip_match.group(1) if ip_match else "192.168.1.50"
        prefix = 24
        mask_match = re.search(r"\b(255\.\d{1,3}\.\d{1,3}\.\d{1,3})\b", text)
        if mask_match:
            parsed_prefix = _parse_mask_to_prefix(mask_match.group(1))
            if parsed_prefix is not None:
                prefix = parsed_prefix
        else:
            slash_match = re.search(r"/(\d{1,2})\b", text)
            if slash_match:
                prefix = int(slash_match.group(1))

        calc = calculate_ipv4_subnet(target_ip, prefix)
        return {
            "is_word_problem": True,
            "problem_type": "gateway_lookup",
            "title": "Default Gateway Reverse Boundary Lookup",
            "target_ip": target_ip,
            "prefix": prefix,
            "primary_answer": f"Default Gateway IP is {calc.isp_gateway}",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": f"Reverse lookup: {target_ip} in {calc.network_address}/{prefix} -> Gateway is {calc.isp_gateway}.",
        }

    # Scenario 4: Firewall ACL Wildcard Mask
    if (
        "firewall" in lower
        or "access control" in lower
        or "acl" in lower
        or "wildcard" in lower
        or "inverse mask" in lower
        or "accounting database" in lower
        or ("block" in lower and "segment" in lower)
    ):
        ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})(?:/(\d{1,2}))?\b", text)
        target_ip = ip_match.group(1) if ip_match else "192.168.1.0"
        prefix = int(ip_match.group(2)) if ip_match and ip_match.group(2) else 24
        mask_match = re.search(r"\b(255\.\d{1,3}\.\d{1,3}\.\d{1,3})\b", text)
        if mask_match:
            parsed_p = _parse_mask_to_prefix(mask_match.group(1))
            if parsed_p is not None:
                prefix = parsed_p

        calc = calculate_ipv4_subnet(f"{target_ip}/{prefix}")
        return {
            "is_word_problem": True,
            "problem_type": "firewall_wildcard",
            "title": "Firewall Access Control List (Wildcard Mask)",
            "target_ip": calc.network_address,
            "prefix": prefix,
            "primary_answer": f"Wildcard Mask: {calc.wildcard_mask}",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": f"Bitwise NOT: 255.255.255.255 - {calc.subnet_mask} = {calc.wildcard_mask}",
        }

    # General fallback
    ip_match = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3})(?:/(\d{1,2}))?\b", text)
    if ip_match:
        target_ip = ip_match.group(1)
        prefix = int(ip_match.group(2)) if ip_match.group(2) else 24
        calc = calculate_ipv4_subnet(f"{target_ip}/{prefix}")
        return {
            "is_word_problem": True,
            "problem_type": "general_subnet",
            "title": f"Subnet Calculation ({calc.network_address}/{prefix})",
            "target_ip": calc.network_address,
            "prefix": prefix,
            "primary_answer": f"Network: {calc.network_address}, Range: {calc.usable_host_range[0]} - {calc.usable_host_range[1]}",
            "network_address": calc.network_address,
            "broadcast_address": calc.broadcast_address,
            "usable_host_range": calc.usable_host_range,
            "usable_hosts": calc.usable_hosts,
            "subnet_mask": calc.subnet_mask,
            "wildcard_mask": calc.wildcard_mask,
            "standard": "IPv4 CIDR calculation",
        }

    return {"is_word_problem": False}


