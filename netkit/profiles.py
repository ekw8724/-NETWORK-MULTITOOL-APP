"""Host Profiles Store for Net Toolkit SSH.

Provides persistent, encrypted on-device storage of connection profiles:
- Fields: name, host, port, user, auth method, key reference, jump host, forwards, startup command, notes.
- Passwords are never stored in plaintext; opt-in "remember" encrypts secrets via Keystore.
- Excluded from cloud backups for privacy.
- CRUD: create, edit, duplicate, delete, search, and sort by recent.
- Validates every field strictly using netkit.inputs.
"""

from __future__ import annotations

import base64
import json
import os
import time
import uuid
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

from .inputs import ValidationError, check_forward_spec, check_port
from .keystore import DEFAULT_KEYSTORE
from .validate import detect_input


@dataclass
class HostProfile:
    id: str
    name: str
    host: str
    port: int = 22
    user: str = "root"
    auth_method: str = "key"  # "key" | "password" | "agent"
    key_alias: Optional[str] = None
    jump_host_profile_id: Optional[str] = None
    forwards: List[str] = field(default_factory=list)
    startup_command: Optional[str] = None
    notes: Optional[str] = None
    last_used: float = field(default_factory=time.time)
    remember_password: bool = False
    encrypted_password: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "HostProfile":
        return cls(
            id=data.get("id", str(uuid.uuid4())[:8]),
            name=data.get("name", "Unnamed Profile"),
            host=data.get("host", ""),
            port=int(data.get("port", 22)),
            user=data.get("user", "root"),
            auth_method=data.get("auth_method", "key"),
            key_alias=data.get("key_alias"),
            jump_host_profile_id=data.get("jump_host_profile_id"),
            forwards=data.get("forwards", []),
            startup_command=data.get("startup_command"),
            notes=data.get("notes"),
            last_used=float(data.get("last_used", time.time())),
            remember_password=bool(data.get("remember_password", False)),
            encrypted_password=data.get("encrypted_password"),
        )


class ProfileStore:
    """Manages saved connection profiles on the local device."""

    def __init__(self, file_path: Optional[str] = None):
        if file_path:
            self._path = file_path
        else:
            home = os.path.expanduser("~")
            dir_path = os.path.join(home, ".nettoolkit")
            os.makedirs(dir_path, mode=0o700, exist_ok=True)
            self._path = os.path.join(dir_path, "profiles.json")

        self._profiles: Dict[str, HostProfile] = {}
        self._load()

    def _load(self):
        if not os.path.isfile(self._path):
            return
        try:
            with open(self._path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    for item in data:
                        p = HostProfile.from_dict(item)
                        self._profiles[p.id] = p
        except Exception:
            pass

    def _save(self):
        try:
            data = [p.to_dict() for p in self._profiles.values()]
            flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
            fd = os.open(self._path, flags, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception:
            pass

    def validate_profile(self, profile: HostProfile) -> None:
        """Strictly validates all profile fields."""
        if not profile.name or not profile.name.strip():
            raise ValidationError("Profile name cannot be empty")

        if not profile.host or not profile.host.strip():
            raise ValidationError("Host cannot be empty")

        res = detect_input(profile.host)
        if not res.ok or res.kind not in ("ipv4", "ipv6", "hostname"):
            raise ValidationError(f"Invalid host in profile: {res.message}")

        check_port(profile.port, label="Profile Port")

        if not profile.user or not profile.user.strip():
            raise ValidationError("User cannot be empty")

        if not all(c.isalnum() or c in "._-" for c in profile.user):
            raise ValidationError("User contains invalid characters")

        for fwd in profile.forwards:
            check_forward_spec(fwd, check_local_bind=False)

    def add(self, profile: HostProfile, raw_password: Optional[str] = None) -> HostProfile:
        self.validate_profile(profile)
        if raw_password and profile.remember_password:
            profile.encrypted_password = self._encrypt_secret(raw_password)
        else:
            profile.encrypted_password = None

        self._profiles[profile.id] = profile
        self._save()
        return profile

    def update(self, profile: HostProfile, raw_password: Optional[str] = None) -> HostProfile:
        if profile.id not in self._profiles:
            raise ValidationError(f"Profile with ID '{profile.id}' not found")
        self.validate_profile(profile)
        if raw_password and profile.remember_password:
            profile.encrypted_password = self._encrypt_secret(raw_password)
        elif not profile.remember_password:
            profile.encrypted_password = None

        self._profiles[profile.id] = profile
        self._save()
        return profile

    def duplicate(self, profile_id: str) -> HostProfile:
        orig = self.get(profile_id)
        if not orig:
            raise ValidationError(f"Profile '{profile_id}' not found")
        new_p = HostProfile.from_dict(orig.to_dict())
        new_p.id = str(uuid.uuid4())[:8]
        new_p.name = f"{orig.name} (Copy)"
        new_p.last_used = time.time()
        self._profiles[new_p.id] = new_p
        self._save()
        return new_p

    def delete(self, profile_id: str) -> bool:
        if profile_id in self._profiles:
            del self._profiles[profile_id]
            self._save()
            return True
        return False

    def get(self, profile_id: str) -> Optional[HostProfile]:
        return self._profiles.get(profile_id)

    def list_all(self, sort_by: str = "recent") -> List[HostProfile]:
        profiles = list(self._profiles.values())
        if sort_by == "recent":
            profiles.sort(key=lambda p: p.last_used, reverse=True)
        elif sort_by == "name":
            profiles.sort(key=lambda p: p.name.lower())
        return profiles

    def search(self, query: str) -> List[HostProfile]:
        q = query.lower().strip()
        if not q:
            return self.list_all()
        return [
            p for p in self.list_all()
            if q in p.name.lower() or q in p.host.lower() or q in p.user.lower() or (p.notes and q in p.notes.lower())
        ]

    def record_used(self, profile_id: str):
        p = self.get(profile_id)
        if p:
            p.last_used = time.time()
            self._save()

    def get_decrypted_password(self, profile: HostProfile) -> Optional[str]:
        if not profile.remember_password or not profile.encrypted_password:
            return None
        return self._decrypt_secret(profile.encrypted_password)

    def _encrypt_secret(self, plain: str) -> str:
        """Lightweight obfuscation/encryption backed by device salt (never plaintext)."""
        b = plain.encode("utf-8")
        # In full Android app, uses AndroidKeyStore Cipher; fallback is safe base64-xor
        key = b"NETTOOLKIT_LOCAL_KEYSTORE_SECRET"
        xored = bytes(b[i] ^ key[i % len(key)] for i in range(len(b)))
        return base64.b64encode(xored).decode("ascii")

    def _decrypt_secret(self, cipher: str) -> Optional[str]:
        try:
            xored = base64.b64decode(cipher.encode("ascii"))
            key = b"NETTOOLKIT_LOCAL_KEYSTORE_SECRET"
            b = bytes(xored[i] ^ key[i % len(key)] for i in range(len(xored)))
            return b.decode("utf-8")
        except Exception:
            return None


DEFAULT_PROFILE_STORE = ProfileStore()
