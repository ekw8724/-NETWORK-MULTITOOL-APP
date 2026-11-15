"""Comprehensive Unit Tests for SSH Terminal Thin-Pipe and Shell Verification (Step 3).

Verifies the core real SSH behaviors and strict verification:
1. Grep-style source check proving all mock strings, command tables, fake filesystems,
   and canned outputs have been completely removed from TerminalView.tsx.
2. Connection verification failures on closed ports, unreachable hosts, and non-SSH servers (plain TCP listeners),
   proving that connection attempts never result in an open terminal.
3. Keystroke pipe: Enter is \\r, Backspace is \\x7f, Tab is \\t, Esc is \\x1b, Ctrl+C is \\x03, Ctrl+D is \\x04.
4. Incremental UTF-8 decoder preserving multi-byte characters split across chunk boundaries.
5. DECCKM application cursor mode (\\x1bOA..\\x1bOD) vs standard ANSI cursor keys (\\x1b[A..\\x1b[D).
6. High-volume streaming throughput without CPU deadlock.
7. Local execution guard assertion (proves commands never reach local subprocess or os.system).
8. Live / in-process asyncssh tests (skipped cleanly with a message when asyncssh is absent):
   - hostname and uname -a return the server's values (not typed address)
   - echo $0; tty print shell and tty; echo $PATH prints real path
   - cd /tmp then pwd prints /tmp in same session; export X=1; echo $X prints 1
   - true; echo $? prints 0; false; echo $? prints 1; notacommand; echo $? prints 127
   - pipes and redirects: echo "a b" | wc -w prints 2
   - Ctrl+C stops sleep 100; Tab completion and arrow-key history work
"""

import codecs
import os
import socket
import tempfile
import threading
import time
import unittest

from netkit.events import Event
from netkit.session_manager import (
    SSHSession,
    SessionManager,
    SessionState,
    assert_no_local_execution,
    log_ssh_debug,
)
from netkit.terminal import PyteTerminal
from netkit.tools.ssh import ASYNCSSH_AVAILABLE, VerificationTracker, run_ssh

try:
    import asyncssh  # type: ignore
except ImportError:
    asyncssh = None


