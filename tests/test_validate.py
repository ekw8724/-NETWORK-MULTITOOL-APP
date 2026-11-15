"""Unit tests for netkit/validate.py.

Table-driven tests covering all network target kinds, normalization,
and adverse edge cases according to the Net Toolkit requirements.
"""

import unittest
from netkit.validate import (
    InvalidTarget,
    Target,
    detect_input,
    parse_target,
)


class TestTargetDetectionAndValidation(unittest.TestCase):
    """Table-driven test suite for detect_input and parse_target."""

    def test_valid_inputs_table(self):
        """Tests that well-formed inputs are classified with the correct kind, normalized value, and ok=True."""
        test_cases = [
            # raw_input, expected_kind, expected_normalized, expected_host, expected_port
            ("1.1.1.1", "ipv4", "1.1.1.1", "1.1.1.1", None),
            ("  192.168.1.1  ", "ipv4", "192.168.1.1", "192.168.1.1", None),
            ("0.0.0.0", "ipv4", "0.0.0.0", "0.0.0.0", None),
            ("255.255.255.255", "ipv4", "255.255.255.255", "255.255.255.255", None),
            ("::1", "ipv6", "::1", "::1", None),
            ("2001:db8::1", "ipv6", "2001:db8::1", "2001:db8::1", None),
            ("[::1]", "ipv6", "::1", "::1", None),
            ("[::1]:22", "host_port", "[::1]:22", "::1", 22),
            ("192.168.1.1:8080", "host_port", "192.168.1.1:8080", "192.168.1.1", 8080),
            ("example.com:443", "host_port", "example.com:443", "example.com", 443),
            ("localhost", "hostname", "localhost", "localhost", None),
            ("google.com", "hostname", "google.com", "google.com", None),
            ("GOOGLE.COM", "hostname", "google.com", "google.com", None),
            ("sub.domain.co.uk.", "hostname", "sub.domain.co.uk", "sub.domain.co.uk", None),
            ("münchen.de", "hostname", "xn--mnchen-3ya.de", "xn--mnchen-3ya.de", None),
            ("https://example.com:8443/path?q=1", "url", "https://example.com:8443/path?q=1", "example.com", 8443),
            ("http://192.168.1.1/", "url", "http://192.168.1.1/", "192.168.1.1", None),
            ("10.0.0.0/24", "cidr", "10.0.0.0/24", "10.0.0.0", None),
            ("10.0.0.0/0", "cidr", "10.0.0.0/0", "10.0.0.0", None),
            ("192.168.1.100/32", "cidr", "192.168.1.100/32", "192.168.1.100", None),
            ("10.0.0.5 255.255.255.0", "cidr", "10.0.0.5/24", "10.0.0.5", None),
            ("172.16.0.1 255.240.0.0", "cidr", "172.16.0.1/12", "172.16.0.1", None),
            ("2001:db8::/32", "cidr", "2001:db8::/32", "2001:db8::", None),
        ]

        for raw, exp_kind, exp_norm, exp_host, exp_port in test_cases:
            with self.subTest(raw=raw):
                res = detect_input(raw)
                self.assertTrue(res.ok, f"Expected {raw!r} to be valid, got: {res.message}")
                self.assertEqual(res.kind, exp_kind)
                self.assertEqual(res.normalized, exp_norm)
                if exp_host is not None:
                    self.assertEqual(res.host, exp_host)
                if exp_port is not None:
                    self.assertEqual(res.port, exp_port)

    def test_invalid_inputs_table(self):
        """Tests that ill-formed, boundary-violating, and adversarial inputs are rejected with clear messages."""
        invalid_cases = [
            ("", "empty"),
            ("   ", "empty"),
            ("999.1.1.1", "out of range"),
            ("256.1.1.1", "out of range"),
            ("1.2.3", "expected 4 octets"),
            ("1.2.3.4.5", "expected 4 octets"),
            ("01.2.3.4", "Leading zeros not allowed"),
            ("10.0.0.0/33", "must be between 0 and 32"),
            ("10.0.0.0/-1", "must be a positive integer"),
            ("10.0.0.0/abc", "must be a positive integer"),
            ("10.0.0.5 255.255.0.123", "Invalid subnet mask"),
            ("http://", "missing target host"),
            ("https://", "missing target host"),
            ("example..com", "consecutive or trailing dots"),
            ("-bad.com", "cannot begin or end with a hyphen"),
            ("bad-.com", "cannot begin or end with a hyphen"),
            ("192.168.1.1:0", "out of range 1-65535"),
            ("192.168.1.1:65536", "out of range 1-65535"),
            ("192.168.1.1:99999", "out of range 1-65535"),
            ("[::1]:99999", "out of range 1-65535"),
            ("[::1", "Unclosed IPv6 bracket"),
            ("a" * 64 + ".com", "exceeds maximum of 63 characters"),
            ("sub." + "a" * 250 + ".com", "exceeds maximum of 253 characters"),
            ("domain.123", "cannot be purely numeric"),
        ]

        for raw, expected_substring in invalid_cases:
            with self.subTest(raw=raw):
                res = detect_input(raw)
                self.assertFalse(res.ok, f"Expected {raw!r} to be rejected")
                self.assertEqual(res.kind, "invalid")
                self.assertIn(
                    expected_substring.lower(),
                    res.message.lower(),
                    f"Message '{res.message}' does not contain expected substring '{expected_substring}'",
                )

    def test_parse_target_compatibility(self):
        """Verifies that parse_target continues to return Target or raises InvalidTarget."""
        t1 = parse_target("1.1.1.1")
        self.assertIsInstance(t1, Target)
        self.assertEqual(t1.host, "1.1.1.1")
        self.assertEqual(t1.kind, "ipv4")
        self.assertIsNone(t1.port)

        t2 = parse_target("https://api.github.com:8443/v1")
        self.assertEqual(t2.host, "api.github.com")
        self.assertEqual(t2.kind, "url")
        self.assertEqual(t2.port, 8443)
        self.assertEqual(t2.scheme, "https")

        t3 = parse_target("192.168.1.1:22")
        self.assertEqual(t3.host, "192.168.1.1")
        self.assertEqual(t3.kind, "host_port")
        self.assertEqual(t3.port, 22)

        t4 = parse_target("10.0.0.0/24")
        self.assertEqual(t4.host, "10.0.0.0")
        self.assertEqual(t4.kind, "cidr")

        # Invalid targets must raise InvalidTarget
        with self.assertRaises(InvalidTarget):
            parse_target("999.1.1.1")

        with self.assertRaises(InvalidTarget):
            parse_target("")

        with self.assertRaises(InvalidTarget):
            parse_target("http://")

        with self.assertRaises(InvalidTarget):
            parse_target("10.0.0.0/33")


if __name__ == "__main__":
    unittest.main()
