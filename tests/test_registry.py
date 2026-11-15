"""Unit tests for netkit/registry.py.

Verifies the unified Event Stream architecture (line, stat, done, error),
ToolRegistry registration, and zero-UI tool addition.
"""

import unittest
from typing import Any, Dict, Iterator

from netkit.registry import Event, ToolRegistry
from netkit.tool import Field, Tool


class TestEventStreamAndRegistry(unittest.TestCase):
    """Tests the unified event stream and extensible tool registry."""

    def test_event_types_validation(self):
        """Events only accept 'line', 'stat', 'done', or 'error'."""
        e1 = Event("line", "84 bytes from 1.1.1.1: icmp_seq=1 time=12.2 ms")
        self.assertEqual(e1.type, "line")

        e2 = Event("stat", {"sent": 1, "avg_ms": 12.2})
        self.assertEqual(e2.type, "stat")

        e3 = Event("done", {"status": "ok"})
        self.assertEqual(e3.type, "done")

        e4 = Event("error", "Host unreachable")
        self.assertEqual(e4.type, "error")

        with self.assertRaises(ValueError):
            Event("invalid_type", "data")

    def test_tool_registry_registration_and_lookup(self):
        """Tools can be registered and retrieved by ID."""
        tool = Tool(
            id="whois_test",
            title="WHOIS Query",
            description="Domain registry lookup",
            fields=[Field(name="domain", label="Domain Name", default="example.com", accepts=("hostname",))],
        )

        ToolRegistry.register(tool)
        retrieved = ToolRegistry.get("whois_test")
        self.assertIsNotNone(retrieved)
        self.assertEqual(retrieved.title, "WHOIS Query")

    def test_event_stream_execution(self):
        """Running a tool yields the expected sequence of events (line, stat, done)."""
        events = list(ToolRegistry.run_stream("echo_probe", {"target": "1.1.1.1"}))
        self.assertTrue(len(events) >= 4)

        event_types = [e.type for e in events]
        self.assertIn("line", event_types)
        self.assertIn("stat", event_types)
        self.assertIn("done", event_types)

        # Check line content
        first_line = next(e for e in events if e.type == "line")
        self.assertIn("1.1.1.1", first_line.data)

        # Check stat dictionary
        first_stat = next(e for e in events if e.type == "stat")
        self.assertIn("latency_ms", first_stat.data)

        # Check final done event
        final_event = events[-1]
        self.assertEqual(final_event.type, "done")
        self.assertIn("summary", final_event.data)

    def test_zero_ui_new_tool_addition(self):
        """A new tool can be created and executed without any UI code."""
        # 1. Define the tool with its inputs
        custom_tool = Tool(
            id="custom_ntp",
            title="NTP Time Sync Probe",
            description="Measures clock drift and network delay",
            fields=[
                Field(name="server", label="NTP Server", default="pool.ntp.org", accepts=("hostname", "ip"))
            ],
        )

        # 2. Define the execution runner yielding events
        def ntp_runner(params: Dict[str, Any]) -> Iterator[Event]:
            srv = params.get("server")
            yield Event("line", f"Querying NTP server: {srv}")
            yield Event("stat", {"stratum": 2, "offset_ms": 0.42, "delay_ms": 14.1})
            yield Event("done", {"status": "synchronized", "offset": 0.42})

        # 3. Register
        ToolRegistry.register(custom_tool, ntp_runner)

        # 4. Execute via the unified stream
        events = list(ToolRegistry.run_stream("custom_ntp", {"server": "time.google.com"}))
        self.assertEqual(len(events), 3)
        self.assertEqual(events[0].type, "line")
        self.assertIn("time.google.com", events[0].data)
        self.assertEqual(events[1].type, "stat")
        self.assertEqual(events[1].data["offset_ms"], 0.42)
        self.assertEqual(events[2].type, "done")

    def test_run_stream_pre_execution_validation_blocks_bad_inputs(self):
        """run_stream rejects invalid inputs before invoking the runner."""
        events = list(ToolRegistry.run_stream("echo_probe", {"target": "999.1.1.1"}))
        self.assertTrue(len(events) >= 1)
        self.assertEqual(events[0].type, "error")
        self.assertIn("out of range", events[0].data)


if __name__ == "__main__":
    unittest.main()
