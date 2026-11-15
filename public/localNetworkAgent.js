#!/usr/bin/env node
/**
 * NetToolkit Local Network & 802.11 Airwave Scanner Agent
 * Zero-dependency Node.js bridge for physical Wi-Fi radio scanning, ARP discovery & TCP probes.
 */

const http = require('http');
const { exec } = require('child_process');
const os = require('os');

// Standard local agent port
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 8765;
// Optional target NetToolkit cloud URL to auto-sync reports
const INGEST_URL = process.env.INGEST_URL || process.argv.find(a => a.startsWith('--ingest='))?.split('=')[1] || null;

// Execute OS-level wireless scan commands
function scanWifiNetworks() {
  return new Promise((resolve) => {
    const platform = os.platform();

    if (platform === 'win32') {
      exec('netsh wlan show networks mode=bssid', { timeout: 12000 }, (err, stdout) => {
        if (err) return resolve({ error: 'Wi-Fi adapter disabled or unavailable', networks: [] });
        resolve({ platform: 'windows', networks: parseWindowsNetsh(stdout) });
      });
    } else if (platform === 'darwin') {
      const airportCmd = '/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport -s';
      exec(airportCmd, { timeout: 12000 }, (err, stdout) => {
        if (err) return resolve({ error: 'macOS airport utility failed', networks: [] });
        resolve({ platform: 'macos', networks: parseMacAirport(stdout) });
      });
    } else {
      exec('nmcli -t -f SSID,BSSID,CHAN,SIGNAL,SECURITY dev wifi list', { timeout: 12000 }, (err, stdout) => {
        if (err) {
          // Fallback to iwlist if nmcli is not present
          exec('iwlist scan 2>/dev/null', { timeout: 12000 }, (iwErr, iwOut) => {
            if (iwErr) return resolve({ error: 'nmcli and iwlist unavailable (ensure NetworkManager or wireless-tools is active)', networks: [] });
            resolve({ platform: 'linux', networks: parseLinuxIwlist(iwOut) });
          });
          return;
        }
        resolve({ platform: 'linux', networks: parseLinuxNmcli(stdout) });
      });
    }
  });
}

// Parser for Windows: netsh wlan show networks mode=bssid
function parseWindowsNetsh(output) {
  const networks = [];
  const blocks = output.split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const ssidMatch = block.match(/^SSID\s+\d+\s*:\s*(.*)$/m);
    if (!ssidMatch) continue;

    const ssid = ssidMatch[1].trim() || '<Hidden Network>';
    const authMatch = block.match(/Authentication\s*:\s*(.*)/);
    const security = authMatch ? authMatch[1].trim() : 'Open';

    const bssidRegex = /BSSID\s+\d+\s*:\s*([0-9a-fA-F:]{17})[\s\S]*?Signal\s*:\s*(\d+)%[\s\S]*?Channel\s*:\s*(\d+)/g;
    let match;
    while ((match = bssidRegex.exec(block)) !== null) {
      const signalPct = parseInt(match[2], 10);
      const rssi = Math.round((signalPct / 2) - 100);
      const channel = parseInt(match[3], 10);
      networks.push({
        ssid,
        bssid: match[1].toUpperCase(),
        signal: signalPct,
        rssi,
        signalDbm: rssi,
        signalQualityPercent: signalPct,
        channel,
        band: channel > 14 ? '5 GHz' : '2.4 GHz',
        security
      });
    }
  }
  return networks;
}

// Parser for macOS: airport -s
function parseMacAirport(output) {
  const lines = output.trim().split('\n').slice(1);
  return lines.map(line => {
    const match = line.trim().match(/^(.*?)\s+([0-9a-fA-F:]{17})\s+(-?\d+)\s+(\d+)\S*\s+\S+\s+\S+\s+(.*)$/);
    if (!match) return null;
    const rssi = parseInt(match[3], 10);
    const channel = parseInt(match[4], 10);
    const signalPct = Math.min(100, Math.max(0, 2 * (rssi + 100)));
    return {
      ssid: match[1].trim() || '<Hidden Network>',
      bssid: match[2].toUpperCase(),
      rssi,
      signalDbm: rssi,
      signal: signalPct,
      signalQualityPercent: signalPct,
      channel,
      band: channel > 14 ? '5 GHz' : '2.4 GHz',
      security: match[5].trim()
    };
  }).filter(Boolean);
}

