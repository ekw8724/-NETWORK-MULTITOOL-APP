"""Tests for DNS resolver integration with graceful skipping."""

import unittest

try:
    import dns.resolver  # type: ignore
except ImportError:
    dns = None


@unittest.skipIf(dns is None, "dnspython not installed")
class TestDnsResolver(unittest.TestCase):
    """Verifies DNS query resolution when dnspython is installed."""

    def test_query_a_record(self):
        resolver = dns.resolver.Resolver()
        answers = resolver.resolve("one.one.one.one", "A")
        ips = [rdata.address for rdata in answers]
        self.assertIn("1.1.1.1", ips)


if __name__ == "__main__":
    unittest.main()
