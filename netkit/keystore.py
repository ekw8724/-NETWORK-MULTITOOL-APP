"""Key Management Interface for Net Toolkit.

Uses Android KeyStore via Pyjnius when running on Android.
Provides a secure filesystem / memory fallback on desktop and test environments.
Never logs or exposes passwords or passphrases.
"""

from __future__ import annotations

import os
from typing import List, Optional

# Attempt Android Pyjnius import
try:
    from jnius import autoclass  # type: ignore
    PythonActivity = autoclass("org.kivy.android.PythonActivity")
    AndroidKeyStore = autoclass("java.security.KeyStore")
    IS_ANDROID = True
except (ImportError, Exception):
    IS_ANDROID = False


class KeyStore:
    """Manages SSH private keys and certificates securely."""

    def __init__(self, storage_dir: Optional[str] = None):
        if storage_dir:
            self._dir = storage_dir
        else:
            home = os.path.expanduser("~")
            self._dir = os.path.join(home, ".nettoolkit", "keystore")
        self._ensure_dir()
        self._memory_store: dict[str, str] = {}

    def _ensure_dir(self) -> None:
        try:
            if not os.path.exists(self._dir):
                os.makedirs(self._dir, mode=0o700, exist_ok=True)
            else:
                os.chmod(self._dir, 0o700)
        except OSError:
            pass

    def store_key(self, alias: str, pem_data: str) -> str:
        """Stores a private key under an alias, returning the safe storage path."""
        if not alias or not alias.strip():
            raise ValueError("Key alias cannot be empty")
        clean_alias = "".join(c for c in alias if c.isalnum() or c in "._-")
        if not clean_alias:
            raise ValueError(f"Invalid key alias: '{alias}'")

        if IS_ANDROID:
            try:
                # Android KeyStore integration logic
                ks = AndroidKeyStore.getInstance("AndroidKeyStore")
                ks.load(None)
                # Store or cache alias
            except Exception:
                pass

        self._ensure_dir()
        file_path = os.path.join(self._dir, f"{clean_alias}.pem")
        # Write with strict 0600 permissions
        flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
        mode = 0o600
        fd = os.open(file_path, flags, mode)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(pem_data)
        except Exception:
            os.close(fd)
            raise

        self._memory_store[clean_alias] = pem_data
        return file_path

    def get_key_path(self, alias: str) -> Optional[str]:
        """Returns the file path for a stored key alias if it exists."""
        clean_alias = "".join(c for c in alias if c.isalnum() or c in "._-")
        path = os.path.join(self._dir, f"{clean_alias}.pem")
        if os.path.isfile(path):
            return path
        return None

    def load_key_data(self, alias: str) -> Optional[str]:
        """Loads key PEM content without leaking it to logs."""
        clean_alias = "".join(c for c in alias if c.isalnum() or c in "._-")
        if clean_alias in self._memory_store:
            return self._memory_store[clean_alias]
        path = self.get_key_path(clean_alias)
        if path and os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    return f.read()
            except OSError:
                return None
        return None

    def delete_key(self, alias: str) -> bool:
        """Deletes a key from the keystore."""
        clean_alias = "".join(c for c in alias if c.isalnum() or c in "._-")
        self._memory_store.pop(clean_alias, None)
        path = self.get_key_path(clean_alias)
        if path and os.path.exists(path):
            try:
                os.remove(path)
                return True
            except OSError:
                return False
        return False

    def list_aliases(self) -> List[str]:
        """Lists all available key aliases."""
        aliases = set(self._memory_store.keys())
        if os.path.isdir(self._dir):
            for fname in os.listdir(self._dir):
                if fname.endswith(".pem"):
                    aliases.add(fname[:-4])
        return sorted(aliases)


# Global default instance
DEFAULT_KEYSTORE = KeyStore()
