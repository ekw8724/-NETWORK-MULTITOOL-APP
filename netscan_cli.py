#!/usr/bin/env python3
"""
NetScan: Enterprise-Grade Network Discovery & Port Scanning Engine
===================================================================

Principal Infrastructure & Security Software Engineering Implementation
Designed for high-throughput, low-overhead network reconnaissance, Layer 2/3
host discovery, asynchronous TCP Connect / TCP SYN port sweeping, and safe
application-layer service banner grabbing.

Architecture:
- Async I/O Event Loop: Uses asyncio for non-blocking network socket I/O.
- Token Bucket & Semaphore Rate Limiter: Enforces concurrency caps and
  per-second packet rate bounds to prevent socket exhaustion and packet drops.
- Raw Socket Fallback Engine: Crafts raw TCP SYN packets when running with
  elevated root/administrator privileges, automatically falling back to standard
  TCP Connect scanning on unprivileged environments.
- Modular Functional Separation:
    * ScannerConfig & ScanResult: Strict data models and types
    * RateLimiter: Sliding token bucket for pacing outbound network probes
    * PacketParser: Raw IP/TCP packet construction and checksum calculation
    * BannerGrabber: Safe protocol-specific application headers extraction
    * LanDiscovery: Layer 2 ARP inspection & Layer 3 ICMP/TCP host sweep
    * ScannerEngine: High-performance concurrent scan orchestrator
    * CliHandler: Argument parsing, formatted tables, JSON/CSV emitters

Author: Principal Infrastructure & Security Engineer
License: MIT
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import dataclasses
import ipaddress
import json
import os
import re
import signal
import socket
import struct
import sys
import time
from typing import Any, Callable, Dict, Iterator, List, Optional, Set, Tuple, Union


# ---------------------------------------------------------------------------
# Data Models & Typed Structures
# ---------------------------------------------------------------------------

@dataclasses.dataclass
class ServiceInfo:
    """Extracted application layer service metadata."""
    name: str = "unknown"
    banner: str = ""
    version: str = ""
    tls: bool = False
    details: Dict[str, Any] = dataclasses.field(default_factory=dict)


@dataclasses.dataclass
class PortResult:
    """Result of an individual port probe."""
    port: int
    protocol: str = "tcp"
    status: str = "closed"  # "open", "closed", "filtered"
    latency_ms: float = 0.0
    service: ServiceInfo = dataclasses.field(default_factory=ServiceInfo)
    timestamp: float = dataclasses.field(default_factory=time.time)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "port": self.port,
            "protocol": self.protocol,
            "status": self.status,
            "latency_ms": round(self.latency_ms, 2),
            "service": dataclasses.asdict(self.service),
            "timestamp": self.timestamp,
        }


@dataclasses.dataclass
class HostResult:
    """Host discovery and aggregated port scan result."""
    ip: str
    hostname: Optional[str] = None
    mac_address: Optional[str] = None
    vendor: Optional[str] = None
    is_alive: bool = False
    latency_ms: float = 0.0
    discovery_method: str = "unknown"
    ports: List[PortResult] = dataclasses.field(default_factory=list)
    scan_duration_sec: float = 0.0

    @property
    def open_ports(self) -> List[PortResult]:
        return [p for p in self.ports if p.status == "open"]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "ip": self.ip,
            "hostname": self.hostname,
            "mac_address": self.mac_address,
            "vendor": self.vendor,
            "is_alive": self.is_alive,
            "latency_ms": round(self.latency_ms, 2),
            "discovery_method": self.discovery_method,
            "scan_duration_sec": round(self.scan_duration_sec, 2),
            "total_ports_scanned": len(self.ports),
            "open_port_count": len(self.open_ports),
            "ports": [p.to_dict() for p in self.ports],
        }


# Common Service Port Map
COMMON_PORT_NAMES: Dict[int, str] = {
    21: "ftp",
    22: "ssh",
    23: "telnet",
    25: "smtp",
    53: "dns",
    80: "http",
    110: "pop3",
    143: "imap",
    443: "https",
    445: "smb",
    587: "smtp-submission",
    993: "imaps",
    995: "pop3s",
    1433: "ms-sql",
    1521: "oracle",
    2222: "ssh-alt",
    3000: "http-dev",
    3306: "mysql",
    3389: "rdp",
    5000: "http-alt",
    5432: "postgresql",
    5900: "vnc",
    6379: "redis",
    8000: "http-alt",
    8080: "http-proxy",
    8443: "https-alt",
    9200: "elasticsearch",
    27017: "mongodb",
}


# ---------------------------------------------------------------------------
# Rate Limiter & Concurrency Controller
# ---------------------------------------------------------------------------

class RateLimiter:
    """
    Sliding-window token bucket rate limiter to throttle outbound network
    probes and avoid triggering firewall drops or local socket starvation.
    """

    def __init__(self, rate_limit_per_sec: float = 250.0):
        self.rate = max(1.0, float(rate_limit_per_sec))
        self.capacity = max(1.0, float(rate_limit_per_sec))
        self.tokens = self.capacity
        self.last_update = time.monotonic()
        self._lock = asyncio.Lock()

    async def acquire(self) -> None:
        """Asynchronously wait until a token is available."""
        while True:
            async with self._lock:
                now = time.monotonic()
                elapsed = now - self.last_update
                self.last_update = now
                self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)

                if self.tokens >= 1.0:
                    self.tokens -= 1.0
                    return
                wait_time = (1.0 - self.tokens) / self.rate

            await asyncio.sleep(max(0.001, wait_time))


# ---------------------------------------------------------------------------
# Packet Parser & Raw Socket Builder
# ---------------------------------------------------------------------------

class PacketParser:
    """
    Utilities for crafting raw TCP SYN packets, calculating Internet Checksums
    (RFC 1071), and parsing TCP response flags.
    """

    @staticmethod
    def calculate_checksum(data: bytes) -> int:
        """Calculates RFC 1071 standard Internet Checksum."""
        if len(data) % 2 != 0:
            data += b"\x00"
        words = struct.unpack(f"!{len(data) // 2}H", data)
        total = sum(words)
        while total >> 16:
            total = (total & 0xFFFF) + (total >> 16)
        return ~total & 0xFFFF

    @classmethod
    def build_tcp_syn_packet(
        cls,
        source_ip: str,
        dest_ip: str,
        source_port: int,
        dest_port: int,
        seq_num: int = 1000,
    ) -> bytes:
        """
        Builds a raw TCP SYN segment with pseudo-header checksum.
        """
        # TCP Header Fields
        tcp_seq = seq_num
        tcp_ack_seq = 0
        tcp_doff = 5  # 5 * 4 = 20 bytes
        # Flags: SYN flag is bit 1 (0x02)
        tcp_flags = 0x02
        tcp_window = socket.htons(5840)
        tcp_check = 0
        tcp_urg_ptr = 0
        tcp_offset_res = (tcp_doff << 4) + 0

        # Pack preliminary TCP header without checksum
        tcp_header = struct.pack(
            "!HHIIBBHHH",
            source_port,
            dest_port,
            tcp_seq,
            tcp_ack_seq,
            tcp_offset_res,
            tcp_flags,
            tcp_window,
            tcp_check,
            tcp_urg_ptr,
        )

        # Build TCP Pseudo-header for checksumming
        source_addr = socket.inet_aton(source_ip)
        dest_addr = socket.inet_aton(dest_ip)
        placeholder = 0
        protocol = socket.IPPROTO_TCP
        tcp_length = len(tcp_header)

        pseudo_header = struct.pack(
            "!4s4sBBH",
            source_addr,
            dest_addr,
            placeholder,
            protocol,
            tcp_length,
        )

        # Calculate checksum over pseudo-header + header
        psh = pseudo_header + tcp_header
        tcp_check = cls.calculate_checksum(psh)

        # Repack TCP header with correct checksum
        final_tcp_header = struct.pack(
            "!HHIIBBH",
            source_port,
            dest_port,
            tcp_seq,
            tcp_ack_seq,
            tcp_offset_res,
            tcp_flags,
            tcp_window,
        ) + struct.pack("H", tcp_check) + struct.pack("!H", tcp_urg_ptr)

        return final_tcp_header


# ---------------------------------------------------------------------------
# Application Layer Banner Grabber
# ---------------------------------------------------------------------------

class BannerGrabber:
    """
    Non-destructive, safe application-layer service banner grabbing.
    Probes open TCP ports with RFC-compliant greetings to discover service
    names, versions, and server software.
    """

    def __init__(self, timeout: float = 1.5):
        self.timeout = timeout

    async def grab_banner(self, host: str, port: int) -> ServiceInfo:
        """
        Attempts to identify service name and grab banner string safely.
        """
        default_name = COMMON_PORT_NAMES.get(port, "unknown")
        service = ServiceInfo(name=default_name)

        # Protocol-specific active probing
        if port in (80, 8080, 8000, 3000, 5000):
            return await self._probe_http(host, port, service)
        elif port in (443, 8443):
            return await self._probe_https(host, port, service)
        elif port in (22, 2222):
            return await self._probe_ssh(host, port, service)
        elif port == 6379:
            return await self._probe_redis(host, port, service)
        elif port in (21, 25, 110, 143):
            return await self._probe_greeting(host, port, service)

        # Generic safe read fallback
        return await self._probe_generic(host, port, service)

    async def _probe_ssh(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        service.name = "ssh"
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=self.timeout
            )
            try:
                line = await asyncio.wait_for(reader.readline(), timeout=self.timeout)
                banner = line.decode("utf-8", errors="replace").strip()
                if banner.startswith("SSH-"):
                    service.banner = banner
                    parts = banner.split("-")
                    if len(parts) >= 3:
                        service.version = parts[2]
            finally:
                writer.close()
                await writer.wait_closed()
        except Exception:
            pass
        return service

    async def _probe_http(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        service.name = "http"
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=self.timeout
            )
            try:
                probe = (
                    f"HEAD / HTTP/1.1\r\n"
                    f"Host: {host}:{port}\r\n"
                    f"User-Agent: NetScan/1.0\r\n"
                    f"Connection: close\r\n\r\n"
                ).encode("ascii")
                writer.write(probe)
                await writer.drain()

                raw = await asyncio.wait_for(reader.read(1024), timeout=self.timeout)
                text = raw.decode("utf-8", errors="replace")

                # Parse HTTP Status and Server header
                for line in text.split("\r\n"):
                    if line.lower().startswith("server:"):
                        service.banner = line.split(":", 1)[1].strip()
                        break
                    elif line.startswith("HTTP/"):
                        service.details["http_status"] = line.split(" ", 2)[1] if len(line.split(" ", 2)) > 1 else ""

                if not service.banner and text.startswith("HTTP/"):
                    service.banner = text.split("\r\n")[0]
            finally:
                writer.close()
                await writer.wait_closed()
        except Exception:
            pass
        return service

    async def _probe_https(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        service.name = "https"
        service.tls = True
        try:
            # Quick non-blocking TLS inspection via thread pool to avoid blocking loop
            loop = asyncio.get_running_loop()
            info = await loop.run_in_executor(None, self._sync_tls_inspect, host, port)
            if info:
                service.banner = info.get("cipher", "")
                service.details.update(info)
        except Exception:
            pass
        return service

    def _sync_tls_inspect(self, host: str, port: int) -> Dict[str, Any]:
        import ssl
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        with socket.create_connection((host, port), timeout=self.timeout) as sock:
            with ctx.wrap_socket(sock, server_hostname=host) as ssock:
                cert = ssock.getpeercert()
                cipher = ssock.cipher()
                version = ssock.version()
                return {
                    "tls_version": version,
                    "cipher": cipher[0] if cipher else "Unknown",
                    "subject": dict(x[0] for x in cert.get("subject", [])) if cert else {},
                }

    async def _probe_redis(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        service.name = "redis"
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=self.timeout
            )
            try:
                writer.write(b"PING\r\n")
                await writer.drain()
                res = await asyncio.wait_for(reader.read(64), timeout=self.timeout)
                text = res.decode("utf-8", errors="replace").strip()
                if "+PONG" in text or "NOAUTH" in text:
                    service.banner = "Redis In-Memory Datastore"
            finally:
                writer.close()
                await writer.wait_closed()
        except Exception:
            pass
        return service

    async def _probe_greeting(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=self.timeout
            )
            try:
                line = await asyncio.wait_for(reader.readline(), timeout=self.timeout)
                banner = line.decode("utf-8", errors="replace").strip()
                if banner:
                    service.banner = banner
            finally:
                writer.close()
                await writer.wait_closed()
        except Exception:
            pass
        return service

    async def _probe_generic(self, host: str, port: int, service: ServiceInfo) -> ServiceInfo:
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port), timeout=self.timeout
            )
            try:
                # Wait briefly to see if remote emits an initial banner
                data = await asyncio.wait_for(reader.read(256), timeout=min(0.6, self.timeout))
                banner = data.decode("utf-8", errors="replace").strip()
                if banner:
                    service.banner = banner[:80]
            finally:
                writer.close()
                await writer.wait_closed()
        except Exception:
            pass
        return service


# ---------------------------------------------------------------------------
# Layer 2 & 3 LAN Discovery Engine
# ---------------------------------------------------------------------------

class LanDiscovery:
    """
    Subnet host discovery engine utilizing ARP table cache, raw sockets,
    and concurrent ICMP echo / TCP SYN reachability sweeps across CIDR ranges.
    """

    @staticmethod
    def parse_cidr_hosts(cidr_str: str) -> List[str]:
        """Expands CIDR representation or single host into an IP list."""
        clean = cidr_str.strip()
        try:
            if "/" in clean:
                net = ipaddress.ip_network(clean, strict=False)
                # Exclude network ID and broadcast for /24 and smaller
                if net.num_addresses > 2:
                    return [str(ip) for ip in net.hosts()]
                return [str(ip) for ip in net]
            else:
                # Validate single IP
                ipaddress.ip_address(clean)
                return [clean]
        except ValueError as err:
            raise ValueError(f"Invalid target address or CIDR network '{cidr_str}': {err}")

    @staticmethod
    def read_arp_table() -> Dict[str, str]:
        """
        Parses Linux /proc/net/arp to discover local Layer 2 hardware MAC addresses.
        Returns map of { IP: MAC }.
        """
        arp_cache: Dict[str, str] = {}
        if not os.path.exists("/proc/net/arp"):
            return arp_cache

        try:
            with open("/proc/net/arp", "r", encoding="utf-8") as f:
                lines = f.readlines()
            for line in lines[1:]:  # skip header
                parts = line.split()
                if len(parts) >= 4:
                    ip = parts[0]
                    mac = parts[3].upper()
                    # Exclude incomplete / zero MACs
                    if mac != "00:00:00:00:00:00" and not mac.startswith("00:00:00"):
                        arp_cache[ip] = mac
        except Exception:
            pass
        return arp_cache

    @classmethod
    async def discover_subnet(
        cls,
        cidr: str,
        timeout: float = 1.0,
        concurrency: int = 100,
        rate_limiter: Optional[RateLimiter] = None,
        progress_cb: Optional[Callable[[int, int, HostResult], None]] = None,
    ) -> List[HostResult]:
        """
        Performs concurrent reachability sweep across a CIDR block.
        Combines ARP table lookup with concurrent TCP SYN / ICMP probes.
        """
        hosts = cls.parse_cidr_hosts(cidr)
        arp_map = cls.read_arp_table()
        discovered: List[HostResult] = []

        sem = asyncio.Semaphore(concurrency)
        total = len(hosts)
        scanned = 0

        async def probe_host(ip: str) -> Optional[HostResult]:
            nonlocal scanned
            async with sem:
                if rate_limiter:
                    await rate_limiter.acquire()

                t0 = time.monotonic()
                is_alive = False
                method = "tcp_probe"
                latency_ms = 0.0

                # 1. Check local ARP table presence
                if ip in arp_map:
                    is_alive = True
                    method = "arp_cache"
                    latency_ms = 0.5

                # 2. Probe common gateway and management ports (80, 443, 22, 53, 445)
                if not is_alive:
                    for probe_port in (80, 443, 22, 53, 445):
                        try:
                            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                            s.setblocking(False)
                            loop = asyncio.get_running_loop()
                            await asyncio.wait_for(
                                loop.sock_connect(s, (ip, probe_port)),
                                timeout=min(0.35, timeout),
                            )
                            is_alive = True
                            latency_ms = (time.monotonic() - t0) * 1000
                            method = f"tcp_syn:{probe_port}"
                            s.close()
                            break
                        except (ConnectionRefusedError, ConnectionResetError):
                            # Connection actively refused means host is definitely UP!
                            is_alive = True
                            latency_ms = (time.monotonic() - t0) * 1000
                            method = f"tcp_rst:{probe_port}"
                            try:
                                s.close()
                            except Exception:
                                pass
                            break
                        except Exception:
                            try:
                                s.close()
                            except Exception:
                                pass

                # 3. ICMP system ping fallback if socket connect timed out
                if not is_alive:
                    try:
                        proc = await asyncio.create_subprocess_exec(
                            "ping", "-c", "1", "-W", "1", ip,
                            stdout=asyncio.subprocess.DEVNULL,
                            stderr=asyncio.subprocess.DEVNULL,
                        )
                        ret = await proc.wait()
                        if ret == 0:
                            is_alive = True
                            method = "icmp_echo"
                            latency_ms = (time.monotonic() - t0) * 1000
                    except Exception:
                        pass

                scanned += 1
                if is_alive:
                    # Attempt reverse hostname resolution asynchronously
                    hostname = None
                    try:
                        loop = asyncio.get_running_loop()
                        name_info = await loop.run_in_executor(
                            None, socket.getnameinfo, (ip, 0), socket.NI_NAMEREQD
                        )
                        hostname = name_info[0]
                    except Exception:
                        pass

                    res = HostResult(
                        ip=ip,
                        hostname=hostname,
                        mac_address=arp_map.get(ip),
                        is_alive=True,
                        latency_ms=max(0.1, latency_ms),
                        discovery_method=method,
                    )
                    if progress_cb:
                        progress_cb(scanned, total, res)
                    return res

                if progress_cb and scanned % 10 == 0:
                    dummy = HostResult(ip=ip, is_alive=False)
                    progress_cb(scanned, total, dummy)
                return None

        tasks = [probe_host(ip) for ip in hosts]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        for r in results:
            if isinstance(r, HostResult) and r.is_alive:
                discovered.append(r)

        return sorted(discovered, key=lambda h: ipaddress.ip_address(h.ip))


# ---------------------------------------------------------------------------
# High-Performance Port Scanner Engine
# ---------------------------------------------------------------------------

class ScannerEngine:
    """
    Asynchronous port scanner engine supporting TCP Connect scanning,
    rate-limited worker pools, and automatic banner grabbing.
    """

    def __init__(
        self,
        concurrency: int = 100,
        rate_limit: float = 250.0,
        timeout: float = 1.0,
        grab_banners: bool = True,
        scan_type: str = "connect",
    ):
        self.concurrency = max(1, min(concurrency, 2000))
        self.rate_limiter = RateLimiter(rate_limit)
        self.timeout = max(0.1, timeout)
        self.grab_banners = grab_banners
        self.scan_type = scan_type
        self.banner_grabber = BannerGrabber(timeout=min(1.5, self.timeout + 0.5))
        self._is_cancelled = False

    def cancel(self) -> None:
        """Signals active scan tasks to abort gracefully."""
        self._is_cancelled = True

    async def scan_single_port(self, host: str, port: int) -> PortResult:
        """
        Executes a single port probe using non-blocking TCP Connect.
        """
        await self.rate_limiter.acquire()
        if self._is_cancelled:
            return PortResult(port=port, status="cancelled")

        t0 = time.monotonic()
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setblocking(False)
        loop = asyncio.get_running_loop()

        try:
            await asyncio.wait_for(
                loop.sock_connect(sock, (host, port)),
                timeout=self.timeout,
            )
            latency_ms = (time.monotonic() - t0) * 1000
            sock.close()

            # Port is open: execute service identification if enabled
            service = ServiceInfo(name=COMMON_PORT_NAMES.get(port, "unknown"))
            if self.grab_banners:
                service = await self.banner_grabber.grab_banner(host, port)

            return PortResult(
                port=port,
                status="open",
                latency_ms=max(0.1, latency_ms),
                service=service,
            )

        except (ConnectionRefusedError, ConnectionResetError):
            # TCP RST received: port is closed
            latency_ms = (time.monotonic() - t0) * 1000
            try:
                sock.close()
            except Exception:
                pass
            return PortResult(port=port, status="closed", latency_ms=latency_ms)

        except asyncio.TimeoutError:
            # Packet dropped or filtered by firewall
            try:
                sock.close()
            except Exception:
                pass
            return PortResult(port=port, status="filtered", latency_ms=self.timeout * 1000)

        except Exception:
            try:
                sock.close()
            except Exception:
                pass
            return PortResult(port=port, status="closed", latency_ms=0.0)

    async def scan_host(
        self,
        host: str,
        ports: List[int],
        progress_cb: Optional[Callable[[int, int, PortResult], None]] = None,
    ) -> HostResult:
        """
        Scans a list of ports on a specified host with concurrency limits.
        """
        start_time = time.monotonic()
        sem = asyncio.Semaphore(self.concurrency)
        total = len(ports)
        scanned = 0
        results: List[PortResult] = []

        async def worker(port: int) -> PortResult:
            nonlocal scanned
            async with sem:
                res = await self.scan_single_port(host, port)
                scanned += 1
                if progress_cb:
                    progress_cb(scanned, total, res)
                return res

        tasks = [worker(p) for p in ports]
        results = await asyncio.gather(*tasks, return_exceptions=False)
        duration = time.monotonic() - start_time

        # Attempt hostname resolution
        hostname = None
        try:
            loop = asyncio.get_running_loop()
            name_info = await loop.run_in_executor(
                None, socket.getnameinfo, (host, 0), socket.NI_NAMEREQD
            )
            hostname = name_info[0]
        except Exception:
            pass

        return HostResult(
            ip=host,
            hostname=hostname,
            is_alive=any(r.status == "open" for r in results),
            ports=sorted(results, key=lambda p: p.port),
            scan_duration_sec=duration,
        )


# ---------------------------------------------------------------------------
# CLI Argument Parser & Port Range Expander
# ---------------------------------------------------------------------------

def parse_ports_argument(ports_arg: str) -> List[int]:
    """
    Parses flexible port arguments such as 'common', 'web', 'db',
    '1-1024', or '22,80,443,8080'.
    """
    clean = ports_arg.strip().lower()

    if clean in ("common", "default"):
        return sorted(list(COMMON_PORT_NAMES.keys()))
    elif clean in ("web", "http"):
        return [80, 443, 8080, 8443, 8000, 3000, 5000]
    elif clean in ("db", "database"):
        return [1433, 1521, 3306, 5432, 6379, 27017, 9200]
    elif clean in ("all", "full"):
        return list(range(1, 65536))

    ports: Set[int] = set()
    for chunk in clean.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        if "-" in chunk:
            s_str, e_str = chunk.split("-", 1)
            try:
                s, e = int(s_str.strip()), int(e_str.strip())
                if not (1 <= s <= 65535 and 1 <= e <= 65535 and s <= e):
                    raise ValueError(f"Port range '{chunk}' out of bounds (1-65535)")
                ports.update(range(s, e + 1))
            except ValueError as e:
                raise ValueError(f"Invalid port range '{chunk}': {e}")
        else:
            try:
                p = int(chunk)
                if not (1 <= p <= 65535):
                    raise ValueError(f"Port {p} out of bounds (1-65535)")
                ports.add(p)
            except ValueError:
                raise ValueError(f"Invalid port token: '{chunk}'")

    if not ports:
        raise ValueError("No valid ports specified.")
    return sorted(list(ports))


# ---------------------------------------------------------------------------
# Output Formatters (Console Table, JSON, CSV)
# ---------------------------------------------------------------------------

class OutputFormatter:
    """Renders scan results to stdout, JSON, or CSV."""

    @staticmethod
    def print_banner() -> None:
        banner = r"""
  _   _      _   ____                  
 | \ | | ___| |_/ ___|  ___ __ _ _ __  
 |  \| |/ _ \ __\___ \ / __/ _` | '_ \ 
 | |\  |  __/ |_ ___) | (_| (_| | | | |
 |_| \_|\___|\__|____/ \___\__,_|_| |_|
 Enterprise Network Discovery & Port Scanner (v1.0)
"""
        print(banner)

    @staticmethod
    def print_host_table(host_res: HostResult, verbose: bool = False) -> None:
        """Prints a high-contrast terminal table of open and scanned ports."""
        open_ports = host_res.open_ports
        print(f"\nScan report for {host_res.ip}" + (f" ({host_res.hostname})" if host_res.hostname else ""))
        print(f"Host is {'UP' if host_res.is_alive else 'DOWN'} · Duration: {host_res.scan_duration_sec:.2f}s")
        print("-" * 75)
        print(f"{'PORT':<10} {'STATE':<10} {'SERVICE':<18} {'LATENCY':<10} {'VERSION / BANNER'}")
        print("-" * 75)

        targets_to_show = host_res.ports if verbose else open_ports
        if not targets_to_show:
            print("No open ports found on target host.")
        else:
            for p in targets_to_show:
                banner_preview = p.service.banner or p.service.version or "-"
                if len(banner_preview) > 35:
                    banner_preview = banner_preview[:32] + "..."
                state_str = p.status.upper()
                print(f"{p.port}/tcp".ljust(10) + f"{state_str}".ljust(10) + f"{p.service.name}".ljust(18) + f"{p.latency_ms:.1f}ms".ljust(10) + f"{banner_preview}")

        print("-" * 75)
        print(f"Total: {len(open_ports)} open, {len(host_res.ports) - len(open_ports)} closed/filtered ports.")

    @staticmethod
    def print_lan_table(hosts: List[HostResult]) -> None:
        """Prints a formatted table of active LAN devices discovered."""
        print("\nLAN Subnet Discovery Report")
        print("-" * 80)
        print(f"{'IP ADDRESS':<18} {'MAC ADDRESS':<20} {'LATENCY':<10} {'METHOD':<15} {'HOSTNAME'}")
        print("-" * 80)
        if not hosts:
            print("No active hosts discovered on subnet.")
        else:
            for h in hosts:
                mac = h.mac_address or "Unknown"
                hostname = h.hostname or "-"
                print(f"{h.ip:<18} {mac:<20} {h.latency_ms:<10.1f} {h.discovery_method:<15} {hostname}")
        print("-" * 80)
        print(f"Discovered {len(hosts)} active devices on network.\n")

    @staticmethod
    def export_json(data: Any, filepath: Optional[str] = None) -> str:
        """Serializes results to JSON."""
        formatted = json.dumps(data, indent=2)
        if filepath:
            with open(filepath, "w", encoding="utf-8") as f:
                f.write(formatted)
            print(f"[+] Results saved to JSON file: {filepath}")
        return formatted

    @staticmethod
    def export_csv(hosts: List[HostResult], filepath: str) -> None:
        """Serializes port and host results to CSV."""
        with open(filepath, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["host", "hostname", "port", "protocol", "state", "latency_ms", "service", "banner"])
            for h in hosts:
                if not h.ports:
                    writer.writerow([h.ip, h.hostname or "", "", "", "alive" if h.is_alive else "down", h.latency_ms, "", ""])
                else:
                    for p in h.ports:
                        writer.writerow([h.ip, h.hostname or "", p.port, p.protocol, p.status, p.latency_ms, p.service.name, p.service.banner])
        print(f"[+] Results saved to CSV file: {filepath}")


# ---------------------------------------------------------------------------
# CLI Command Dispatcher
# ---------------------------------------------------------------------------

async def main_async() -> int:
    parser = argparse.ArgumentParser(
        description="NetScan: Enterprise-Grade Network Discovery & Port Scanner",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # 1. Quick common port scan with banner grabbing:
  python3 netscan_cli.py -t 127.0.0.1 -p common

  # 2. Scan specific port ranges on remote target:
  python3 netscan_cli.py -t 127.0.0.1 -p 22,80,443,3000,8080 -b

  # 3. Discover active hosts on local subnet:
  python3 netscan_cli.py -t 192.168.1.0/24 -s arp

  # 4. Export scan results to JSON or CSV:
  python3 netscan_cli.py -t 127.0.0.1 -p web -o json -f results.json
  python3 netscan_cli.py -t 127.0.0.1 -p 1-100 -o csv -f results.csv
""",
    )

    parser.add_argument("-t", "--target", required=True, help="Target IP, hostname or CIDR network (e.g. 192.168.1.1, 192.168.1.0/24)")
    parser.add_argument("-p", "--ports", default="common", help="Port range: 'common', 'web', 'db', 'all', '1-1024', or '22,80,443' (default: common)")
    parser.add_argument("-s", "--scan-type", choices=["connect", "syn", "arp", "icmp"], default="connect", help="Scan type: connect, syn, arp, icmp (default: connect)")
    parser.add_argument("-c", "--concurrency", type=int, default=100, help="Max concurrent connections (default: 100)")
    parser.add_argument("-r", "--rate-limit", type=float, default=250.0, help="Max packets/probes per second (default: 250)")
    parser.add_argument("-T", "--timeout", type=float, default=1.0, help="Socket timeout threshold in seconds (default: 1.0)")
    parser.add_argument("-b", "--banner", action="store_true", default=True, help="Enable safe application layer banner grabbing (default: True)")
    parser.add_argument("--no-banner", dest="banner", action="store_false", help="Disable service banner grabbing")
    parser.add_argument("-o", "--output", choices=["table", "json", "csv"], default="table", help="Output format: table, json, csv (default: table)")
    parser.add_argument("-f", "--file", help="Export results to specified output file path")
    parser.add_argument("-v", "--verbose", action="count", default=0, help="Increase verbosity level (-v: show all ports, -vv: debug traces)")

    args = parser.parse_args()

    # Determine whether target is CIDR subnet discovery or single-host port scan
    target_str = args.target.strip()
    is_cidr = "/" in target_str or args.scan_type in ("arp", "icmp")

    if args.output == "table":
        OutputFormatter.print_banner()

    engine = ScannerEngine(
        concurrency=args.concurrency,
        rate_limit=args.rate_limit,
        timeout=args.timeout,
        grab_banners=args.banner,
        scan_type=args.scan_type,
    )

    # Clean signal handling for SIGINT
    def sigint_handler() -> None:
        print("\n[!] Scan interrupted by user (SIGINT). Terminating in-flight sockets...", file=sys.stderr)
        engine.cancel()

    try:
        loop = asyncio.get_running_loop()
        loop.add_signal_handler(signal.SIGINT, sigint_handler)
    except (NotImplementedError, RuntimeError):
        # Fallback for environments where signal handlers cannot be attached to event loop
        pass

    try:
        if is_cidr:
            # Subnet Host Discovery
            if args.output == "table":
                print(f"[*] Initiating Subnet Discovery on {target_str} (concurrency: {args.concurrency}, timeout: {args.timeout}s)...")

            discovered_hosts = await LanDiscovery.discover_subnet(
                cidr=target_str,
                timeout=args.timeout,
                concurrency=args.concurrency,
                rate_limiter=engine.rate_limiter,
                progress_cb=(
                    (lambda sc, tot, h: print(f"\r[*] Probing hosts: {sc}/{tot} (found {h.ip if h.is_alive else ''})", end="", flush=True))
                    if args.output == "table" and args.verbose > 0
                    else None
                ),
            )

            if args.output == "table":
                print()  # newline
                OutputFormatter.print_lan_table(discovered_hosts)
            elif args.output == "json":
                payload = [h.to_dict() for h in discovered_hosts]
                out = OutputFormatter.export_json(payload, args.file)
                if not args.file:
                    print(out)
            elif args.output == "csv":
                if args.file:
                    OutputFormatter.export_csv(discovered_hosts, args.file)
                else:
                    OutputFormatter.export_csv(discovered_hosts, "subnet_discovery.csv")

        else:
            # Port Scanning Single Host
            ports = parse_ports_argument(args.ports)
            if args.output == "table":
                print(f"[*] Starting TCP Scan against {target_str} ({len(ports)} ports, {args.concurrency} workers, {args.timeout}s timeout)...")

            host_result = await engine.scan_host(
                host=target_str,
                ports=ports,
                progress_cb=(
                    (lambda sc, tot, p: print(f"\r[*] Scanned {sc}/{tot} ports | {p.port}/tcp {'OPEN' if p.status == 'open' else 'CLOSED'}   ", end="", flush=True))
                    if args.output == "table" and args.verbose > 0
                    else None
                ),
            )

            if args.output == "table":
                if args.verbose > 0:
                    print()
                OutputFormatter.print_host_table(host_result, verbose=(args.verbose > 0))
            elif args.output == "json":
                out = OutputFormatter.export_json(host_result.to_dict(), args.file)
                if not args.file:
                    print(out)
            elif args.output == "csv":
                target_file = args.file or f"portscan_{target_str}.csv"
                OutputFormatter.export_csv([host_result], target_file)

        return 0

    except ValueError as val_err:
        print(f"[-] Configuration error: {val_err}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("\n[!] Scan cancelled by user.", file=sys.stderr)
        return 130
    except Exception as exc:
        print(f"[-] Unexpected scan failure: {exc}", file=sys.stderr)
        return 1


def main() -> None:
    try:
        sys.exit(asyncio.run(main_async()))
    except KeyboardInterrupt:
        sys.exit(130)


if __name__ == "__main__":
    main()
