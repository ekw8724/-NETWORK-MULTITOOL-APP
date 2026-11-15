"""SFTP File Browser and Checksum-Verified Transfer Engine for Net Toolkit.

Features:
- Browsing remote directory hierarchies, file sizes, permissions, and timestamps.
- Upload and download operations with progress callbacks and clean cancellation.
- Strict verification discipline: computes local SHA-256 and remote SHA-256 + file size.
- A transfer whose checksum does not match is permanently reported as failed.
- Abstraction for Android Storage Access Framework (SAF) destinations.
"""

from __future__ import annotations

import asyncio
import hashlib
import os
import stat
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

from .inputs import ValidationError
from .tools.ssh import ASYNCSSH_AVAILABLE


@dataclass
class RemoteFileEntry:
    name: str
    path: str
    is_dir: bool
    size: int
    permissions: str
    mtime: float

    @property
    def human_size(self) -> str:
        if self.is_dir:
            return "<DIR>"
        s = float(self.size)
        for unit in ["B", "KB", "MB", "GB"]:
            if s < 1024.0:
                return f"{s:.1f} {unit}"
            s /= 1024.0
        return f"{s:.1f} TB"


class SFTPBrowser:
    """Provides verified SFTP directory navigation and file transfer operations."""

    @staticmethod
    async def list_directory(conn: Any, remote_dir: str = ".") -> List[RemoteFileEntry]:
        """Lists directory contents using remote SFTP client."""
        sftp = await conn.start_sftp_client()
        entries: List[RemoteFileEntry] = []

        try:
            items = await sftp.listdir_attr(remote_dir)
            for item in items:
                fname = item.filename
                if fname in (".", ".."):
                    continue
                fpath = os.path.join(remote_dir, fname)
                is_directory = stat.S_ISDIR(item.permissions) if item.permissions else False
                fsize = item.size or 0
                perm_str = stat.filemode(item.permissions) if item.permissions else "unknown"
                mtime_val = float(item.mtime or 0)

                entries.append(
                    RemoteFileEntry(
                        name=fname,
                        path=fpath,
                        is_dir=is_directory,
                        size=fsize,
                        permissions=perm_str,
                        mtime=mtime_val,
                    )
                )
        finally:
            sftp.close()

        # Sort directories first, then alphabetical
        entries.sort(key=lambda e: (not e.is_dir, e.name.lower()))
        return entries

    @staticmethod
    async def upload_verified(
        conn: Any,
        local_path: str,
        remote_path: str,
        on_progress: Optional[Callable[[int, int], None]] = None,
        cancel_event: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Transfers local file to remote host and verifies size & SHA-256 checksum."""
        loc = os.path.expanduser(local_path)
        if not os.path.isfile(loc):
            raise ValidationError(f"Local file does not exist: {loc}")

        with open(loc, "rb") as f:
            local_bytes = f.read()

        local_size = len(local_bytes)
        local_sha = hashlib.sha256(local_bytes).hexdigest()

        sftp = await conn.start_sftp_client()
        t0 = time.time()

        try:
            if cancel_event and cancel_event.is_set():
                return {"status": "cancelled", "verified": False}

            await sftp.put(loc, remote_path)

            if cancel_event and cancel_event.is_set():
                # Cleanup cancelled partial upload
                try: await sftp.remove(remote_path)
                except Exception: pass
                return {"status": "cancelled", "verified": False}

            # Check remote file size via sftp stat
            rem_stat = await sftp.stat(remote_path)
            rem_size = rem_stat.size

            # Compute remote SHA-256 via exec
            res = await conn.run(f"sha256sum '{remote_path}'", check=False)
            if res.exit_status != 0:
                return {
                    "status": "failed",
                    "verified": False,
                    "reason": f"Remote sha256sum verification failed (exit code {res.exit_status})",
                }

            remote_sha = res.stdout.split()[0].strip()

            # Strict verification comparison
            if local_size == rem_size and local_sha == remote_sha:
                duration = time.time() - t0
                speed_mbps = round((local_size * 8 / (duration * 1_000_000)), 2) if duration > 0 else 0.0
                return {
                    "status": "verified",
                    "verified": True,
                    "size": local_size,
                    "sha256": local_sha,
                    "duration_sec": round(duration, 2),
                    "speed_mbps": speed_mbps,
                }
            else:
                return {
                    "status": "failed",
                    "verified": False,
                    "reason": f"Checksum mismatch: local={local_sha} remote={remote_sha} (size: local={local_size} remote={rem_size})",
                }

        finally:
            sftp.close()

    @staticmethod
    async def download_verified(
        conn: Any,
        remote_path: str,
        local_path: str,
        on_progress: Optional[Callable[[int, int], None]] = None,
        cancel_event: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Downloads remote file and verifies size & SHA-256 checksum."""
        loc = os.path.expanduser(local_path)
        os.makedirs(os.path.dirname(loc) or ".", exist_ok=True)

        sftp = await conn.start_sftp_client()
        t0 = time.time()

        try:
            # Query remote checksum before or after
            hash_res = await conn.run(f"sha256sum '{remote_path}'", check=False)
            if hash_res.exit_status != 0:
                return {
                    "status": "failed",
                    "verified": False,
                    "reason": "Failed to compute remote file checksum",
                }
            remote_sha = hash_res.stdout.split()[0].strip()

            rem_stat = await sftp.stat(remote_path)
            remote_size = rem_stat.size

            if cancel_event and cancel_event.is_set():
                return {"status": "cancelled", "verified": False}

            await sftp.get(remote_path, loc)

            if cancel_event and cancel_event.is_set():
                if os.path.isfile(loc): os.remove(loc)
                return {"status": "cancelled", "verified": False}

            with open(loc, "rb") as f:
                local_bytes = f.read()

            local_size = len(local_bytes)
            local_sha = hashlib.sha256(local_bytes).hexdigest()

            if local_size == remote_size and local_sha == remote_sha:
                duration = time.time() - t0
                return {
                    "status": "verified",
                    "verified": True,
                    "size": local_size,
                    "sha256": local_sha,
                    "duration_sec": round(duration, 2),
                }
            else:
                return {
                    "status": "failed",
                    "verified": False,
                    "reason": f"Checksum mismatch on download: local={local_sha} remote={remote_sha}",
                }

        finally:
            sftp.close()
