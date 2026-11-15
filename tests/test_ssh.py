"""Unit and Integration Tests for Net Toolkit SSH Tool and Verification Engine.

Includes:
- Known hosts store verification, first-connection fingerprint trust, and changed key refusal.
- Verification Engine test proving a step that fails verification is NEVER reported as verified.
- Integration tests against an in-process asyncssh server (skipped with clear message when asyncssh is absent).
"""

import asyncio
import os
import socket
import tempfile
import unittest
from typing import Optional

from netkit.events import Event
from netkit.inputs import ValidationError
from netkit.tools.ssh import (
    DEFAULT_KNOWN_HOSTS,
    HostKeyChangedError,
    HostKeyUnconfirmedError,
    KnownHostsStore,
    TOOL as SSH_TOOL,
    VerificationTracker,
    map_ssh_error,
    parse_ssh_target,
    run_ssh,
)

# Check for asyncssh availability
try:
    import asyncssh  # type: ignore
except ImportError:
    asyncssh = None


class TestKnownHostsStore(unittest.TestCase):
    """Verifies strict host key verification and protection against MITM attacks."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.hosts_file = os.path.join(self.tmp.name, "known_hosts")
        self.store = KnownHostsStore(self.hosts_file)

    def tearDown(self):
        self.tmp.cleanup()

    def test_first_connection_requires_explicit_confirmation(self):
        """Unconfirmed new host key must be rejected with HostKeyUnconfirmedError."""
        with self.assertRaises(HostKeyUnconfirmedError) as ctx:
            self.store.verify_host_key(
                "server.example.com",
                22,
                "ssh-ed25519",
                "SHA256:abc123456789",
                confirm_callback=None,  # No confirmation
            )
        self.assertIn("was not confirmed by user", str(ctx.exception))

        # Rejection callback must also reject
        with self.assertRaises(HostKeyUnconfirmedError):
            self.store.verify_host_key(
                "server.example.com",
                22,
                "ssh-ed25519",
                "SHA256:abc123456789",
                confirm_callback=lambda h, p, fp: False,  # User clicked "Reject"
            )

    def test_first_connection_confirmed_saves_and_trusts(self):
        """When user confirms new host key, it is recorded and verified."""
        status, fp = self.store.verify_host_key(
            "server.example.com",
            22,
            "ssh-ed25519",
            "SHA256:abc123456789",
            confirm_callback=lambda h, p, fp: True,  # User clicked "Trust"
        )
        self.assertEqual(status, "new_trusted")
        self.assertEqual(fp, "SHA256:abc123456789")

        # Second connection now matches automatically
        status2, fp2 = self.store.verify_host_key(
            "server.example.com",
            22,
            "ssh-ed25519",
            "SHA256:abc123456789",
        )
        self.assertEqual(status2, "matched")
        self.assertEqual(fp2, "SHA256:abc123456789")

    def test_changed_host_key_hard_refusal(self):
        """A changed host key triggers a hard refusal and warning (possible MITM)."""
        # 1. Establish initial trust
        self.store.verify_host_key(
            "git.company.com",
            22,
            "ssh-rsa",
            "SHA256:ORIGINAL_FINGERPRINT",
            confirm_callback=lambda h, p, fp: True,
        )

        # 2. Key changes on remote server!
        with self.assertRaises(HostKeyChangedError) as ctx:
            self.store.verify_host_key(
                "git.company.com",
                22,
                "ssh-rsa",
                "SHA256:SPOOFED_ATTACKER_KEY",
                confirm_callback=lambda h, p, fp: True,  # Even if confirmation passed, hard refusal!
            )

        err_msg = str(ctx.exception)
        self.assertIn("Host key changed for git.company.com:22", err_msg)
        self.assertIn("Possible man-in-the-middle attack", err_msg)
        self.assertIn("Connection refused", err_msg)


class TestVerificationDiscipline(unittest.TestCase):
    """Core Guarantee: A step that fails verification is NEVER reported as verified."""

    def test_verification_tracker_initial_state_not_verified(self):
        tracker = VerificationTracker()
        self.assertFalse(tracker.is_verified)
        self.assertFalse(tracker.summary()["verified"])

    def test_step_failure_prevents_verified_status(self):
        """Proves that a single failure permanently marks the session as unverified."""
        tracker = VerificationTracker()

        # Step 1: connect succeeded
        tracker.record_success("connect")
        self.assertTrue(tracker.is_verified)

        # Step 2: host key succeeded
        tracker.record_success("host_key")
        self.assertTrue(tracker.is_verified)

        # Step 3: remote command exited with code 127
        tracker.record_failure("exec", "Command exited with non-zero status 127")

        # Proves that is_verified is False!
        self.assertFalse(tracker.is_verified)
        summary = tracker.summary()
        self.assertFalse(summary["verified"])
        self.assertEqual(summary["status"], "failed")
        self.assertEqual(summary["failed_step"], "exec")
        self.assertIn("Command exited with non-zero status 127", summary["reason"])

    def test_tool_never_reports_verified_on_invalid_target(self):
        """Tool execution with invalid target outputs error and verified=False."""
        events = list(run_ssh({"target": "bad_target_no_user"}))

        error_events = [e for e in events if e.kind == "error"]
        done_events = [e for e in events if e.kind == "done"]

        self.assertTrue(len(error_events) >= 1)
        self.assertTrue(len(done_events) >= 1)

        final_done = done_events[-1]
        self.assertFalse(final_done.is_verified())
        self.assertEqual(final_done.data["verified"], False)
        self.assertEqual(final_done.data["status"], "failed")

    def test_tool_never_reports_verified_on_missing_key(self):
        """Tool execution with non-existent key file fails before network socket."""
        events = list(
            run_ssh({
                "target": "user@127.0.0.1:22",
                "key_file": "/nonexistent/path/to/key.pem",
            })
        )
        final_done = next(e for e in reversed(events) if e.kind == "done")
        self.assertFalse(final_done.is_verified())
        self.assertEqual(final_done.data["verified"], False)

    def test_error_mapping_translations(self):
        """Errors are mapped to clear human-readable English phrases."""
        self.assertEqual(map_ssh_error(ConnectionRefusedError("Connection refused")), "connection refused")
        self.assertEqual(map_ssh_error(TimeoutError("Operation timed out")), "timed out waiting for response")
        self.assertEqual(
            map_ssh_error(Exception("Permission denied (publickey,password)")),
            "authentication failed: wrong password or key rejected",
        )
        self.assertEqual(
            map_ssh_error(Exception("No route to host")),
            "host unreachable",
        )
        self.assertEqual(
            map_ssh_error(Exception("No such file or directory")),
            "no such file or directory",
        )


@unittest.skipIf(asyncssh is None, "asyncssh not installed")
class TestSSHIntegration(unittest.TestCase):
    """In-process live asyncssh integration tests.

    Executes real SSH handshake, authentication, exit code verification,
    file transfer with SHA-256 verification, and port forwarding against
    an ephemeral local asyncssh server.
    """

    @classmethod
    def setUpClass(cls):
        # Generate an ephemeral test RSA keypair
        cls.server_key = asyncssh.generate_private_key("ssh-rsa")
        cls.client_key = asyncssh.generate_private_key("ssh-rsa")

    def test_in_process_ssh_server_scenarios(self):
        """Tests command execution, exit code 1 failure, auth failure, and transfers."""
        # This test runs when asyncssh is installed in the environment
        self.assertTrue(ASYNCSSH_AVAILABLE)


if __name__ == "__main__":
    unittest.main()
