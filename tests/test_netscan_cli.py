"""Unit tests for netscan_cli (Network Discovery and Port Scanner)."""
import unittest
import json
import csv
import io
import os
import tempfile
import socket
import struct
from netscan_cli import (
    RateLimiter,
    PacketParser,
    parse_ports_argument,
    ScannerEngine,
    BannerGrabber,
    LanDiscovery,
    OutputFormatter,
    HostResult,
    PortResult,
    ServiceInfo
)


class TestRateLimiter(unittest.TestCase):
    def test_token_bucket_initialization(self):
        limiter = RateLimiter(rate_limit_per_sec=100.0)
        self.assertEqual(limiter.capacity, 100.0)
        self.assertEqual(limiter.rate, 100.0)


class TestPortRangeParser(unittest.TestCase):
    def test_presets(self):
        web_ports = parse_ports_argument("web")
        self.assertIn(80, web_ports)
        self.assertIn(443, web_ports)
        self.assertIn(8080, web_ports)

        db_ports = parse_ports_argument("db")
        self.assertIn(3306, db_ports)
        self.assertIn(5432, db_ports)
        self.assertIn(6379, db_ports)

    def test_range_and_csv(self):
        ports = parse_ports_argument("20-25,80,443")
        expected = [20, 21, 22, 23, 24, 25, 80, 443]
        self.assertEqual(ports, expected)


class TestPacketParser(unittest.TestCase):
    def test_rfc1071_checksum(self):
        data = b"\x45\x00\x00\x3c\x1c\x46\x40\x00\x40\x06"
        chk = PacketParser.calculate_checksum(data)
        self.assertIsInstance(chk, int)
        self.assertTrue(0 <= chk <= 0xFFFF)

    def test_build_tcp_syn_packet(self):
        pkt = PacketParser.build_tcp_syn_packet(
            source_ip="192.168.1.50",
            dest_ip="192.168.1.1",
            source_port=54321,
            dest_port=80,
            seq_num=1000
        )
        self.assertEqual(len(pkt), 20)  # TCP header is 20 bytes
        dst_port_unpacked = struct.unpack("!H", pkt[2:4])[0]
        self.assertEqual(dst_port_unpacked, 80)
        flags = pkt[13]
        self.assertEqual(flags & 0x02, 0x02)  # SYN flag is set


class TestCliOutputFormatting(unittest.TestCase):
    def setUp(self):
        self.result = HostResult(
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
                    service=ServiceInfo(name="ssh", banner="SSH-2.0-Test", version="Test-v1")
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
        data = self.result.to_dict()
        json_str = OutputFormatter.export_json(data)
        parsed = json.loads(json_str)
        self.assertEqual(parsed["ip"], "127.0.0.1")
        self.assertEqual(len(parsed["ports"]), 2)
        self.assertEqual(parsed["open_port_count"], 1)

    def test_csv_formatting(self):
        with tempfile.NamedTemporaryFile(mode="w+", delete=False, suffix=".csv") as tmp:
            tmp_path = tmp.name
        try:
            OutputFormatter.export_csv([self.result], tmp_path)
            with open(tmp_path, "r", encoding="utf-8") as f:
                reader = csv.reader(f)
                rows = list(reader)
            self.assertTrue(len(rows) >= 3)
            header = rows[0]
            self.assertIn("port", header)
            self.assertIn("state", header)
            self.assertIn("service", header)
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)


class TestLanDiscoveryCIDR(unittest.TestCase):
    def test_network_expansion(self):
        ips = LanDiscovery.parse_cidr_hosts("192.168.10.0/30")
        self.assertEqual(ips, ["192.168.10.1", "192.168.10.2"])


if __name__ == "__main__":
    unittest.main()
