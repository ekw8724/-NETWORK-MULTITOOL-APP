"""Strict input validation for Net Toolkit.

Enforces zero-silent-correction discipline:
- Rejects invalid, empty, or out-of-range inputs with human-readable error messages.
- Never silently clamps or falls back to defaults for invalid inputs.
- Validates SSH targets, numeric options, port forwarding specs, key files, and file paths.
"""

from __future__ import annotations

import os
import re
import socket
from typing import Any, Optional, Tuple

from .tool import Field, Tool
from .validate import InvalidTarget, parse_target


class ValidationError(ValueError):
    """Raised when an input fails strict parameter or field validation."""
    pass


def check_int(
    value: Any,
    label: str,
    min_val: int = 1,
    max_val: int = 65535,
    unit: str = "",
) -> int:
    """Strictly validates that value is a whole integer between min_val and max_val.

    Rejects non-whole numbers, booleans, negative numbers, decimals, empty strings,
    and out-of-range numbers. Never clamps to boundaries.
    """
    if isinstance(value, bool):
        # In Python, bool is a subclass of int (True == 1, False == 0)
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    if value is None:
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    val_str = str(value).strip()
    if not val_str:
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    # Reject float strings like '1.5' or scientific notation '1e3'
    if not val_str.isdigit():
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    try:
        num = int(val_str)
    except ValueError:
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    if not (min_val <= num <= max_val):
        raise ValidationError(f"{label} must be a whole number from {min_val} to {max_val}")

    return num


def check_port(value: Any, label: str = "Port") -> int:
    """Validates integer port number from 1 to 65535."""
    return check_int(value, label=label, min_val=1, max_val=65535)


def check_timeout(value: Any, label: str = "Timeout") -> int:
    """Validates timeout in seconds from 1 to 60."""
    return check_int(value, label=label, min_val=1, max_val=60)


def check_packets(value: Any, label: str = "Packets") -> int:
    """Validates packet count from 1 to 1000."""
    return check_int(value, label=label, min_val=1, max_val=1000)


def check_interval(value: Any, label: str = "Interval") -> int:
    """Validates interval in seconds from 1 to 60."""
    return check_int(value, label=label, min_val=1, max_val=60)


def check_concurrency(value: Any, label: str = "Concurrency") -> int:
    """Validates concurrency from 1 to 500."""
    return check_int(value, label=label, min_val=1, max_val=500)


def check_local_port_available(port: int) -> None:
    """Checks whether a local port is already bound or listening.

    Raises ValidationError if the port is already in use.
    """
    # 1. Check if a service is actively listening
    s_conn = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s_conn.settimeout(0.3)
    try:
        res = s_conn.connect_ex(("127.0.0.1", port))
        if res == 0:
            raise ValidationError(f"Local port {port} is already in use by another process")
    finally:
        s_conn.close()

    # 2. Check if port can be bound without SO_REUSEADDR
    s_bind = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s_bind.bind(("127.0.0.1", port))
    except (OSError, socket.error) as exc:
        raise ValidationError(f"Local port {port} is already in use by another process ({exc})")
    finally:
        try:
            s_bind.close()
        except Exception:
            pass


