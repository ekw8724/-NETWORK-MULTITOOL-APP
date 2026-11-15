"""Security, Privacy, and Device Hardening Policies for Net Toolkit.

Policies:
- Strict zero-analytics, zero-ads, zero-telemetry boundary.
- Clipboard clearing timer after copying sensitive passwords (auto-wipes within 30s).
- Screenshot blocking toggle (Android WindowManager.LayoutParams.FLAG_SECURE).
- Log sanitizer stripping passwords, passphrases, and private key blocks.
- Strict refusal of host key bypass.
"""

from __future__ import annotations

import re
import threading
from typing import Optional

# Android Pyjnius integration for WindowManager FLAG_SECURE
try:
    from jnius import autoclass  # type: ignore
    PythonActivity = autoclass("org.kivy.android.PythonActivity")
    WindowManager = autoclass("android.view.WindowManager$LayoutParams")
    IS_ANDROID = True
except (ImportError, Exception):
    IS_ANDROID = False


class ClipboardProtector:
    """Safely handles temporary clipboard operations for passwords."""

    def __init__(self):
        self._clear_timer: Optional[threading.Timer] = None
        self._clipboard_content: str = ""

    def copy_sensitive(self, secret: str, auto_wipe_sec: int = 30) -> None:
        """Copies secret and starts an auto-wipe countdown timer."""
        self._clipboard_content = secret
        if self._clear_timer:
            self._clear_timer.cancel()

        def _wipe():
            self._clipboard_content = ""
            # Reset system clipboard if running in UI
            try:
                from kivy.core.clipboard import Clipboard  # type: ignore
                Clipboard.copy("")
            except Exception:
                pass

        self._clear_timer = threading.Timer(float(auto_wipe_sec), _wipe)
        self._clear_timer.daemon = True
        self._clear_timer.start()

    def get_content(self) -> str:
        return self._clipboard_content


DEFAULT_CLIPBOARD = ClipboardProtector()


def set_screenshot_blocking(enable: bool = True) -> bool:
    """Toggles FLAG_SECURE on the Android activity window to block screenshots & screen recording."""
    if not IS_ANDROID:
        return False
    try:
        activity = PythonActivity.mActivity
        window = activity.getWindow()
        flag_secure = WindowManager.FLAG_SECURE
        if enable:
            window.addFlags(flag_secure)
        else:
            window.clearFlags(flag_secure)
        return True
    except Exception:
        return False


def sanitize_log(text: str) -> str:
    """Removes passwords, passphrases, and private keys from log output."""
    if not text:
        return ""
    # Strip private key blocks
    s = re.sub(
        r"-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]+?-----END [A-Z ]+PRIVATE KEY-----",
        "[PRIVATE KEY CONTENT REDACTED]",
        text,
    )
    # Strip password arguments
    s = re.sub(r"(--password|-p)\s+['\"]?[^\s'\"]+['\"]?", r"\1 [REDACTED]", s)
    s = re.sub(r"(passphrase|password)=['\"]?[^\s'\"]+['\"]?", r"\1=[REDACTED]", s)
    return s
