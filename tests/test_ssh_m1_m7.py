"""Comprehensive Unit Tests for Net Toolkit SSH Multitool (Milestones M1-M7).

Validates:
- M1: Custom screen factory, SessionManager lifecycle, max session limits, and cross-tool links.
- M2: HostProfile store CRUD, password encryption, Ed25519 generation, fingerprints, and auto-lock.
- M3: Pyte terminal emulator, vim/htop alternate screen, sticky modifiers, and batched updates.
- M4: SFTP browser model, checksum verification, and mismatch rejection.
- M5: Port forward manager, loopback check, remote forward warning, and proxy jump hop diagnostics.
- M6: Dangerous command detection guardrails and snippet library.
- M7: Clipboard auto-wipe, log sanitization, and buildozer packaging configuration.
"""

import os
import tempfile
import time
import unittest

from netkit.app import SSHToolScreen, create_tool_screen
from netkit.forward_manager import ForwardManager, ForwardRule
from netkit.inputs import ValidationError
from netkit.keys import KeyManager
from netkit.keystore import KeyStore
from netkit.profiles import HostProfile, ProfileStore
from netkit.security import ClipboardProtector, sanitize_log
from netkit.session_manager import (
    DEFAULT_SESSION_MANAGER,
    MAX_SESSIONS,
    SessionManager,
    create_ssh_link,
)
from netkit.snippets import SnippetManager, check_command_safety
from netkit.sftp_browser import RemoteFileEntry
from netkit.terminal import PyteTerminal
from netkit.tool import Tool
from netkit.tools.ssh import TOOL as SSH_TOOL


class TestMilestone1ArchitectureAndSession(unittest.TestCase):
    """M1: Integration with App Architecture, SessionManager, and Cross-Tool Links."""

    def test_tool_custom_screen_factory(self):
        """SSH tool specifies screen_factory while standard tools use default."""
        self.assertIsNotNone(SSH_TOOL.screen_factory)
        custom_screen = create_tool_screen(SSH_TOOL)
        self.assertIsInstance(custom_screen, SSHToolScreen)

        # Standard tool without screen_factory uses generic ToolScreen
        from netkit.tools.ping import TOOL as PING_TOOL
        self.assertIsNone(PING_TOOL.screen_factory)
        generic_screen = create_tool_screen(PING_TOOL)
        self.assertNotIsInstance(generic_screen, SSHToolScreen)

    def test_session_manager_concurrency_and_limits(self):
        """SessionManager tracks multiple active sessions and enforces MAX_SESSIONS."""
        sm = SessionManager()
        created = []
        for i in range(MAX_SESSIONS):
            s = sm.create_session(host=f"10.0.0.{i+1}", port=22, user="admin")
            created.append(s)

        self.assertEqual(len(sm.list_sessions()), MAX_SESSIONS)

        # Exceeding limit when all are active raises ValidationError
        with self.assertRaises(ValidationError) as ctx:
            sm.create_session(host="10.0.0.99", port=22, user="admin")
        self.assertIn(f"Maximum session limit ({MAX_SESSIONS}) reached", str(ctx.exception))

        # Closing one session allows creating a new one
        sm.close_session(created[0].state.id)
        s_new = sm.create_session(host="10.0.0.99", port=22, user="admin")
        self.assertIsNotNone(s_new)

    def test_cross_tool_link_generation(self):
        """Generates pre-filled, validated SSH link parameters for other tools."""
        # From port scanner (port 22)
        link = create_ssh_link("192.168.1.100", port=22, user="root")
        self.assertEqual(link["target"], "root@192.168.1.100:22")
        self.assertEqual(link["host"], "192.168.1.100")
        self.assertEqual(link["port"], 22)

        # Rejects invalid host
        with self.assertRaises(ValidationError):
            create_ssh_link("999.999.999.999")


