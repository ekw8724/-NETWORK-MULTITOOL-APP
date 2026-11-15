"""Command-line front-end for Net Toolkit.

Allows invoking any tool directly from the terminal:
    python -m netkit ping 1.1.1.1
    python -m netkit ssh user@host:22 --action exec --command "uname -a"
"""

from __future__ import annotations

import argparse
import sys
from typing import Any, Dict

from .registry import ToolRegistry


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="netkit",
        description="Net Toolkit - Network Diagnostic Suite",
    )
    subparsers = parser.add_subparsers(dest="tool", help="Network tool to execute")

    # Ping
    ping_p = subparsers.add_parser("ping", help="Ping ICMP / TCP probe")
    ping_p.add_argument("target", nargs="?", default="1.1.1.1", help="Target host or IP")
    ping_p.add_argument("--count", "-c", default="4", help="Packets (1-1000)")
    ping_p.add_argument("--interval", "-i", default="1", help="Interval (1-60)")
    ping_p.add_argument("--timeout", "-t", default="5", help="Timeout (1-60)")

    # DNS
    dns_p = subparsers.add_parser("dns", help="DNS record resolution")
    dns_p.add_argument("target", nargs="?", default="google.com", help="Domain name or host")
    dns_p.add_argument("--timeout", "-t", default="5", help="Timeout (1-60)")

    # Port Scanner
    scan_p = subparsers.add_parser("portscan", help="TCP port scanner")
    scan_p.add_argument("target", nargs="?", default="127.0.0.1", help="Target host or IP")
    scan_p.add_argument("--ports", "-p", default="21-25,80,443", help="Port range")
    scan_p.add_argument("--concurrency", default="50", help="Concurrency (1-500)")
    scan_p.add_argument("--timeout", "-t", default="2", help="Timeout (1-60)")

    # IP Calculator
    calc_p = subparsers.add_parser("ipcalc", help="IP CIDR Subnet Calculator")
    calc_p.add_argument("subnet", nargs="?", default="192.168.1.0/24", help="Subnet CIDR")

    # SSH
    ssh_p = subparsers.add_parser("ssh", help="SSH Client & Multitool")
    ssh_p.add_argument("target", help="user@host[:port]")
    ssh_p.add_argument("--action", default="exec", help="exec | shell | upload | download | copy_id | forward")
    ssh_p.add_argument("--command", default="whoami", help="Command to execute")
    ssh_p.add_argument("--password", help="User password")
    ssh_p.add_argument("--key", dest="key_file", help="Private key path")
    ssh_p.add_argument("--passphrase", help="Private key passphrase")
    ssh_p.add_argument("--public-key", dest="public_key", help="Public key path for ssh-copy-id")
    ssh_p.add_argument("--forward", dest="forward_spec", help="Forward spec (e.g. L:8080:host:80)")
    ssh_p.add_argument("--jump", dest="jump_host", help="Proxy jump host (jump_user@jump_host:port)")
    ssh_p.add_argument("--local", dest="local_path", help="Local path for SCP transfer")
    ssh_p.add_argument("--remote", dest="remote_path", help="Remote path for SCP transfer")
    ssh_p.add_argument("--timeout", "-t", default="10", help="Timeout in seconds (1-60)")

    args = parser.parse_args()

    if not args.tool:
        parser.print_help()
        sys.exit(1)

    params: Dict[str, Any] = {k: v for k, v in vars(args).items() if v is not None and k != "tool"}

    tool_obj = ToolRegistry.get(args.tool)
    if not tool_obj:
        print(f"Error: Unknown tool '{args.tool}'", file=sys.stderr)
        sys.exit(1)

    exit_code = 0
    for event in ToolRegistry.run_stream(args.tool, params):
        if event.kind == "line":
            print(event.text or event.data)
        elif event.kind == "error":
            print(f"[ERROR] {event.text or event.data}", file=sys.stderr)
            exit_code = 1
        elif event.kind == "done":
            summary = event.data if isinstance(event.data, dict) else {}
            if summary.get("verified") is False:
                exit_code = 1
            if event.text:
                print(f"[DONE] {event.text}")

    sys.exit(exit_code)


if __name__ == "__main__":
    main()
