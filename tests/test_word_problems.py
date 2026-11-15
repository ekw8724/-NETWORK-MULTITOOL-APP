"""Word Problem Test Suite for Net Toolkit.

Validates the 4 core networking scenarios:
1. Point-to-Point Link Exception (RFC 3021 /31 Subnets with 2 Usable Hosts)
2. Mid-Block Department Allocation (Standard VLSM Subnet Sizing for 30 Hosts)
3. ISP Gateway Identification (Reverse Subnet Boundary Lookup from Random Host IP)
4. Firewall Access Control List (Wildcard Mask Bit Inversion for /26)
"""

import unittest
from netkit.validate import (
    calculate_ipv4_subnet,
    detect_input,
    get_wildcard_mask,
    solve_vlsm_allocation,
)


class TestWordProblemSuite(unittest.TestCase):
    """Automated test cases solving and proving all 4 viva word problems."""

    def test_problem_1_point_to_point_link_rfc3021(self):
        """Scenario 1: Point-to-Point Link Exception (RFC 3021 /31).

        Base address: 10.10.10.4/31.
        Traditional formula (2^1 - 2 = 0) blocks /31 as having 0 hosts.
        RFC 3021 permits exactly 2 usable hosts with no broadcast/network overhead.
        Expected: Usable host range is 10.10.10.4 - 10.10.10.5, total 2 usable hosts.
        """
        # 1. Ensure smart detection classifies it as valid CIDR
        detection = detect_input("10.10.10.4/31")
        self.assertTrue(detection.ok, f"10.10.10.4/31 should be recognized as valid: {detection.message}")
        self.assertEqual(detection.kind, "cidr")
        self.assertEqual(detection.prefix, 31)

        # 2. Verify RFC 3021 math calculations
        calc = calculate_ipv4_subnet("10.10.10.4/31")
        self.assertEqual(calc.network_address, "10.10.10.4")
        self.assertEqual(calc.subnet_mask, "255.255.255.254")
        self.assertEqual(calc.wildcard_mask, "0.0.0.1")
        self.assertTrue(calc.is_rfc3021)
        self.assertEqual(calc.usable_hosts, 2, "RFC 3021 /31 must yield exactly 2 usable hosts")
        self.assertEqual(
            calc.usable_host_range,
            ("10.10.10.4", "10.10.10.5"),
            "RFC 3021 /31 host range must span 10.10.10.4 to 10.10.10.5",
        )

    def test_problem_2_mid_block_department_allocation_vlsm(self):
        """Scenario 2: Mid-Block Department Allocation (Standard VLSM Test).

        Office base block: 172.16.50.0/24.
        HR department requirement: 28 desktop PCs + 2 network printers = 30 hosts.
        Optimal block size: 30 hosts + 2 overhead = 32 addresses (/27).
        Expected:
          - Network Address: 172.16.50.0
          - Broadcast Address: 172.16.50.31
          - Subnet Mask in decimal notation: 255.255.255.224
          - Usable Range: 172.16.50.1 - 172.16.50.30 (30 hosts)
        """
        hr_hosts_required = 28 + 2  # 30 hosts
        calc = solve_vlsm_allocation("172.16.50.0/24", hr_hosts_required)

        self.assertEqual(calc.prefix, 27, "30 hosts requires /27 prefix (block size 32)")
        self.assertEqual(calc.network_address, "172.16.50.0")
        self.assertEqual(calc.broadcast_address, "172.16.50.31")
        self.assertEqual(calc.subnet_mask, "255.255.255.224")
        self.assertEqual(calc.usable_host_range, ("172.16.50.1", "172.16.50.30"))
        self.assertEqual(calc.usable_hosts, 30)

    def test_problem_3_isp_gateway_identification_reverse_lookup(self):
        """Scenario 3: The ISP Gateway Identification (Reverse Lookup Test).

        Client server static IP: 192.168.100.85.
        Custom subnet mask: 255.255.255.240 (/28).
        Known: ISP default gateway occupies the LAST usable host address in the block.
        Expected:
          - Subnet boundary: Network 192.168.100.80, Broadcast 192.168.100.95
          - ISP Gateway (last usable host): 192.168.100.94
        """
        # Test with space-separated syntax
        calc = calculate_ipv4_subnet("192.168.100.85 255.255.255.240")
        self.assertEqual(calc.prefix, 28)
        self.assertEqual(calc.network_address, "192.168.100.80")
        self.assertEqual(calc.broadcast_address, "192.168.100.95")
        self.assertEqual(calc.usable_host_range[0], "192.168.100.81")
        self.assertEqual(
            calc.isp_gateway,
            "192.168.100.94",
            "ISP Gateway must be 192.168.100.94 (last usable host of the /28 block)",
        )

        # Also verify with /28 direct syntax
        calc_slash = calculate_ipv4_subnet("192.168.100.85/28")
        self.assertEqual(calc_slash.isp_gateway, "192.168.100.94")

    def test_problem_4_firewall_acl_wildcard_mask(self):
        """Scenario 4: The Firewall Access Control List (Wildcard Mask Test).

        Segment to block: 192.168.56.128/26.
        Subnet mask: 255.255.255.192.
        Bitwise NOT (255 - octet):
          255 - 255 = 0
          255 - 255 = 0
          255 - 255 = 0
          255 - 192 = 63
        Expected Wildcard Mask: 0.0.0.63.
        """
        calc = calculate_ipv4_subnet("192.168.56.128/26")
        self.assertEqual(calc.subnet_mask, "255.255.255.192")
        self.assertEqual(calc.wildcard_mask, "0.0.0.63")

        # Also test standalone get_wildcard_mask helper
        wildcard = get_wildcard_mask("255.255.255.192")
        self.assertEqual(wildcard, "0.0.0.63")

    def test_raw_english_word_problem_detection_and_acceptance(self):
        """Tests that detect_input accepts full natural language sentences describing word problems."""
        # 1. Point-to-point serial link word problem
        text1 = (
            "A network engineer needs to connect two routers directly together using a serial link. "
            "To conserve IP addresses, they assign 10.10.10.4/31. What is the usable host range?"
        )
        res1 = detect_input(text1)
        self.assertTrue(res1.ok, f"Expected text1 to be accepted as word problem: {res1.message}")
        self.assertEqual(res1.kind, "word_problem")
        self.assertEqual(res1.host, "10.10.10.4")
        self.assertEqual(res1.prefix, 31)

        # 2. VLSM department allocation word problem
        text2 = (
            "An office is assigned the block 172.16.50.0/24. The HR department requires their own "
            "sub-network capable of hosting at least 28 desktop computers and 2 network printers simultaneously."
        )
        res2 = detect_input(text2)
        self.assertTrue(res2.ok, f"Expected text2 to be accepted as word problem: {res2.message}")
        self.assertEqual(res2.kind, "word_problem")
        self.assertEqual(res2.prefix, 27)

        # 3. ISP gateway identification word problem
        text3 = (
            "A client's server is manually configured with the static IP address 192.168.100.85 and "
            "a custom subnet mask of 255.255.255.240. The default gateway is known to occupy the very "
            "last usable host address of that specific sub-network block."
        )
        res3 = detect_input(text3)
        self.assertTrue(res3.ok, f"Expected text3 to be accepted as word problem: {res3.message}")
        self.assertEqual(res3.kind, "word_problem")
        self.assertEqual(res3.prefix, 28)
        self.assertIn("192.168.100.94", res3.message)

        # 4. Firewall ACL wildcard mask word problem
        text4 = (
            "A security administrator wants to block an entire network segment from accessing the "
            "accounting database. The segment in question covers the address block 192.168.56.128/26."
        )
        res4 = detect_input(text4)
        self.assertTrue(res4.ok, f"Expected text4 to be accepted as word problem: {res4.message}")
        self.assertEqual(res4.kind, "word_problem")
        self.assertEqual(res4.prefix, 26)
        self.assertIn("0.0.0.63", res4.message)

    def test_shorthand_natural_language_queries(self):
        """Tests that shorthand natural language queries (e.g. '172.16.50.0/24, need 30 hosts') are parsed into optimal CIDR/mask."""
        query = "172.16.50.0/24, need 30 hosts"
        res = detect_input(query)
        self.assertTrue(res.ok, f"Expected '{query}' to be accepted as word_problem: {res.message}")
        self.assertEqual(res.kind, "word_problem")
        self.assertEqual(res.host, "172.16.50.0")
        self.assertEqual(res.prefix, 27, "30 hosts requires /27 prefix (block size 32)")
        self.assertIn("/27", res.message)
        self.assertIn("255.255.255.224", res.message)

        # Another query with larger host count
        query2 = "10.0.0.0/16, need 500 hosts"
        res2 = detect_input(query2)
        self.assertTrue(res2.ok)
        self.assertEqual(res2.kind, "word_problem")
        # 500 hosts + 2 = 502 -> 2^9 = 512 -> prefix = 32 - 9 = 23
        self.assertEqual(res2.prefix, 23)


if __name__ == "__main__":
    unittest.main()