def check_forward_spec(
    spec: str,
    check_local_bind: bool = True,
) -> Tuple[str, int, Optional[str], Optional[int]]:
    """Validates an SSH port forwarding specification string.

    Supported formats:
        - "L:8080:host:80"     (Local forward)
        - "R:9000:localhost:22" (Remote forward)
        - "D:1080"             (Dynamic SOCKS forward)

    Returns (forward_type, local_or_bind_port, target_host, target_port).
    Raises ValidationError if any part is invalid or local port is already bound.
    """
    if not spec or not isinstance(spec, str):
        raise ValidationError("Port forward spec cannot be empty")

    raw = spec.strip()
    parts = raw.split(":")

    if not parts or parts[0] not in ("L", "R", "D"):
        raise ValidationError(
            f"Invalid port forward spec '{spec}'. Must start with L: (local), R: (remote), or D: (dynamic)"
        )

    fwd_type = parts[0]

    if fwd_type == "D":
        # Dynamic: D:1080
        if len(parts) != 2:
            raise ValidationError(
                f"Invalid dynamic forward spec '{spec}'. Expected format 'D:local_port' (e.g. 'D:1080')"
            )
        local_port = check_port(parts[1], label="Dynamic forward local port")
        if check_local_bind:
            check_local_port_available(local_port)
        return ("D", local_port, None, None)

    elif fwd_type in ("L", "R"):
        # Local: L:local_port:remote_host:remote_port
        # Remote: R:remote_port:local_host:local_port
        if len(parts) != 4:
            kind_name = "Local" if fwd_type == "L" else "Remote"
            format_eg = "L:8080:host:80" if fwd_type == "L" else "R:9000:localhost:22"
            raise ValidationError(
                f"Invalid {kind_name.lower()} forward spec '{spec}'. Expected '{format_eg}'"
            )

        port1 = check_port(parts[1], label=f"{fwd_type} listen port")
        host2 = parts[2].strip()
        if not host2:
            raise ValidationError("Target host in forward spec cannot be empty")

        # Validate host2 using parse_target
        try:
            parse_target(host2)
        except InvalidTarget as e:
            raise ValidationError(f"Invalid target host '{host2}' in forward spec: {e}")

        port2 = check_port(parts[3], label=f"{fwd_type} target port")

        if fwd_type == "L" and check_local_bind:
            check_local_port_available(port1)

        return (fwd_type, port1, host2, port2)

    raise ValidationError(f"Unknown forward spec type: {fwd_type}")


def check_key_file(
    file_path: str,
    passphrase: Optional[str] = None,
    is_public: bool = False,
) -> str:
    """Validates that a key file exists, is readable, and contains a valid key.

    Differentiates between:
        - File not found
        - File unreadable / permission denied
        - Missing passphrase ("passphrase needed")
        - Incorrect passphrase ("wrong passphrase")
        - Malformed key format
    """
    if not file_path or not str(file_path).strip():
        raise ValidationError("Key file path cannot be empty")

    path = os.path.expanduser(str(file_path).strip())

    if not os.path.exists(path):
        raise ValidationError(f"Key file does not exist: {path}")

    if not os.path.isfile(path):
        raise ValidationError(f"Key path is a directory, not a file: {path}")

    try:
        with open(path, "rb") as f:
            content = f.read()
    except PermissionError:
        raise ValidationError(f"Permission denied reading key file: {path}")
    except OSError as exc:
        raise ValidationError(f"Cannot read key file '{path}': {exc}")

    if not content:
        raise ValidationError(f"Key file '{path}' is empty")

    content_str = content.decode("utf-8", errors="replace").strip()

    if is_public:
        # Public key validation
        valid_prefixes = (
            "ssh-rsa",
            "ssh-dss",
            "ssh-ed25519",
            "ecdsa-sha2-nistp256",
            "ecdsa-sha2-nistp384",
            "ecdsa-sha2-nistp521",
            "sk-ssh-ed25519@openssh.com",
            "sk-ecdsa-sha2-nistp256@openssh.com",
            "---- BEGIN SSH2 PUBLIC KEY ----",
        )
        if not any(content_str.startswith(p) for p in valid_prefixes):
            raise ValidationError(f"File '{path}' does not contain a recognized SSH public key format")
        return path

    # Private key validation
    # Check for encryption headers
    is_encrypted = (
        "ENCRYPTED" in content_str
        or "Proc-Type: 4,ENCRYPTED" in content_str
        or "BEGIN OPENSSH PRIVATE KEY" in content_str and "bcrypt" in content_str
    )

    # Validate with asyncssh if installed
    try:
        import asyncssh  # type: ignore
        try:
            asyncssh.import_private_key(content, passphrase=passphrase)
        except asyncssh.KeyImportError as e:
            msg = str(e).lower()
            if "passphrase" in msg or "password" in msg:
                if not passphrase:
                    raise ValidationError(f"Passphrase needed for encrypted private key '{path}'")
                else:
                    raise ValidationError(f"Wrong passphrase for private key '{path}'")
            raise ValidationError(f"Invalid private key in '{path}': {e}")
        return path
    except ImportError:
        pass

    # Fallback to cryptography if installed
    try:
        from cryptography.hazmat.primitives import serialization  # type: ignore
        try:
            pw = passphrase.encode("utf-8") if passphrase else None
            serialization.load_pem_private_key(content, password=pw)
        except TypeError as te:
            # "Password was not given but private key is encrypted"
            raise ValidationError(f"Passphrase needed for encrypted private key '{path}'")
        except ValueError as ve:
            if "Bad decrypt" in str(ve) or "password" in str(ve).lower() or passphrase:
                raise ValidationError(f"Wrong passphrase for private key '{path}'")
            raise ValidationError(f"Invalid private key format in '{path}': {ve}")
        return path
    except ImportError:
        pass

    # Heuristic checks when crypto libs not installed
    if "BEGIN" not in content_str or "PRIVATE KEY" not in content_str:
        raise ValidationError(f"File '{path}' does not have standard PEM private key headers")

    if is_encrypted and not passphrase:
        raise ValidationError(f"Passphrase needed for encrypted private key '{path}'")

    return path


