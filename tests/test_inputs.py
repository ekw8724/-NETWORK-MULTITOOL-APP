"""Table-driven unit tests for strict input validation across Net Toolkit."""

import os
import socket
import tempfile
import unittest

from netkit.inputs import (
    ValidationError,
    check_concurrency,
    check_forward_spec,
    check_int,
    check_interval,
    check_key_file,
    check_packets,
    check_params,
    check_port,
    check_scp_paths,
    check_timeout,
)
from netkit.tool import Field, Tool
from netkit.tools.ping import TOOL as PING_TOOL
from netkit.tools.portscan import TOOL as PORT_SCAN_TOOL
from netkit.tools.ssh import parse_ssh_target


class TestStrictNumericValidation(unittest.TestCase):
    """Verifies that numeric options strictly reject invalid values without clamping or defaults."""

    def test_table_check_port_boundaries_and_invalids(self):
        cases = [
            # (input_val, should_pass, expected_out_or_err_snippet)
            (1, True, 1),
            ("1", True, 1),
            (22, True, 22),
            ("8080", True, 8080),
            (65535, True, 65535),
            ("65535", True, 65535),
            # Invalids
            (0, False, "must be a whole number from 1 to 65535"),
            ("0", False, "must be a whole number from 1 to 65535"),
            (65536, False, "must be a whole number from 1 to 65535"),
            ("65536", False, "must be a whole number from 1 to 65535"),
            (-1, False, "must be a whole number from 1 to 65535"),
            ("-5", False, "must be a whole number from 1 to 65535"),
            ("abc", False, "must be a whole number from 1 to 65535"),
            ("", False, "must be a whole number from 1 to 65535"),
            ("   ", False, "must be a whole number from 1 to 65535"),
            (None, False, "must be a whole number from 1 to 65535"),
            (True, False, "must be a whole number from 1 to 65535"),
            (False, False, "must be a whole number from 1 to 65535"),
            ("22.5", False, "must be a whole number from 1 to 65535"),
        ]

        for val, should_pass, expected in cases:
            with self.subTest(val=val):
                if should_pass:
                    self.assertEqual(check_port(val), expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        check_port(val)
                    self.assertIn(expected, str(ctx.exception))

    def test_table_check_packets(self):
        cases = [
            (1, True, 1),
            (4, True, 4),
            (1000, True, 1000),
            (0, False, "Packets must be a whole number from 1 to 1000"),
            (1001, False, "Packets must be a whole number from 1 to 1000"),
            (-1, False, "Packets must be a whole number from 1 to 1000"),
            ("abc", False, "Packets must be a whole number from 1 to 1000"),
            ("", False, "Packets must be a whole number from 1 to 1000"),
        ]
        for val, should_pass, expected in cases:
            with self.subTest(val=val):
                if should_pass:
                    self.assertEqual(check_packets(val), expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        check_packets(val)
                    self.assertIn(expected, str(ctx.exception))

    def test_table_check_timeout_and_interval(self):
        cases = [
            (1, True, 1),
            (60, True, 60),
            (0, False, "Timeout must be a whole number from 1 to 60"),
            (61, False, "Timeout must be a whole number from 1 to 60"),
            ("99999", False, "Timeout must be a whole number from 1 to 60"),
        ]
        for val, should_pass, expected in cases:
            with self.subTest(val=val):
                if should_pass:
                    self.assertEqual(check_timeout(val), expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        check_timeout(val)
                    self.assertIn(expected, str(ctx.exception))

    def test_table_check_concurrency(self):
        cases = [
            (1, True, 1),
            (500, True, 500),
            (0, False, "Concurrency must be a whole number from 1 to 500"),
            (501, False, "Concurrency must be a whole number from 1 to 500"),
            ("-10", False, "Concurrency must be a whole number from 1 to 500"),
        ]
        for val, should_pass, expected in cases:
            with self.subTest(val=val):
                if should_pass:
                    self.assertEqual(check_concurrency(val), expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        check_concurrency(val)
                    self.assertIn(expected, str(ctx.exception))

    def test_audited_tools_reject_invalid_numeric_options(self):
        """Audited tools (Ping, Port Scan) must reject instead of clamping or defaulting."""
        # Ping rejects invalid count
        with self.assertRaises(ValidationError) as ctx:
            check_params(PING_TOOL, {"target": "1.1.1.1", "count": "99999"})
        self.assertIn("Packets must be a whole number from 1 to 1000", str(ctx.exception))

        with self.assertRaises(ValidationError) as ctx:
            check_params(PING_TOOL, {"target": "1.1.1.1", "count": "-5"})
        self.assertIn("Packets must be a whole number from 1 to 1000", str(ctx.exception))

        with self.assertRaises(ValidationError) as ctx:
            check_params(PING_TOOL, {"target": "1.1.1.1", "count": "abc"})
        self.assertIn("Packets must be a whole number from 1 to 1000", str(ctx.exception))

        # Port scan rejects concurrency 0 or negative
        with self.assertRaises(ValidationError) as ctx:
            check_params(PORT_SCAN_TOOL, {"target": "127.0.0.1", "concurrency": "0"})
        self.assertIn("Concurrency must be a whole number from 1 to 500", str(ctx.exception))

        with self.assertRaises(ValidationError) as ctx:
            check_params(PORT_SCAN_TOOL, {"target": "127.0.0.1", "timeout": "-1"})
        self.assertIn("Timeout must be a whole number from 1 to 60", str(ctx.exception))


class TestSSHTargetValidation(unittest.TestCase):
    """Table-driven tests for SSH user@host[:port] parsing and validation."""

    def test_table_ssh_targets(self):
        cases = [
            # Valid
            ("root@192.168.1.1", True, ("root", "192.168.1.1", 22)),
            ("admin@10.0.0.5:2222", True, ("admin", "10.0.0.5", 2222)),
            ("dev-user.1_test@example.com", True, ("dev-user.1_test", "example.com", 22)),
            ("user@[::1]:8022", True, ("user", "::1", 8022)),
            ("user@[2001:db8::1]", True, ("user", "2001:db8::1", 22)),
            # Invalids
            ("", False, "cannot be empty"),
            ("   ", False, "cannot be empty"),
            ("192.168.1.1", False, "must be in 'user@host'"),
            ("@192.168.1.1", False, "Username before '@' cannot be empty"),
            ("user@", False, "Invalid host in SSH target"),
            ("user name@192.168.1.1", False, "Invalid username"),
            ("user$bad@192.168.1.1", False, "Invalid username"),
            ("user@192.168.1.1:0", False, "out of range 1-65535"),
            ("user@192.168.1.1:65536", False, "out of range 1-65535"),
            ("user@192.168.1.1:abc", False, "must be a numeric integer"),
        ]

        for raw, should_pass, expected in cases:
            with self.subTest(raw=raw):
                if should_pass:
                    u, h, p = parse_ssh_target(raw)
                    self.assertEqual((u, h, p), expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        parse_ssh_target(raw)
                    self.assertIn(expected, str(ctx.exception))


class TestPortForwardSpecValidation(unittest.TestCase):
    """Table-driven tests for port forwarding specifications."""

    def test_table_forward_specs(self):
        cases = [
            ("L:8080:remote.host:80", True, ("L", 8080, "remote.host", 80)),
            ("R:9000:localhost:22", True, ("R", 9000, "localhost", 22)),
            ("D:1080", True, ("D", 1080, None, None)),
            # Invalids
            ("", False, "cannot be empty"),
            ("X:8080:host:80", False, "Must start with L:"),
            ("L:8080:host", False, "Expected 'L:8080:host:80'"),
            ("L:0:host:80", False, "must be a whole number from 1 to 65535"),
            ("L:65536:host:80", False, "must be a whole number from 1 to 65535"),
            ("L:8080:host:0", False, "must be a whole number from 1 to 65535"),
            ("D:1080:extra", False, "Expected format 'D:local_port'"),
            ("D:0", False, "must be a whole number from 1 to 65535"),
        ]

        for spec, should_pass, expected in cases:
            with self.subTest(spec=spec):
                if should_pass:
                    res = check_forward_spec(spec, check_local_bind=False)
                    self.assertEqual(res, expected)
                else:
                    with self.assertRaises(ValidationError) as ctx:
                        check_forward_spec(spec, check_local_bind=False)
                    self.assertIn(expected, str(ctx.exception))

    def test_local_port_already_in_use_rejected(self):
        """Reject local port forwarding if local listen port is already occupied."""
        # Bind a temporary local port
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.bind(("127.0.0.1", 0))
        s.listen(1)
        bound_port = s.getsockname()[1]

        try:
            # L forward to bound_port must raise ValidationError
            with self.assertRaises(ValidationError) as ctx:
                check_forward_spec(f"L:{bound_port}:example.com:80", check_local_bind=True)
            self.assertIn("already in use by another process", str(ctx.exception))

            # D forward to bound_port must also raise ValidationError
            with self.assertRaises(ValidationError) as ctx2:
                check_forward_spec(f"D:{bound_port}", check_local_bind=True)
            self.assertIn("already in use by another process", str(ctx2.exception))
        finally:
            s.close()


class TestKeyAndPathValidation(unittest.TestCase):
    """Verifies private/public key and SCP path validation."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def test_missing_key_file_rejected(self):
        missing = os.path.join(self.tmp.name, "nonexistent.key")
        with self.assertRaises(ValidationError) as ctx:
            check_key_file(missing)
        self.assertIn("Key file does not exist", str(ctx.exception))

    def test_directory_as_key_rejected(self):
        dir_path = os.path.join(self.tmp.name, "some_dir")
        os.makedirs(dir_path)
        with self.assertRaises(ValidationError) as ctx:
            check_key_file(dir_path)
        self.assertIn("Key path is a directory", str(ctx.exception))

    def test_unencrypted_key_without_passphrase(self):
        key_path = os.path.join(self.tmp.name, "id_test")
        with open(key_path, "w") as f:
            f.write("-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQ...\n-----END RSA PRIVATE KEY-----\n")
        path = check_key_file(key_path)
        self.assertEqual(path, key_path)

    def test_encrypted_key_detects_passphrase_needed(self):
        key_path = os.path.join(self.tmp.name, "id_enc")
        with open(key_path, "w") as f:
            f.write("-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: DES-EDE3-CBC,1234\n...\n-----END RSA PRIVATE KEY-----\n")
        with self.assertRaises(ValidationError) as ctx:
            check_key_file(key_path, passphrase=None)
        self.assertIn("Passphrase needed", str(ctx.exception))

    def test_scp_path_checks(self):
        # Empty paths
        with self.assertRaises(ValidationError):
            check_scp_paths("upload", "", "/remote/file")
        with self.assertRaises(ValidationError):
            check_scp_paths("upload", "/local/file", "")

        # Upload missing local file
        missing_local = os.path.join(self.tmp.name, "missing.txt")
        with self.assertRaises(ValidationError) as ctx:
            check_scp_paths("upload", missing_local, "/remote/dest")
        self.assertIn("Local file does not exist", str(ctx.exception))

        # Upload directory when file expected
        dir_local = os.path.join(self.tmp.name, "my_folder")
        os.makedirs(dir_local)
        with self.assertRaises(ValidationError) as ctx:
            check_scp_paths("upload", dir_local, "/remote/dest")
        self.assertIn("is a directory, expected a file", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