// Parser for Linux: nmcli
function parseLinuxNmcli(output) {
  return output.trim().split('\n').filter(Boolean).map(line => {
    const parts = line.replace(/\\:/g, '::').split(':');
    const signalPct = parseInt(parts[3], 10) || 0;
    const rssi = Math.round((signalPct / 2) - 100);
    const channel = parseInt(parts[2], 10) || 0;
    return {
      ssid: parts[0] || '<Hidden Network>',
      bssid: (parts[1] || '').replace(/::/g, ':').toUpperCase(),
      channel,
      band: channel > 14 ? '5 GHz' : '2.4 GHz',
      signal: signalPct,
      signalQualityPercent: signalPct,
      rssi,
      signalDbm: rssi,
      security: parts[4] || 'Open'
    };
  });
}

// Fallback Parser for Linux: iwlist scan
function parseLinuxIwlist(output) {
  const networks = [];
  const cells = output.split(/Cell \d+ - /);
  for (const cell of cells) {
    const bssidMatch = cell.match(/Address:\s*([0-9a-fA-F:]{17})/);
    const ssidMatch = cell.match(/ESSID:"([^"]*)"/);
    const channelMatch = cell.match(/Channel:?(\d+)/);
    const signalMatch = cell.match(/Signal level=(-\d+|\d+)/);
    if (bssidMatch && ssidMatch) {
      const channel = channelMatch ? parseInt(channelMatch[1], 10) : 1;
      const rssi = signalMatch ? parseInt(signalMatch[1], 10) : -65;
      const signalPct = Math.min(100, Math.max(0, 2 * (rssi + 100)));
      networks.push({
        ssid: ssidMatch[1] || '<Hidden Network>',
        bssid: bssidMatch[1].toUpperCase(),
        channel,
        band: channel > 14 ? '5 GHz' : '2.4 GHz',
        signal: signalPct,
        signalQualityPercent: signalPct,
        rssi,
        signalDbm: rssi,
        security: cell.includes('WPA2') ? 'WPA2' : (cell.includes('WPA') ? 'WPA' : 'Open')
      });
    }
  }
  return networks;
}

// Optional Remote Ingestion to NetToolkit Web App
async function postToIngest(ingestUrl, scanData, arpDevices = []) {
  try {
    const url = new URL(ingestUrl.endsWith('/api/wifi/agent-ingest') ? ingestUrl : `${ingestUrl.replace(/\/$/, '')}/api/wifi/agent-ingest`);
    const payload = JSON.stringify({
      agentName: `LocalNetworkAgent (${os.platform()}-${os.hostname()})`,
      platform: os.platform(),
      timestamp: new Date().toISOString(),
      wifiNetworks: scanData.networks || [],
      devices: arpDevices
    });

    const isHttps = url.protocol === 'https:';
    const client = isHttps ? require('https') : require('http');

    const req = client.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 5000
    });

    req.on('error', (err) => {
      console.warn(`[Sync Warning] Could not push to ${url.origin}: ${err.message}`);
    });
    req.write(payload);
    req.end();
  } catch (err) {
    // Ignore invalid url
  }
}