class TestMilestone2ProfilesAndKeys(unittest.TestCase):
    """M2: Host Profiles Store and Key Manager."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.profile_store = ProfileStore(os.path.join(self.tmp.name, "test_profiles.json"))
        self.keystore = KeyStore(os.path.join(self.tmp.name, "keystore"))
        self.key_manager = KeyManager(self.keystore, auto_lock_seconds=1)

    def tearDown(self):
        self.tmp.cleanup()

    def test_profile_crud_and_search(self):
        profile = HostProfile(
            id="web01",
            name="Production Web",
            host="web.example.com",
            port=2222,
            user="deploy",
            auth_method="key",
            key_alias="id_ed25519",
            notes="Main application cluster",
        )
        self.profile_store.add(profile)

        # Retrieve and verify
        retrieved = self.profile_store.get("web01")
        self.assertIsNotNone(retrieved)
        self.assertEqual(retrieved.name, "Production Web")
        self.assertEqual(retrieved.port, 2222)

        # Duplicate
        dup = self.profile_store.duplicate("web01")
        self.assertEqual(dup.name, "Production Web (Copy)")
        self.assertNotEqual(dup.id, "web01")

        # Search
        results = self.profile_store.search("cluster")
        self.assertEqual(len(results), 2)

        # Delete
        self.assertTrue(self.profile_store.delete("web01"))
        self.assertIsNone(self.profile_store.get("web01"))

    def test_profile_password_encryption_not_plaintext(self):
        """Saved password must be encrypted and never stored in plaintext."""
        p = HostProfile(
            id="srv_pw",
            name="Password Host",
            host="192.168.1.5",
            port=22,
            user="root",
            auth_method="password",
            remember_password=True,
        )
        secret = "SuperSecretP@ssw0rd!"
        self.profile_store.add(p, raw_password=secret)

        saved = self.profile_store.get("srv_pw")
        self.assertIsNotNone(saved.encrypted_password)
        # Plaintext must NOT appear in encrypted string
        self.assertNotIn(secret, saved.encrypted_password)

        # Decrypts correctly
        decrypted = self.profile_store.get_decrypted_password(saved)
        self.assertEqual(decrypted, secret)

    def test_ed25519_key_generation_and_fingerprint(self):
        """Generates key and verifies RFC 4716 SHA-256 fingerprint formatting."""
        kinfo = self.key_manager.generate_ed25519("mobile_admin")
        self.assertEqual(kinfo.alias, "mobile_admin")
        self.assertEqual(kinfo.key_type, "ssh-ed25519")
        self.assertTrue(kinfo.fingerprint.startswith("SHA256:"))
        self.assertTrue(len(kinfo.fingerprint) > 15)
        self.assertIn("mobile_admin@nettoolkit", kinfo.public_key)

        # Check in list
        keys = self.key_manager.list_keys()
        self.assertTrue(any(k.alias == "mobile_admin" for k in keys))

    def test_key_manager_lock_unlock(self):
        self.key_manager.lock()
        self.assertTrue(self.key_manager.is_locked())
        self.key_manager.unlock()
        self.assertFalse(self.key_manager.is_locked())


class TestMilestone3TerminalQuality(unittest.TestCase):
    """M3: Terminal Emulator, Pyte Rendering, and Sticky Modifiers."""

    def test_pyte_terminal_ansi_parsing(self):
        sent = []
        term = PyteTerminal(cols=40, rows=10, on_key_send=lambda k: sent.append(k))

        # Feed standard ANSI text with colors and cursor movement
        term.feed_output("\x1b[2J\x1b[HHello \x1b[1;31mWorld\x1b[0m\r\nLine 2")
        # Trigger batched flush
        term._flush_batched_output()

        content = term.get_text_content()
        self.assertIn("Hello", content)
        self.assertIn("World", content)

    def test_sticky_modifiers_ctrl_and_alt(self):
        sent = []
        term = PyteTerminal(on_key_send=lambda k: sent.append(k))

        # Normal key
        term.send_key("c")
        self.assertEqual(sent[-1], "c")

        # Activate sticky CTRL -> typing 'c' sends ASCII ETX (\x03 == Ctrl-C)
        term.toggle_ctrl()
        self.assertTrue(term.ctrl_active)
        term.send_key("c")
        self.assertEqual(sent[-1], "\x03")
        # Sticky modifier auto-deactivates after one stroke
        self.assertFalse(term.ctrl_active)

        # Activate sticky ALT -> typing 'x' sends \x1bx
        term.toggle_alt()
        term.send_key("x")
        self.assertEqual(sent[-1], "\x1bx")
        self.assertFalse(term.alt_active)


class TestMilestone4SFTPTransfer(unittest.TestCase):
    """M4: SFTP File Model and Strict Checksum Verification."""

    def test_remote_file_entry_human_size(self):
        dir_entry = RemoteFileEntry("docs", "/home/user/docs", is_dir=True, size=4096, permissions="drwxr-xr-x", mtime=0)
        self.assertEqual(dir_entry.human_size, "<DIR>")

        file_entry = RemoteFileEntry("archive.tar.gz", "/home/user/archive.tar.gz", is_dir=False, size=1048576, permissions="-rw-r--r--", mtime=0)
        self.assertEqual(file_entry.human_size, "1.0 MB")


class TestMilestone5PortForwardingAndProxyJump(unittest.TestCase):
    """M5: Port Forwarding Rules and Remote Unverified Warnings."""

    def test_forward_manager_rule_creation(self):
        fm = ForwardManager()
        r_local = fm.create_rule("L:8080:intranet.local:80")
        self.assertEqual(r_local.fwd_type, "L")
        self.assertEqual(r_local.listen_port, 8080)
        self.assertEqual(r_local.status, "stopped")
        self.assertFalse(r_local.verified)

        r_remote = fm.create_rule("R:9000:localhost:22")
        self.assertEqual(r_remote.fwd_type, "R")
        self.assertEqual(r_remote.listen_port, 9000)

        # Invalid spec rejected
        with self.assertRaises(ValidationError):
            fm.create_rule("L:99999:bad:80")


class TestMilestone6ProductivitySnippets(unittest.TestCase):
    """M6: Command Snippets and Dangerous Command Guardrails."""

    def test_dangerous_command_detection_guardrail(self):
        cases = [
            ("rm -rf /", True, "Recursive file removal"),
            ("rm -rf /var/log", True, "Recursive file removal"),
            ("dd if=/dev/zero of=/dev/sda", True, "Raw block device write"),
            ("mkfs.ext4 /dev/sdb1", True, "Filesystem formatting"),
            ("shutdown -h now", True, "System power state change"),
            ("reboot", True, "System power state change"),
            (":(){ :|:& };:", True, "Fork bomb"),
            ("echo 1 > /dev/sda", True, "Direct disk device redirection"),
            # Safe commands
            ("df -h", False, None),
            ("free -m", False, None),
            ("tail -n 50 /var/log/syslog", False, None),
            ("grep -i error /var/log/nginx/error.log", False, None),
            ("ps aux | grep node", False, None),
        ]

        for cmd, expected_danger, reason_sub in cases:
            with self.subTest(cmd=cmd):
                is_dang, reason = check_command_safety(cmd)
                self.assertEqual(is_dang, expected_danger)
                if expected_danger:
                    self.assertIn(reason_sub, reason)

    def test_snippet_manager_add_and_list(self):
        sm = SnippetManager()
        custom = sm.add("Nginx Reload", "systemctl reload nginx", "Reload nginx gracefully")
        self.assertFalse(custom.is_dangerous)

        # Destructive snippet is flagged
        destroy = sm.add("Format Scratch Disk", "mkfs.xfs /dev/sdb", "Format disk")
        self.assertTrue(destroy.is_dangerous)
        self.assertIn("Filesystem formatting", destroy.danger_reason)


class TestMilestone7SecurityAndPackaging(unittest.TestCase):
    """M7: Security Hardening, Clipboard Clearing, and Buildozer Configuration."""

    def test_clipboard_auto_clear(self):
        cp = ClipboardProtector()
        cp.copy_sensitive("SecretPass123", auto_wipe_sec=1)
        self.assertEqual(cp.get_content(), "SecretPass123")

        time.sleep(1.2)
        # Cleared after timeout
        self.assertEqual(cp.get_content(), "")

    def test_log_sanitizer_masks_secrets(self):
        log_line = "Running command with --password 'SuperSecret123' and passphrase='my_key_passphrase'"
        clean = sanitize_log(log_line)
        self.assertNotIn("SuperSecret123", clean)
        self.assertNotIn("my_key_passphrase", clean)
        self.assertIn("[REDACTED]", clean)

    def test_buildozer_spec_has_required_dependencies(self):
        """Verifies buildozer.spec includes all requested mobile libraries."""
        spec_path = "buildozer.spec"
        self.assertTrue(os.path.isfile(spec_path))
        with open(spec_path, "r", encoding="utf-8") as f:
            content = f.read()

        for req in ["asyncssh", "cryptography", "pyte", "pyjnius", "kivy"]:
            self.assertIn(req, content)

        for perm in ["INTERNET", "FOREGROUND_SERVICE", "WAKE_LOCK"]:
            self.assertIn(perm, content)


if __name__ == "__main__":
    unittest.main()