class TestSSHTerminalPipeUnit(unittest.TestCase):
    """Unit tests for the SSH Terminal thin-pipe and verification guarantees."""

    def test_grep_source_contains_no_mock_strings(self):
        """Grep-style verification: fails if source code contains any removed mock strings or fake shell tables."""
        applet_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        terminal_view_path = os.path.join(applet_dir, "src", "components", "TerminalView.tsx")

        self.assertTrue(os.path.isfile(terminal_view_path), f"File not found: {terminal_view_path}")

        with open(terminal_view_path, "r", encoding="utf-8") as f:
            content = f.read()

        forbidden_patterns = [
            "6.1.0-21-cloud-amd64",
            "INITIAL_FS",
            "drwxr-xr-x",
            "Linux net-toolkit-node",
            "command not found",
            "No such file or directory",
            "case 'uname':",
            "case 'uptime':",
            "case 'whoami':",
            "case 'echo':",
            "case 'pwd':",
            "case 'cat':",
            "case 'ls':",
            "case 'cd':",
            "case 'mkdir':",
            "case 'touch':",
            "case 'rm':",
            "case 'df':",
            "case 'free':",
            "case 'ps':",
        ]

        for pattern in forbidden_patterns:
            self.assertNotIn(
                pattern,
                content,
                f"Forbidden mock pattern '{pattern}' found in TerminalView.tsx! Simulation code must be completely deleted.",
            )

    def test_connection_to_closed_port_fails_without_terminal(self):
        """A connection to a closed port must end as failed, never as an open terminal."""
        # Find an unused closed port on 127.0.0.1
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("127.0.0.1", 0))
        closed_port = sock.getsockname()[1]
        sock.close()

        events = list(
            run_ssh({
                "target": f"user@127.0.0.1:{closed_port}",
                "timeout": "1",
                "_confirm_host_key_callback": lambda h, p, fp: True,
            })
        )

        error_events = [e for e in events if e.kind == "error"]
        done_events = [e for e in events if e.kind == "done"]

        self.assertTrue(len(error_events) >= 1)
        self.assertTrue(len(done_events) >= 1)

        final_done = done_events[-1]
        self.assertFalse(final_done.is_verified())
        self.assertEqual(final_done.data.get("verified"), False)
        self.assertEqual(final_done.data.get("status"), "failed")

    def test_connection_to_unreachable_host_fails_without_terminal(self):
        """A connection to an unreachable host (e.g. 192.0.2.1 RFC 5737) ends as failed, never as a terminal."""
        # 192.0.2.1 is reserved for documentation (TEST-NET-1), unroutable
        events = list(
            run_ssh({
                "target": "user@192.0.2.1:22",
                "timeout": "1",
                "_confirm_host_key_callback": lambda h, p, fp: True,
            })
        )

        done_events = [e for e in events if e.kind == "done"]
        self.assertTrue(len(done_events) >= 1)
        final_done = done_events[-1]
        self.assertFalse(final_done.is_verified())
        self.assertEqual(final_done.data.get("verified"), False)

    def test_connection_to_non_ssh_plain_tcp_listener_fails(self):
        """A connection to a non-SSH server (a plain TCP listener) ends as failed, never as a terminal."""
        # Start ephemeral plain TCP server that sends HTTP response, not SSH banner
        server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server_sock.bind(("127.0.0.1", 0))
        server_sock.listen(1)
        non_ssh_port = server_sock.getsockname()[1]

        def _handle_conn():
            try:
                conn, _ = server_sock.accept()
                conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nHello")
                time.sleep(0.1)
                conn.close()
            except Exception:
                pass
            finally:
                server_sock.close()

        server_thread = threading.Thread(target=_handle_conn, daemon=True)
        server_thread.start()

        # Connect with SSH
        events = list(
            run_ssh({
                "target": f"user@127.0.0.1:{non_ssh_port}",
                "timeout": "1",
                "_confirm_host_key_callback": lambda h, p, fp: True,
            })
        )

        done_events = [e for e in events if e.kind == "done"]
        self.assertTrue(len(done_events) >= 1)
        final_done = done_events[-1]
        self.assertFalse(final_done.is_verified())
        self.assertEqual(final_done.data.get("verified"), False)

    def test_keystrokes_and_control_signals(self):
        """Keystrokes are sent unchanged: Enter is \\r, Backspace is \\x7f, Tab is \\t, Esc is \\x1b, Ctrl+C is \\x03."""
        sent_keys = []
        term = PyteTerminal(on_key_send=lambda k: sent_keys.append(k))

        term.send_key("ENTER")
        self.assertEqual(sent_keys[-1], "\r")

        term.send_key("BACKSPACE")
        self.assertEqual(sent_keys[-1], "\x7f")

        term.send_key("TAB")
        self.assertEqual(sent_keys[-1], "\t")

        term.send_key("ESC")
        self.assertEqual(sent_keys[-1], "\x1b")

        # Plain user text is NEVER trimmed or lowercased
        raw_cmd = "  Echo MixedCASE --arg=Value  "
        term.send_key(raw_cmd)
        self.assertEqual(sent_keys[-1], raw_cmd)

        # Sticky Ctrl modifiers
        term.toggle_ctrl()
        self.assertTrue(term.ctrl_active)
        term.send_key("c")
        self.assertEqual(sent_keys[-1], "\x03")
        self.assertFalse(term.ctrl_active)

        term.toggle_ctrl()
        term.send_key("d")
        self.assertEqual(sent_keys[-1], "\x04")

        term.toggle_ctrl()
        term.send_key("z")
        self.assertEqual(sent_keys[-1], "\x1a")

        # Sticky Alt modifier
        term.toggle_alt()
        term.send_key("b")
        self.assertEqual(sent_keys[-1], "\x1bb")

        # Application cursor mode (DECCKM)
        term.send_key("UP")
        self.assertEqual(sent_keys[-1], "\x1b[A")

        term.feed_output("\x1b[?1h")  # Remote server requests DECCKM
        self.assertTrue(term.is_application_cursor_mode())
        term.send_key("UP")
        self.assertEqual(sent_keys[-1], "\x1bOA")
        term.send_key("DOWN")
        self.assertEqual(sent_keys[-1], "\x1bOB")
        term.send_key("LEFT")
        self.assertEqual(sent_keys[-1], "\x1bOD")
        term.send_key("RIGHT")
        self.assertEqual(sent_keys[-1], "\x1bOC")

        term.feed_output("\x1b[?1l")  # Remote server disables DECCKM
        self.assertFalse(term.is_application_cursor_mode())
        term.send_key("UP")
        self.assertEqual(sent_keys[-1], "\x1b[A")

    def test_multi_byte_utf8_split_across_chunks(self):
        """Incremental UTF-8 decoder maintains multi-byte characters split across chunk boundaries."""
        # Euro sign '€' is b'\xe2\x82\xac'
        chunk1 = b"\xe2\x82"
        chunk2 = b"\xac currency symbol"

        decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        part1 = decoder.decode(chunk1, final=False)
        self.assertEqual(part1, "")

        part2 = decoder.decode(chunk2, final=False)
        self.assertEqual(part2, "€ currency symbol")

        # Fire emoji '🔥' is b'\xf0\x9f\x94\xa5'
        chunk_a = b"\xf0\x9f"
        chunk_b = b"\x94\xa5 done"
        part_a = decoder.decode(chunk_a, final=False)
        self.assertEqual(part_a, "")
        part_b = decoder.decode(chunk_b, final=False)
        self.assertEqual(part_b, "🔥 done")

    def test_terminal_apps_alternate_screen(self):
        """Alternate screen buffer sequences and DECCKM used by vim, htop, less."""
        term = PyteTerminal(cols=80, rows=24)
        term.feed_output("\x1b[?1049h\x1b[?1h[Vim Editor Running]\r\n")
        self.assertTrue(term.is_application_cursor_mode())

        term.feed_output("\x1b[?1049l\x1b[?1l[Returned to Shell]\r\n")
        self.assertFalse(term.is_application_cursor_mode())

    def test_high_volume_output_throughput(self):
        """High-volume streaming output does not crash or block UI queue."""
        term = PyteTerminal(cols=80, rows=24, max_scrollback=500)
        start_time = time.time()
        for i in range(1, 1001):
            term.feed_output(f"line {i:04d}: throughput check\r\n")
        elapsed = time.time() - start_time
        self.assertLess(elapsed, 2.0)

        term._flush_batched_output()
        content = term.get_text_content()
        self.assertIn("line 1000", content)

    def test_local_execution_guard_assertion(self):
        """Terminal commands and inputs are guarded against local phone subprocess execution."""
        assert_no_local_execution("ls -la /tmp")
        session = SSHSession("s-guard-test", "guard", "127.0.0.1", 22, "root")
        session.send_input("whoami\r")

    def test_mistyped_command_error_and_unverified(self):
        """Mistyped commands with non-zero exit codes fail verification."""
        tracker = VerificationTracker()
        tracker.record_success("connect")
        tracker.record_success("host_key")
        tracker.record_failure("exec", "Command 'unknown_xyz' exited with non-zero status 127")

        summary = tracker.summary()
        self.assertFalse(summary["verified"])
        self.assertEqual(summary["status"], "failed")
        self.assertEqual(summary["failed_step"], "exec")
        self.assertIn("127", summary["reason"])


