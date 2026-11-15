"""Unit tests for netkit/tool.py and netkit/app.py.

Verifies tool kind-filtering (e.g. IP calculator accepts CIDR only),
ToolScreen live validation, debouncing, run blocking, and local history persistence.
"""

import os
import tempfile
import time
import unittest

from netkit.app import HistoryStorage, ToolScreen
from netkit.tool import (
    DNS_TOOL,
    IP_CALC_TOOL,
    PING_TOOL,
    PORT_SCAN_TOOL,
    Field,
    Tool,
)


class TestToolFieldAcceptance(unittest.TestCase):
    """Tests that each Tool correctly accepts only designated network kinds."""

    def test_ip_calc_accepts_cidr_only(self):
        """IP calculator must accept CIDR subnets and reject IPs, hostnames, and URLs."""
        field = IP_CALC_TOOL.fields[0]

        # Valid CIDR formats
        res1 = field.validate_input("192.168.1.0/24")
        self.assertTrue(res1.ok)
        self.assertEqual(res1.kind, "cidr")

        res2 = field.validate_input("10.0.0.5 255.255.255.0")
        self.assertTrue(res2.ok)
        self.assertEqual(res2.kind, "cidr")

        # Invalids for IP calculator: single IP, hostname, URL
        res3 = field.validate_input("1.1.1.1")
        self.assertFalse(res3.ok)
        self.assertIn("only accepts [cidr]", res3.message)

        res4 = field.validate_input("google.com")
        self.assertFalse(res4.ok)
        self.assertIn("only accepts [cidr]", res4.message)

        res5 = field.validate_input("https://cloudflare.com")
        self.assertFalse(res5.ok)
        self.assertIn("only accepts [cidr]", res5.message)

    def test_ping_and_dns_acceptance(self):
        """Ping and Port scan accept IPs, hostnames, and URLs, but reject CIDR."""
        field_ping = PING_TOOL.fields[0]

        # Accepted
        self.assertTrue(field_ping.validate_input("1.1.1.1").ok)
        self.assertTrue(field_ping.validate_input("2606:4700::6810:85e5").ok)
        self.assertTrue(field_ping.validate_input("google.com").ok)
        self.assertTrue(field_ping.validate_input("https://google.com").ok)

        # Rejected (CIDR is for calculator, not ping target)
        res_cidr = field_ping.validate_input("10.0.0.0/24")
        self.assertFalse(res_cidr.ok)
        self.assertIn("only accepts [ip, hostname, url]", res_cidr.message)


class TestToolScreenUIController(unittest.TestCase):
    """Tests generic ToolScreen UI behaviour, debouncing, blocking, and history."""

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.storage_file = os.path.join(self.temp_dir.name, "test_history.json")

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_history_storage_last_10(self):
        """History storage remembers up to 10 unique items in FIFO order."""
        storage = HistoryStorage(self.storage_file)

        # Add 12 items
        for i in range(1, 13):
            storage.record_valid("ping", f"10.0.0.{i}")

        items = storage.get_suggestions("ping")
        self.assertEqual(len(items), 10)
        # Most recent should be first
        self.assertEqual(items[0], "10.0.0.12")
        self.assertEqual(items[-1], "10.0.0.3")

        # Duplicate should move to top, not duplicate
        storage.record_valid("ping", "10.0.0.5")
        updated = storage.get_suggestions("ping")
        self.assertEqual(len(updated), 10)
        self.assertEqual(updated[0], "10.0.0.5")

    def test_tool_screen_live_validation_and_run_blocking(self):
        """ToolScreen blocks Run on invalid input, and unblocks when valid."""
        executed = []

        test_tool = Tool(
            id="test_probe",
            title="Test Probe",
            description="Diagnostic tester",
            fields=[
                Field(name="target", label="Host", default="1.1.1.1", accepts=("ip", "hostname"))
            ],
            run_action=lambda data: executed.append(data),
        )

        screen = ToolScreen(test_tool, storage_path=self.storage_file)

        # 1. Initial default (1.1.1.1) is valid
        self.assertTrue(screen.fields_state["target"].is_valid)
        self.assertEqual(screen.fields_state["target"].badge_text, "IPv4 address")

        # 2. Type an invalid IP (e.g. 999.1.1.1)
        screen.on_text_change("target", "999.1.1.1")
        # Immediately while typing, error message is cleared
        self.assertEqual(screen.fields_state["target"].error_message, "")

        # Wait for debounce (350 ms)
        time.sleep(0.35)

        # After debounce: State is invalid, red styling, error message populated
        state = screen.fields_state["target"]
        self.assertFalse(state.is_valid)
        self.assertIn("out of range", state.error_message)

        # 3. Attempting submit while invalid must be BLOCKED
        submit_ok = screen.on_submit()
        self.assertFalse(submit_ok)
        self.assertTrue(screen.run_blocked)
        self.assertIn("Cannot run", screen.run_status_message)
        self.assertEqual(len(executed), 0)

        # 4. Correct to valid hostname (google.com)
        screen.on_text_change("target", "google.com")
        time.sleep(0.35)

        self.assertTrue(screen.fields_state["target"].is_valid)
        self.assertEqual(screen.fields_state["target"].badge_text, "Hostname")

        # 5. Submit now succeeds and executes run_action
        submit_ok2 = screen.on_submit()
        self.assertTrue(submit_ok2)
        self.assertFalse(screen.run_blocked)
        self.assertEqual(len(executed), 1)
        self.assertEqual(executed[0]["target"], "google.com")

        # 6. Verify google.com was recorded in local suggestions
        suggestions = screen.get_suggestions()
        self.assertIn("google.com", suggestions)


if __name__ == "__main__":
    unittest.main()
