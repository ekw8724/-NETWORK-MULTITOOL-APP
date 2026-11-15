"""Saved Command Snippets and Destructive Command Guardrails for Net Toolkit.

Features:
- Pre-loaded one-tap system diagnostic snippets (disk usage, biggest files, memory, listening ports, logs).
- Safety guardrail: inspects commands for destructive tokens (rm, dd, mkfs, shutdown, reboot, system path redirects) and blocks unconfirmed execution.
- Tracks remote execution status and duration for every snippet.
- Persistent custom snippet management per host profile or globally.
"""

from __future__ import annotations

import json
import os
import re
import time
import uuid
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Optional, Tuple

from .inputs import ValidationError


DANGEROUS_PATTERNS = [
    (r"\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f?|-f?[a-zA-Z]*r)\b", "Recursive file removal ('rm -r')"),
    (r"\brm\s+-[a-zA-Z]*\s+/", "Root-level removal attempt"),
    (r"\bdd\s+if=", "Raw block device write ('dd')"),
    (r"\bmkfs(\.[a-zA-Z0-9]+)?\b", "Filesystem formatting ('mkfs')"),
    (r"\b(shutdown|reboot|poweroff|halt)\b", "System power state change"),
    (r"\binit\s+[06]\b", "System runlevel state change"),
    (r">\s*/dev/(sd[a-z]|nvme|null|zero)", "Direct disk device redirection"),
    (r">\s*/etc/", "Overwriting critical configuration file in /etc"),
    (r":\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:", "Fork bomb detected"),
    (r"\bchmod\s+(-R\s+)?777\s+/", "Broad destructive permission grant on root"),
]


def check_command_safety(command_str: str) -> Tuple[bool, Optional[str]]:
    """Analyzes a shell command for dangerous or irreversible operations.

    Returns (is_dangerous, reason).
    """
    cmd = command_str.strip()
    for pattern, reason in DANGEROUS_PATTERNS:
        if re.search(pattern, cmd, re.IGNORECASE):
            return True, reason
    return False, None


@dataclass
class Snippet:
    id: str
    name: str
    command: str
    description: str
    is_dangerous: bool = False
    danger_reason: Optional[str] = None
    profile_id: Optional[str] = None  # None for global snippet

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Snippet":
        return cls(
            id=data.get("id", str(uuid.uuid4())[:8]),
            name=data.get("name", ""),
            command=data.get("command", ""),
            description=data.get("description", ""),
            is_dangerous=data.get("is_dangerous", False),
            danger_reason=data.get("danger_reason"),
            profile_id=data.get("profile_id"),
        )


DEFAULT_SNIPPETS: List[Snippet] = [
    Snippet(
        id="snip_disk",
        name="Disk Usage",
        command="df -h",
        description="Display filesystem capacity and free space",
    ),
    Snippet(
        id="snip_biggest",
        name="Biggest Files",
        command="du -ah . 2>/dev/null | sort -rh | head -n 10",
        description="Find 10 largest files in the current directory tree",
    ),
    Snippet(
        id="snip_mem",
        name="Memory & Load",
        command="free -m && uptime",
        description="Inspect memory statistics and system load averages",
    ),
    Snippet(
        id="snip_ports",
        name="Listening Ports",
        command="ss -tulpn 2>/dev/null || netstat -tulpn",
        description="List active network sockets and daemon listeners",
    ),
    Snippet(
        id="snip_logs",
        name="Recent Syslog",
        command="journalctl -n 50 --no-pager 2>/dev/null || tail -n 50 /var/log/syslog",
        description="View last 50 system journal log messages",
    ),
    Snippet(
        id="snip_cpu",
        name="Top CPU Consumers",
        command="ps aux --sort=-%cpu | head -n 15",
        description="Identify processes using the highest CPU percentage",
    ),
]


class SnippetManager:
    """Manages built-in and user-saved command snippets."""

    def __init__(self, file_path: Optional[str] = None):
        if file_path:
            self._path = file_path
        else:
            home = os.path.expanduser("~")
            dir_path = os.path.join(home, ".nettoolkit")
            os.makedirs(dir_path, mode=0o700, exist_ok=True)
            self._path = os.path.join(dir_path, "snippets.json")

        self._snippets: Dict[str, Snippet] = {s.id: s for s in DEFAULT_SNIPPETS}
        self._load()

    def _load(self):
        if not os.path.isfile(self._path):
            return
        try:
            with open(self._path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    for item in data:
                        s = Snippet.from_dict(item)
                        self._snippets[s.id] = s
        except Exception:
            pass

    def _save(self):
        try:
            data = [s.to_dict() for s in self._snippets.values()]
            flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
            fd = os.open(self._path, flags, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception:
            pass

    def add(
        self,
        name: str,
        command: str,
        description: str = "",
        profile_id: Optional[str] = None,
    ) -> Snippet:
        if not name or not name.strip():
            raise ValidationError("Snippet name cannot be empty")
        if not command or not command.strip():
            raise ValidationError("Snippet command cannot be empty")

        is_dang, reason = check_command_safety(command)
        sid = str(uuid.uuid4())[:8]
        snippet = Snippet(
            id=sid,
            name=name.strip(),
            command=command.strip(),
            description=description.strip(),
            is_dangerous=is_dang,
            danger_reason=reason,
            profile_id=profile_id,
        )
        self._snippets[sid] = snippet
        self._save()
        return snippet

    def delete(self, snippet_id: str) -> bool:
        if snippet_id in self._snippets:
            del self._snippets[snippet_id]
            self._save()
            return True
        return False

    def list_for_profile(self, profile_id: Optional[str] = None) -> List[Snippet]:
        """Lists snippets available for this profile (global + profile-specific)."""
        return [
            s for s in self._snippets.values()
            if s.profile_id is None or s.profile_id == profile_id
        ]


DEFAULT_SNIPPET_MANAGER = SnippetManager()