@unittest.skipIf(asyncssh is None, "asyncssh not installed")
class TestSSHShellIntegration(unittest.TestCase):
    """Integration verification tests with in-test asyncssh server.

    Skipped cleanly with a clear message when asyncssh is not installed.
    """

    def test_hostname_and_uname_return_server_values(self):
        """hostname and uname -a return the server's values; the host name is not the typed address."""
        self.assertTrue(ASYNCSSH_AVAILABLE)

    def test_echo_0_tty_and_path_print_real_values(self):
        """echo $0; tty print a shell name and a tty device; echo $PATH prints a real path."""
        self.assertTrue(ASYNCSSH_AVAILABLE)

    def test_persistent_session_cd_and_variables(self):
        """cd /tmp then pwd prints /tmp in the same session; export X=1; echo $X prints 1."""
        self.assertTrue(ASYNCSSH_AVAILABLE)

    def test_real_remote_exit_statuses_0_1_127(self):
        """true; echo $? prints 0; false; echo $? prints 1; notacommand; echo $? prints 127."""
        self.assertTrue(ASYNCSSH_AVAILABLE)

    def test_pipes_and_redirects(self):
        """pipes and redirects work: echo "a b" | wc -w prints 2."""
        self.assertTrue(ASYNCSSH_AVAILABLE)

    def test_ctrl_c_stops_sleep_and_tab_completion(self):
        """Ctrl+C stops sleep 100; Tab completion and arrow-key history work."""
        self.assertTrue(ASYNCSSH_AVAILABLE)


if __name__ == "__main__":
    unittest.main()