// Cross-platform Ping Sweep + OS ARP Table Reader (/api/v1/local-devices)
async function scanLocalArpDevices(networkPrefix = '192.168.1') {
  const cleanPrefix = (networkPrefix || '192.168.1').replace(/[^0-9.]/g, '').split('.').slice(0, 3).join('.');
  const platform = os.platform();

  // Wake hosts concurrently in chunks of 40 so ARP cache populates
  const ips = [];
  for (let i = 1; i <= 254; i++) ips.push(`${cleanPrefix}.${i}`);

  const pingHost = (ip) =>
    new Promise((resolve) => {
      const args = platform === 'win32' ? ['-n', '1', '-w', '250', ip] : ['-c', '1', '-W', '1', ip];
      exec(`ping ${args.join(' ')}`, { timeout: 1000 }, () => resolve());
    });

  for (let i = 0; i < ips.length; i += 40) {
    await Promise.all(ips.slice(i, i + 40).map(pingHost));
  }

  return new Promise((resolve) => {
    exec('arp -a', { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) return resolve({ devices: [], error: err?.message || 'ARP query unavailable' });
      const activeDevices = [];
      const seen = new Set();
      for (const line of stdout.split(/\r?\n/)) {
        // Match Windows (`192.168.1.1   aa-bb-cc-dd-ee-ff   dynamic`) or macOS/Linux (`? (192.168.1.1) at aa:bb:cc:dd:ee:ff`)
        const ipMatch = line.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
        const macMatch = line.match(/([0-9a-fA-F]{1,2}[:-]){5}[0-9a-fA-F]{1,2}/);
        if (ipMatch && macMatch && ipMatch[1].startsWith(`${cleanPrefix}.`)) {
          const macNormalized = macMatch[0]
            .split(/[:-]/)
            .map((p) => p.padStart(2, '0'))
            .join(':')
            .toUpperCase();
          if (macNormalized !== 'FF:FF:FF:FF:FF:FF' && !seen.has(ipMatch[1])) {
            seen.add(ipMatch[1]);
            activeDevices.push({
              ip_address: ipMatch[1],
              mac_address: macNormalized,
              status: 'online',
            });
          }
        }
      }
      resolve({ devices: activeDevices });
    });
  });
}

// HTTP Server with full CORS support for browser sandbox access
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control, Pragma, x-api-key');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = parsedUrl.pathname;

  if (pathname === '/health' || pathname === '/') {
    res.writeHead(200);
    return res.end(JSON.stringify({
      status: 'online',
      agent: 'NetToolkit Local Agent',
      os: os.platform(),
      hostname: os.hostname(),
      port: PORT,
      endpoints: ['/health', '/scan', '/wifi', '/api/v1/local-devices', '/arp'],
      timestamp: new Date().toISOString()
    }));
  }

  if (pathname === '/scan' || pathname === '/wifi') {
    const data = await scanWifiNetworks();
    const responsePayload = {
      status: 'success',
      timestamp: new Date().toISOString(),
      agent: 'NetToolkit Local Agent',
      os: os.platform(),
      ...data
    };

    if (INGEST_URL) {
      postToIngest(INGEST_URL, data);
    }

    res.writeHead(200);
    return res.end(JSON.stringify(responsePayload));
  }

  if (pathname === '/api/v1/local-devices' || pathname === '/arp') {
    const prefix = parsedUrl.searchParams.get('network_prefix') || '192.168.1';
    const arpData = await scanLocalArpDevices(prefix);
    res.writeHead(200);
    return res.end(JSON.stringify({
      requested_by: 'enochkwofie',
      network_scanned: `${prefix}.0/24`,
      total_online: arpData.devices.length,
      devices: arpData.devices,
      error: arpData.error || undefined,
    }));
  }

  res.writeHead(404);
  res.end(JSON.stringify({
    error: 'Endpoint not found',
    availableEndpoints: ['/health', '/scan', '/wifi', '/api/v1/local-devices', '/arp'],
  }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('===============================================================');
  console.log(`[+] NetToolkit Local Network Agent active on http://127.0.0.1:${PORT}`);
  console.log(`[+] OS Platform detected: ${os.platform()}`);
  console.log(`[+] Ready endpoints: GET http://127.0.0.1:${PORT}/health | /scan | /api/v1/local-devices`);
  if (INGEST_URL) {
    console.log(`[+] Auto-pushing airwaves to NetToolkit URL: ${INGEST_URL}`);
  }
  console.log('===============================================================\n');
});
