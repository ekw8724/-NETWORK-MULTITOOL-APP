# NetScan CLI — Enterprise Network Discovery & Port Scanner

## Architecture & Design Overview

`netscan_cli.py` is a high-performance, asynchronous CLI network discovery and port auditing tool written in Python 3. It conforms to enterprise security operations standards, combining Layer 2 (ARP), Layer 3 (ICMP Echo), and Layer 4 (TCP Connect & raw TCP SYN) probing.

### Key Components

1. **ScannerEngine (`ScannerEngine`)**:
   - Manages asynchronous event loops with an internal token-bucket `RateLimiter` to throttle outbound packets (default: 250 probes/sec).
   - Enforces configurable concurrency limits (default: 100 concurrent workers) using `asyncio.Semaphore`.
   - Cleans up active socket handles, reader/writer streams, and raw socket descriptors automatically upon completion or `SIGINT`.

2. **Banner Grabber (`BannerGrabber`)**:
   - Safe application layer protocol negotiation for HTTP/1.1 (extracts `Server` header and HTTP status), SSH (grabs SSH identification banner `SSH-2.0-...`), FTP (extracts 220 banner), SMTP (ESMTP banner), and Redis (`PING` / `+PONG`).
   - Uses strict read timeouts to prevent hanging sockets against slow or tar-pitted endpoints.

3. **Packet Parser & Raw Sockets (`PacketParser`)**:
   - Implements RFC 1071 16-bit one's complement Internet Checksum computation.
   - Crafts raw TCP SYN frames with custom pseudo-headers and sequence numbers when operating in SYN scan mode (`-s syn`).

4. **LAN Discovery (`LanDiscovery`)**:
   - Parses CIDR notations (`192.168.1.0/24`, `10.0.0.0/28`) and sweeps target ranges.
   - Extracts hardware MAC addresses from `/proc/net/arp` and maps vendor prefixes.
   - Resolves hostnames via reverse DNS PTR queries.

5. **Output Formatter (`OutputFormatter`)**:
   - High-contrast formatted terminal tables.
   - Programmatic JSON export (`-o json`).
   - Standard CSV export for SIEM or spreadsheet ingestion (`-o csv -f scan.csv`).

---

## Installation & Setup

### Prerequisites
- Python 3.8+ (Standard Library only; zero external dependencies required).
- Linux / macOS / BSD or Windows (with admin rights for raw sockets).

### Execution Permissions & Symlink
```bash
# Make executable
chmod +x /app/applet/netscan_cli.py

# Create system-wide symlink
sudo ln -sf /app/applet/netscan_cli.py /usr/local/bin/netscan
```

---

## CLI Usage & Examples

### 1. Common Port Scan with Banner Grabbing
```bash
netscan -t 127.0.0.1 -p common
```

### 2. Specific Ports with Banner Inspection
```bash
netscan -t 127.0.0.1 -p 22,80,443,3000,8080 -b
```

### 3. Presets (`web`, `db`, `all`, ranges)
```bash
# Scan web servers
netscan -t 127.0.0.1 -p web

# Scan database servers
netscan -t 127.0.0.1 -p db

# Scan custom numeric port range
netscan -t 127.0.0.1 -p 8000-8100
```

### 4. LAN Subnet Discovery (CIDR)
```bash
netscan -t 192.168.1.0/24 -s arp
```

### 5. Exporting Results to JSON or CSV
```bash
# Export to JSON
netscan -t 127.0.0.1 -p web -o json -f scan_results.json

# Export to CSV
netscan -t 127.0.0.1 -p 1-1000 -o csv -f audit.csv
```

### 6. Raw TCP SYN Scan (Requires Root / Sudo)
```bash
# TCP SYN half-open scan (requires CAP_NET_RAW or sudo)
sudo netscan -t 192.168.1.1 -p 22,80,443 -s syn
```
*Note: If run without root privileges, `netscan` gracefully falls back to standard asynchronous TCP Connect mode with an advisory warning.*

---

## Running Automated Tests
```bash
python3 -m unittest discover -s tests -t .
```
All 81 comprehensive unit tests validate rate limiting, raw packet generation, banner decoding, CIDR expansion, and CSV/JSON output formatting.