def check_scp_paths(action: str, local_path: str, remote_path: str) -> None:
    """Validates paths for scp / sftp file transfer operations."""
    if not local_path or not str(local_path).strip():
        raise ValidationError("Local path cannot be empty")
    if not remote_path or not str(remote_path).strip():
        raise ValidationError("Remote path cannot be empty")

    loc = os.path.expanduser(str(local_path).strip())

    if action == "upload":
        if not os.path.exists(loc):
            raise ValidationError(f"Local file does not exist: {loc}")
        if os.path.isdir(loc):
            raise ValidationError(f"Local path is a directory, expected a file: {loc}")
        if not os.access(loc, os.R_OK):
            raise ValidationError(f"Local file is not readable (permission denied): {loc}")

    elif action == "download":
        parent = os.path.dirname(loc) or "."
        if not os.path.exists(parent):
            raise ValidationError(f"Local destination directory does not exist: {parent}")
        if not os.access(parent, os.W_OK):
            raise ValidationError(f"Local destination directory is not writable: {parent}")


def check_field(field: Field, value: Any) -> Any:
    """Validates an individual Field and returns its coerced/validated value.

    Raises ValidationError on invalid input. Never silently clamps or defaults.
    """
    # Reject None or empty string if no valid default
    if value is None:
        raise ValidationError(f"Field '{field.label}' cannot be None")

    val_str = str(value).strip()

    # Numeric fields validation
    if field.is_numeric or (field.min_val is not None and field.max_val is not None):
        min_v = field.min_val if field.min_val is not None else 1
        max_v = field.max_val if field.max_val is not None else 65535
        return check_int(val_str, label=field.label, min_val=min_v, max_val=max_v)

    # Custom validator
    if field.validator:
        try:
            return field.validator(val_str)
        except Exception as exc:
            raise ValidationError(str(exc))

    # Field network kind validation
    res = field.validate_input(val_str)
    if not res.ok:
        raise ValidationError(res.message)

    return val_str


def check_params(tool: Tool, params: dict[str, Any]) -> dict[str, Any]:
    """Validates all parameters for a tool execution against its field schema.

    Returns the dictionary of validated parameters.
    Raises ValidationError if any parameter is invalid.
    """
    validated: dict[str, Any] = {}

    for fld in tool.fields:
        if fld.name in params:
            val = params[fld.name]
            validated[fld.name] = check_field(fld, val)
        else:
            # Check default
            if fld.default:
                validated[fld.name] = check_field(fld, fld.default)
            else:
                validated[fld.name] = ""

    # Pass through any extra params (like callbacks or internal options)
    for k, v in params.items():
        if k not in validated:
            validated[k] = v

    return validated
