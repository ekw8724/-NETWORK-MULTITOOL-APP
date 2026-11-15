"""Unit tests for netscan_cli (Network Discovery and Port Scanner)."""
import unittest
import json
import csv
import io
import socket
import struct
from netscan_cli import (
    RateLimiter,
    PacketParser,
    PortRangeParser,
    ScannerEngine,
    BannerGrabber,
    LanDiscovery,
    CliHandler,
    ScanResult,
    PortResult,
    ServiceBanner,
    HostDiscoveryResult
)


class TestRateLimiter(unittest.TestCase):
    def test_token_bucket_initialization(self):
        limiter = RateLimiter(rate_per_sec=100.0)
        self.assertEqual(limiter.capacity, 100.0)
        # Should allow immediate tokens without exception
        limiter.acquire(1)


class TestPortRangeParser(unittest.TestCase):
    def test_presets(self):
        web_ports = PortRangeParser.parse("web")
        self.assertIn(80, web_ports)
        self.assertIn(443, web_ports)
        self.assertIn(8080, web_ports)

        db_ports = PortRangeParser.parse("db")
        self.assertIn(3306, db_ports)
        self.assertIn(5432, db_ports)
        self.assertIn(6379, db_ports)

    def test_range_and_csv(self):
        ports = PortRangeParser.parse("20-25,80,443")
        expected = [20, 21, 22, 23, 24, 25, 80, 443]
        self.assertEqual(ports, expected)

    def test_invalid_ports_filtered(self):
        ports = PortRangeParser.parse("-5,80,999999,abc,443")
        self.assertEqual(ports, [80, 443])


class TestPacketParser(unittest.TestCase):
    def test_rfc1071_checksum(self):
        data = b"\x45\x00\x00\x3c\x1c\x46\x40\x00\x40\x06"
        chk = PacketParser.calculate_checksum(data)
        self.assertIsInstance(chk, int)
        self.assertTrue(0 <= chk <= 0xFFFF)

    def test_build_tcp_syn_packet(self):
        pkt = PacketParser.build_tcp_syn_packet(
            src_ip="192.168.1.50",
            dst_ip="192.168.1.1",
            src_port=54321,
            dst_port=80,
            seq=1000
        )
        self.assertEqual(len(pkt), 40)  # 20 bytes IP + 20 bytes TCP
        ip_header = pkt[:20]
        tcp_header = pkt[20:]
        proto = ip_header[9]
        self.assertEqual(proto, socket.IPPROTO_TCP)

        dst_port_unpacked = struct.unpack("!H", tcp_header[2:4])[0]
        self.assertEqual(dst_port_unpacked, 80)
        flags = tcp_header[13]
        self.assertEqual(flags & 0x02, 0x02)  # SYN flag


class TestBannerGrabber(unittest.TestCase):
    def test_http_parsing(self):
        raw = b"HTTP/1.1 200 OK\r\nServer: nginx/1.22.1\r\nContent-Type: text/html\r\n\r\n"
        banner = BannerGrabber.parse_service_banner(80, raw)
        self.assertEqual(banner.name, "http")
        self.assertEqual(banner.version, "nginx/1.22.1")
        self.assertEqual(banner.details.get("http_status"), "200")

    def test_ssh_parsing(self):
        raw = b"SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.4\r\n"
        banner = BannerGrabber.parse_service_banner(22, raw)
        self.assertEqual(banner.name, "ssh")
        self.assertEqual(banner.version, "OpenSSH_8.9p1")

    def test_ftp_parsing(self):
        raw = b"220 ProFTPD Server ready.\r\n"
        banner = BannerGrabber.parse_service_banner(21, raw)
        self.assertEqual(banner.name, "ftp")
        self.assertIn("ProFTPD", banner.banner)

    def test_smtp_parsing(self):
        raw = b"220 mail.example.com ESMTP Postfix\r\n"
        banner = BannerGrabber.parse_service_banner(25, raw)
        self.assertEqual(banner.name, "smtp")
        self.assertIn("Postfix", banner.banner)


class TestCliOutputFormatting(unittest.TestCase):
    def setUp(self):
        self.result = ScanResult(
            ip="127.0.0.1",
            hostname="localhost",
            mac_address="00:11:22:33:44:55",
            vendor="Virtual Adapter",
            is_alive=True,
            ports=[
                PortResult(
                    port=22,
                    protocol="tcp",
                    status="open",
                    latency_ms=1.2,
                    service=ServiceBanner(name="ssh", banner="SSH-2.0-Test", version="Test-v1")
                ),
                PortResult(
                    port=80,
                    protocol="tcp",
                    status="closed",
                    latency_ms=0.5
                )
            ]
        )

    def test_json_formatting(self):
        json_str = CliHandler.format_json(self.result)
        parsed = json.loads(json_str)
        self.assertEqual(parsed["ip"], "127.0.0.1")
        self.assertEqual(len(parsed["ports"]), 2)
        self.assertEqual(parsed["open_port_count"], 1)

    def test_csv_formatting(self):
        csv_str = CliHandler.format_csv(self.result)
        reader = csv.reader(io.StringIO(csv_str))
        rows = list(reader)
        self.assertTrue(len(rows) >= 3)  # header + 2 ports
        header = rows[0]
        self.assertIn("Port", header)
        self.assertIn("State", header)
        self.assertIn("Service", header)


class TestLanDiscoveryCIDR(unittest.TestCase):
    def test_network_expansion(self):
        ips = LanDiscovery.expand_network_cidr("192.168.10.0/30")
        # /30 has 4 IPs: .0, .1, .2, .3; .0 is network and .3 is broadcast
        self.assertEqual(ips, ["192.168.10.1", "192.168.10.2"])


if __name__ == "__main__":
    unittest.main()
