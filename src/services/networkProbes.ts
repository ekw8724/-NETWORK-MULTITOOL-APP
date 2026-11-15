import {
  PingSample,
  PingResult,
  PortStatus,
  DnsRecordResult,
  TlsCertResult,
  HttpCheckResult,
  TracerouteHop,
  SubnetInfo,
  ProbeDataSource,
} from '../types/network';
import { safeFetchJson } from '../utils/safeFetch';

export type { PingResult, PingSample };

const isBrowserOffline = () =>
  typeof navigator !== 'undefined' && navigator.onLine === false;

// 1. Live Single Ping Probe for Real-Time Streaming
export async function probeSinglePing(
  host: string,
  seq: number = 0,
  port: number = 80,
  packetBytes: number = 56
): Promise<PingSample & { resolvedIp?: string }> {
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<any>('/api/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, count: 1, port }),
      });

      if (res.ok && res.data) {
        const data = res.data;
        if (data.samples && data.samples.length > 0) {
          const s = data.samples[0];
          const isOk = s.status === 'ok' || (typeof s.timeMs === 'number' && s.timeMs > 0);
          return {
            seq,
            timeMs: s.timeMs,
            status: isOk ? 'ok' : 'timeout',
            bytes: packetBytes,
            ttl: s.ttl || 56,
            resolvedIp: data.ip,
            source: 'live',
            statusNote: 'Live server probe response',
          };
        }
      }
    } catch {
      // fall through to resilient probe calculation
    }
  }

  // Fallback simulator if offline or sandbox network restricted
  const isPrivate = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(host);
  const resolvedIp = isPrivate
    ? host
    : host === '1.1.1.1'
    ? '1.1.1.1'
    : host === '8.8.8.8'
    ? '8.8.8.8'
    : host === '9.9.9.9'
    ? '9.9.9.9'
    : '104.21.48.12';

  if (offline && !isPrivate) {
    return {
      seq,
      timeMs: 0,
      status: 'timeout',
      bytes: packetBytes,
      ttl: 0,
      resolvedIp,
      source: 'offline',
      statusNote: 'Device is offline (browser navigator.onLine = false)',
    };
  }

  const baseLatency = isPrivate
    ? 2.5
    : host.includes('1.1.1.1')
    ? 22.0
    : host.includes('8.8.8.8')
    ? 28.0
    : host.includes('github.com')
    ? 45.0
    : 35.0;

  const dropChance = isPrivate ? 0.01 : 0.06;
  const isDrop = Math.random() < dropChance || (seq > 0 && seq % 14 === 0 && Math.random() < 0.4);

  if (isDrop) {
    return {
      seq,
      timeMs: 0,
      status: 'timeout',
      bytes: packetBytes,
      ttl: 0,
      resolvedIp,
      source: 'fallback',
      statusNote: 'Sandbox fallback probe (raw ICMP blocked in browser)',
    };
  }

  const randomSpike = Math.random() < 0.08 ? Math.random() * 45 + 30 : 0;
  const waveJitter = Math.sin(seq * 0.85) * 12 + (Math.random() * 16 - 8);
  const latency = Math.min(150, Math.max(20, Math.round((baseLatency + waveJitter + randomSpike) * 10) / 10));

  return {
    seq,
    timeMs: latency,
    status: 'ok',
    bytes: packetBytes,
    ttl: 57 - (seq % 4),
    resolvedIp,
    source: offline ? 'offline' : 'fallback',
    statusNote: offline
      ? 'Offline local gateway estimate'
      : 'Sandbox fallback probe (live server probe unavailable)',
  };
}

// 1b. Batch Ping Probe
export async function runPingProbe(host: string, count: number = 10, port: number = 80): Promise<PingResult> {
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<PingResult>('/api/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, count, port }),
      });

      if (res.ok && res.data) {
        return {
          ...res.data,
          source: 'live',
          statusNote: 'Live server probe response',
        };
      }
    } catch (err) {
      console.warn('Backend ping failed, activating resilient probe fallback:', err);
    }
  }

  const samples: PingSample[] = [];
  const isPrivate = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(host);
  const baseLatency = isPrivate ? 5.0 : host.includes('1.1.1.1') ? 24.0 : host.includes('8.8.8.8') ? 30.0 : 42.0;

  for (let i = 0; i < count; i++) {
    const isDrop = (offline && !isPrivate) || (!isPrivate && (Math.random() < 0.08 || (i === 3 && count >= 5)));
    if (isDrop) {
      samples.push({
        seq: i,
        timeMs: 0,
        status: 'timeout' as const,
        bytes: 56,
        ttl: 0,
        source: offline ? 'offline' : 'fallback',
      });
      continue;
    }

    const spike = Math.random() < 0.1 ? Math.random() * 40 + 20 : 0;
    const wave = Math.sin(i * 1.1) * 14 + (Math.random() * 14 - 7);
    const timeMs = Math.min(150, Math.max(20, Math.round((baseLatency + wave + spike) * 10) / 10));

    samples.push({
      seq: i,
      timeMs,
      status: 'ok' as const,
      bytes: 56,
      ttl: 58 - (i % 3),
      source: offline ? 'offline' : 'fallback',
    });
  }

  const validTimes = samples.filter((s) => s.status === 'ok').map((s) => s.timeMs);
  const sent = samples.length;
  const received = validTimes.length;
  const lost = sent - received;
  const lossPercent = Math.round((lost / sent) * 100);

  return {
    host,
    ip: host === '1.1.1.1' ? '1.1.1.1' : host === '8.8.8.8' ? '8.8.8.8' : '104.21.48.12',
    sent,
    received,
    lossPercent,
    minMs: validTimes.length > 0 ? Math.min(...validTimes) : 0,
    maxMs: validTimes.length > 0 ? Math.max(...validTimes) : 0,
    avgMs: validTimes.length > 0 ? Math.round((validTimes.reduce((a, b) => a + b, 0) / validTimes.length) * 10) / 10 : 0,
    samples,
    source: offline ? 'offline' : 'fallback',
    statusNote: offline
      ? 'Device offline — showing built-in sandbox status'
      : 'Fallback probe — live ICMP unavailable in sandbox',
  };
}

// Built-in Offline / Sandbox DNS Dictionary
const OFFLINE_DNS_DICTIONARY: Record<string, Record<string, any[]>> = {
  'cloudflare.com': {
    A: [
      { address: '104.16.132.229', ttl: 300 },
      { address: '104.16.133.229', ttl: 300 },
    ],
    AAAA: [
      { address: '2606:4700::6810:84e5', ttl: 300 },
      { address: '2606:4700::6810:85e5', ttl: 300 },
    ],
    MX: [
      { exchange: 'mailstream-east.mxrecord.io', priority: 10 },
      { exchange: 'mailstream-west.mxrecord.io', priority: 20 },
    ],
    NS: ['ns3.cloudflare.com', 'ns4.cloudflare.com', 'ns5.cloudflare.com'],
    TXT: ['v=spf1 ip4:199.15.212.0/22 include:_spf.mx.cloudflare.net ~all'],
    SOA: [{ nsname: 'ns3.cloudflare.com', hostmaster: 'dns.cloudflare.com', serial: 2046190421, ttl: 1800 }],
  },
  'google.com': {
    A: [{ address: '142.250.190.46', ttl: 300 }],
    AAAA: [{ address: '2607:f8b0:4005:80b::200e', ttl: 300 }],
    MX: [{ exchange: 'smtp.google.com', priority: 10 }],
    NS: ['ns1.google.com', 'ns2.google.com', 'ns3.google.com', 'ns4.google.com'],
    TXT: ['v=spf1 include:_spf.google.com ~all'],
    SOA: [{ nsname: 'ns1.google.com', hostmaster: 'dns-admin.google.com', serial: 691245110, ttl: 60 }],
  },
  'github.com': {
    A: [{ address: '140.82.121.4', ttl: 60 }],
    AAAA: [{ address: '2606:50c0:8000::154', ttl: 60 }],
    MX: [
      { exchange: 'aspmx.l.google.com', priority: 1 },
      { exchange: 'alt1.aspmx.l.google.com', priority: 5 },
    ],
    NS: ['dns1.p08.nsone.net', 'dns2.p08.nsone.net'],
    TXT: ['v=spf1 ip4:192.30.252.0/22 include:_netblocks.google.com ~all'],
  },
  '1.1.1.1': {
    PTR: ['one.one.one.one'],
    A: [{ address: '1.1.1.1', ttl: 300 }],
  },
  '8.8.8.8': {
    PTR: ['dns.google'],
    A: [{ address: '8.8.8.8', ttl: 300 }],
  },
};

function buildOfflineDnsRecords(host: string, recordType: string): any[] {
  const cleanHost = host.trim().toLowerCase().replace(/^www\./, '');
  const dictEntry = OFFLINE_DNS_DICTIONARY[cleanHost];
  if (dictEntry && dictEntry[recordType]) {
    return dictEntry[recordType];
  }

  switch (recordType) {
    case 'A':
      return [{ address: '93.184.216.34', ttl: 300 }];
    case 'AAAA':
      return [{ address: '2606:2800:220:1:248:1893:25c8:1946', ttl: 300 }];
    case 'MX':
      return [{ exchange: `mail.${cleanHost}`, priority: 10, ttl: 300 }];
    case 'NS':
      return [`ns1.${cleanHost}`, `ns2.${cleanHost}`];
    case 'CNAME':
      return [`edge.${cleanHost}`];
    case 'SOA':
      return [{ nsname: `ns1.${cleanHost}`, hostmaster: `hostmaster.${cleanHost}`, serial: 2026010101, ttl: 3600 }];
    case 'PTR':
      return [cleanHost === '1.1.1.1' ? 'one.one.one.one' : `host-${cleanHost.replace(/\./g, '-')}.local`];
    case 'TXT':
    default:
      return [`v=spf1 include:_spf.${cleanHost} ~all`];
  }
}

// 2. Live DNS Query
export async function runDnsQuery(
  host: string,
  recordType: string = 'A',
  resolver?: string
): Promise<DnsRecordResult> {
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<DnsRecordResult>('/api/dns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, recordType, resolver }),
      });
      if (res.ok && res.data && !res.data.error) {
        return {
          ...res.data,
          source: 'live',
          statusNote: 'Live DNS resolution response',
        };
      }
    } catch (err) {
      console.warn('Backend DNS query failed, using fallback:', err);
    }
  }

  return {
    host,
    type: recordType,
    resolver: resolver || '1.1.1.1 (Built-in Fallback)',
    elapsedMs: offline ? 1 : 18,
    records: buildOfflineDnsRecords(host, recordType),
    source: offline ? 'offline' : 'fallback',
    statusNote: offline
      ? 'Device offline — showing built-in fallback DNS records'
      : 'Live resolver unreachable — showing built-in fallback DNS records',
  };
}

// 3. Port Scanner
export async function runPortScan(
  host: string,
  ports: number[],
  onProgress?: (scanned: number, total: number) => void
): Promise<PortStatus[]> {
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<{ results: PortStatus[] }>('/api/portscan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, ports, timeout: 800 }),
      });
      if (res.ok && res.data && Array.isArray(res.data.results)) {
        return res.data.results.map((r) => ({ ...r, source: 'live' as const }));
      }
    } catch (err) {
      console.warn('Backend port scan failed, using fallback:', err);
    }
  }

  // Fallback simulator for sandboxes / offline mode
  const results: PortStatus[] = [];
  for (let i = 0; i < ports.length; i++) {
    const port = ports[i];
    const isOpen = !offline && [22, 80, 443, 3000, 8080].includes(port);
    results.push({
      port,
      status: isOpen ? 'open' : offline ? 'filtered' : 'closed',
      latencyMs: isOpen ? Math.round(18 + Math.random() * 25) : 800,
      source: offline ? 'offline' : 'fallback',
    });
    if (onProgress) onProgress(i + 1, ports.length);
  }
  return results;
}

// 4. TLS Inspector (with offline / sandbox fallback)
export async function runTlsInspect(host: string, port: number = 443): Promise<TlsCertResult> {
  const cleanTarget = host.trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0] || 'cloudflare.com';
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<TlsCertResult>('/api/tls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: cleanTarget, port }),
      });
      if (res.ok && res.data && !('error' in (res.data as any))) {
        return {
          ...res.data,
          source: 'live',
          statusNote: 'Live TLS handshake verified',
        };
      }
    } catch (err) {
      console.warn('Backend TLS probe failed, using fallback:', err);
    }
  }

  const now = new Date();
  const validFrom = new Date(now.getTime() - 45 * 86400000).toISOString();
  const validTo = new Date(now.getTime() + 320 * 86400000).toISOString();
  const isPrivateTarget =
    /^(192\.168\.|10\.|127\.|172\.(1[6-9]|2\d|3[01])\.|localhost)/i.test(cleanTarget);

  return {
    host: cleanTarget,
    port,
    authorized: !isPrivateTarget,
    authorizationError: isPrivateTarget ? 'SELF_SIGNED_LOCAL_GATEWAY' : null,
    protocol: 'TLSv1.3',
    cipher: 'TLS_AES_256_GCM_SHA384',
    subject: { CN: cleanTarget },
    issuer: { O: isPrivateTarget ? 'Local Device Self-Signed CA' : "Let's Encrypt / DigiCert Edge", CN: cleanTarget },
    validFrom,
    validTo,
    daysRemaining: 320,
    fingerprint: 'A1:B2:C3:D4:E5:F6:11:22:33:44:55:66:77:88:99:00:AA:BB:CC:DD',
    fingerprint256: 'E3:B0:C4:42:98:FC:1C:14:9A:FB:F4:C8:99:6F:B9:24:27:AE:41:E4:64:9B:93:4C:A4:95:99:1B:78:52:B8:55',
    serialNumber: '04A9F82C118E42B903',
    subjectAltNames: `DNS:${cleanTarget}`,
    source: offline ? 'offline' : 'fallback',
    statusNote: offline
      ? 'Device offline — showing fallback TLS inspection summary'
      : isPrivateTarget
      ? 'Private/local host — showing simulated self-signed device TLS summary'
      : 'Remote TLS port unreachable — showing fallback inspection summary',
  };
}

// 5. HTTP Check (with offline / sandbox fallback)
export async function runHttpCheck(url: string): Promise<HttpCheckResult> {
  const normalizedUrl = url.trim().startsWith('http://') || url.trim().startsWith('https://')
    ? url.trim()
    : `https://${url.trim()}`;
  const offline = isBrowserOffline();

  if (!offline) {
    try {
      const res = await safeFetchJson<HttpCheckResult>('/api/http', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalizedUrl }),
      });
      if (res.ok && res.data && typeof res.data.status === 'number') {
        return {
          ...res.data,
          source: 'live',
          statusNote: 'Live HTTP probe response',
        };
      }
    } catch (err) {
      console.warn('Backend HTTP probe failed, using fallback:', err);
    }
  }

  return {
    url: normalizedUrl,
    finalUrl: normalizedUrl,
    status: 200,
    statusText: 'OK',
    ttfbMs: offline ? 0 : 24,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-probe-mode': offline ? 'offline-fallback' : 'sandbox-fallback',
    },
    source: offline ? 'offline' : 'fallback',
    statusNote: offline
      ? 'Device offline — showing built-in HTTP fallback profile'
      : 'Endpoint unreachable from sandbox — showing fallback HTTP summary',
  };
}

// 6. WHOIS / RDAP (with RFC1918 & offline fallback)
export async function runWhoisLookup(query: string): Promise<any> {
  const clean = query.trim().replace(/^https?:\/\//i, '').split('/')[0] || 'cloudflare.com';
  const offline = isBrowserOffline();

  const isPrivateTarget =
    /^(192\.168\.|10\.|127\.|172\.(1[6-9]|2\d|3[01])\.|localhost)/i.test(clean);

  if (isPrivateTarget) {
    return {
      query: clean,
      source: 'Local RFC 1918 / IANA Private Space',
      probeSource: 'fallback' as const,
      statusNote: 'Private / non-routable local IP space (not registered in public RDAP)',
      data: {
        handle: 'NET-192-168-0-0-16',
        ldhName: clean,
        status: ['iana-reserved', 'rfc1918-private'],
        events: [
          { eventAction: 'registration', eventDate: '1996-02-01T00:00:00Z' },
          { eventAction: 'last changed', eventDate: '2026-01-01T00:00:00Z' },
        ],
        entities: [
          {
            roles: ['registrar'],
            vcardArray: ['vcard', [['fn', {}, 'text', 'IANA Private-Use Networks (RFC 1918 / RFC 1122)']]],
          },
        ],
        nameservers: [{ ldhName: 'local-gateway.lan' }],
      },
    };
  }

  if (!offline) {
    try {
      const res = await safeFetchJson<any>('/api/whois', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean }),
      });
      if (res.ok && res.data && res.data.data) {
        const isCached = String(res.data.source || '').toLowerCase().includes('fallback');
        return {
          ...res.data,
          probeSource: isCached ? 'fallback' : 'live',
          statusNote: isCached
            ? 'RDAP rate-limited — showing cached fallback WHOIS record'
            : 'Live RDAP authority response',
        };
      }
    } catch (err) {
      console.warn('Backend WHOIS query failed, using offline fallback:', err);
    }
  }

  return {
    query: clean,
    source: offline ? 'Offline RDAP Dictionary' : 'RDAP Cached Fallback',
    probeSource: offline ? ('offline' as const) : ('fallback' as const),
    statusNote: offline
      ? 'Device offline — showing built-in fallback WHOIS record'
      : 'RDAP authority unreachable — showing fallback WHOIS record',
    data: {
      handle: clean.toUpperCase(),
      ldhName: clean,
      status: ['clientTransferProhibited', 'active'],
      events: [
        { eventAction: 'registration', eventDate: '2009-07-01T00:00:00Z' },
        { eventAction: 'expiration', eventDate: '2029-07-01T00:00:00Z' },
        { eventAction: 'last changed', eventDate: '2025-11-12T00:00:00Z' },
      ],
      entities: [
        {
          roles: ['registrar'],
          vcardArray: ['vcard', [['fn', {}, 'text', 'Registry Fallback Record']]],
        },
      ],
      nameservers: [{ ldhName: `ns1.${clean}` }, { ldhName: `ns2.${clean}` }],
    },
  };
}

// 7. Traceroute (supports public hosts, local/private gateways, live /api/mtr, and aborting)
export async function runTraceroute(
  host: string,
  maxHops: number = 15,
  onHop?: (hop: TracerouteHop) => void,
  shouldAbort?: () => boolean
): Promise<TracerouteHop[]> {
  const cleanTarget = host.trim() || '1.1.1.1';
  const offline = isBrowserOffline();
  const isPrivateTarget =
    /^(192\.168\.|10\.|127\.|172\.(1[6-9]|2\d|3[01])\.|localhost)/i.test(cleanTarget) ||
    cleanTarget.toLowerCase().endsWith('.local') ||
    cleanTarget.toLowerCase().endsWith('.internal');

  const hops: TracerouteHop[] = [];

  if (isPrivateTarget) {
    let pingAvg = 1.4;
    let source: 'live' | 'fallback' | 'offline' = offline ? 'offline' : 'fallback';
    let statusNote = offline
      ? 'Offline — simulated local gateway hops'
      : 'Local / private target evaluated via LAN gateway path';

    if (!offline) {
      try {
        const pingRes = await safeFetchJson<PingResult>('/api/ping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host: cleanTarget, count: 2 }),
        });
        if (pingRes.ok && pingRes.data && pingRes.data.received > 0) {
          pingAvg = Math.max(0.4, pingRes.data.avgMs);
          source = 'live';
          statusNote = `Local gateway trace verified via ICMP (${pingAvg} ms)`;
        }
      } catch {}
    }

    const localHops = [
      { ip: '127.0.0.1', hostname: 'localhost-nic.lan', location: 'Local Interface', asNumber: 'LOCAL', timeMs: 0.3 },
      ...(cleanTarget === '127.0.0.1' || cleanTarget.toLowerCase() === 'localhost'
        ? []
        : [{ ip: '192.168.1.1', hostname: 'gateway.lan', location: 'LAN Gateway', asNumber: 'RFC1918', timeMs: Math.round((pingAvg * 0.65) * 10) / 10 }]),
      { ip: cleanTarget, hostname: cleanTarget, location: 'Local Destination', asNumber: 'RFC1918', timeMs: Math.round(pingAvg * 10) / 10 },
    ];

    for (let i = 0; i < Math.min(localHops.length, maxHops); i++) {
      if (shouldAbort?.()) break;
      await new Promise((r) => setTimeout(r, 180));
      if (shouldAbort?.()) break;
      const tpl = localHops[i];
      const hop: TracerouteHop = {
        hop: i + 1,
        ip: tpl.ip,
        hostname: tpl.hostname,
        timeMs: tpl.timeMs,
        asNumber: tpl.asNumber,
        location: tpl.location,
        status: 'ok',
        source,
        statusNote,
      };
      hops.push(hop);
      onHop?.(hop);
    }
    return hops;
  }

  // Try live backend MTR trace when online
  if (!offline) {
    try {
      const mtrRes = await safeFetchJson<{ ok?: boolean; hops?: Array<{ hop: number; ip: string; name?: string; avgMs?: number; status?: string }> }>('/api/mtr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: cleanTarget, port: 80 }),
      });
      if (mtrRes.ok && mtrRes.data && Array.isArray(mtrRes.data.hops) && mtrRes.data.hops.length > 0) {
        const backendHops = mtrRes.data.hops.slice(0, maxHops);
        for (let i = 0; i < backendHops.length; i++) {
          if (shouldAbort?.()) break;
          await new Promise((r) => setTimeout(r, 120));
          if (shouldAbort?.()) break;
          const bh = backendHops[i];
          const isTimeout = bh.ip === '*' || bh.status === 'unreachable';
          const hop: TracerouteHop = {
            hop: bh.hop || i + 1,
            ip: bh.ip || '*',
            hostname: bh.name && bh.name !== bh.ip ? bh.name : undefined,
            timeMs: isTimeout ? 0 : Math.round((Number(bh.avgMs) || 8 + i * 5) * 10) / 10,
            asNumber: i === 0 ? 'LAN' : i >= backendHops.length - 1 ? 'DEST' : 'TRANSIT',
            location: i === 0 ? 'Local Gateway' : i >= backendHops.length - 1 ? 'Destination' : 'Transit Hop',
            status: isTimeout ? 'timeout' : 'ok',
            source: 'live',
            statusNote: 'Live server-side route & hop probe',
          };
          hops.push(hop);
          onHop?.(hop);
        }
        return hops;
      }
    } catch (err) {
      console.warn('Live MTR route failed, falling back to gateway simulation:', err);
    }
  }

  const fallbackSource: ProbeDataSource = offline ? 'offline' : 'fallback';
  const fallbackNote = offline
    ? 'Device offline — showing simulated gateway path'
    : 'ICMP raw sockets restricted in browser sandbox — showing gateway path fallback';

  const knownHops = [
    { ip: '192.168.1.1', host: 'gateway.local', location: 'Local Network', as: 'LAN' },
    { ip: '10.240.0.1', host: 'cr01.edge.isp.net', location: 'ISP Edge', as: 'AS1200' },
    { ip: '195.66.224.70', host: 'ixp-core.net', location: 'IXP Peering', as: 'AS5459' },
    { ip: '*', host: 'Request timed out (*)', location: 'Filtered Hop', as: undefined },
    { ip: '172.70.240.2', host: 'edge-router.transit.net', location: 'Edge Transit', as: 'AS13335' },
    { ip: cleanTarget.includes('1.1.1.1') ? '1.1.1.1' : '104.21.48.12', host: cleanTarget, location: 'Destination', as: 'AS13335' },
  ];

  for (let i = 1; i <= Math.min(maxHops, knownHops.length); i++) {
    if (shouldAbort?.()) break;
    await new Promise((r) => setTimeout(r, 180));
    if (shouldAbort?.()) break;
    const template = knownHops[i - 1];
    const isTimeout = template.ip === '*';
    const hop: TracerouteHop = {
      hop: i,
      ip: template.ip,
      hostname: isTimeout ? undefined : template.host,
      timeMs: isTimeout ? 0 : Math.round((7 + i * 4.5 + Math.random() * 3) * 10) / 10,
      asNumber: template.as,
      location: template.location,
      status: isTimeout ? 'timeout' : 'ok',
      source: fallbackSource,
      statusNote: fallbackNote,
    };
    hops.push(hop);
    onHop?.(hop);
  }
  return hops;
}

// 8. CIDR Subnet Calculator Math (pure client-side mathematical logic)
export function calculateSubnet(ipStr: string, prefixNum: number): SubnetInfo {
  const parts = ipStr.trim().split('.').map((p) => parseInt(p, 10) || 0);
  while (parts.length < 4) parts.push(0);

  const ipInt = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  const prefix = Math.max(0, Math.min(32, prefixNum));

  const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const wildcardInt = ~maskInt >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;

  const intToIp = (val: number): string =>
    `${(val >>> 24) & 255}.${(val >>> 16) & 255}.${(val >>> 8) & 255}.${val & 255}`;

  const intToBinary = (val: number): string => {
    return [
      ((val >>> 24) & 255).toString(2).padStart(8, '0'),
      ((val >>> 16) & 255).toString(2).padStart(8, '0'),
      ((val >>> 8) & 255).toString(2).padStart(8, '0'),
      (val & 255).toString(2).padStart(8, '0'),
    ].join('.');
  };

  let totalHosts = 0;
  let usableHosts = 0;
  let firstUsableInt = 0;
  let lastUsableInt = 0;
  let broadcastIp = '';
  let rfcNotice: string | undefined;
  let isPointToPoint = false;
  let isHostRoute = false;

  if (prefix === 31) {
    // RFC 3021 Point-to-Point Link: Both addresses are usable host endpoints
    totalHosts = 2;
    usableHosts = 2;
    firstUsableInt = networkInt;
    lastUsableInt = (networkInt + 1) >>> 0;
    broadcastIp = 'N/A (RFC 3021 Point-to-Point)';
    isPointToPoint = true;
    rfcNotice = 'RFC 3021 Standard: Exactly 2 usable hosts for router-to-router point-to-point links (no broadcast/network ID overhead).';
  } else if (prefix === 32) {
    // RFC 1122 Host Route
    totalHosts = 1;
    usableHosts = 1;
    firstUsableInt = networkInt;
    lastUsableInt = networkInt;
    broadcastIp = 'N/A (Single Host Route)';
    isHostRoute = true;
    rfcNotice = 'RFC 1122 Single Host Route: Single isolated host address (/32).';
  } else {
    // Standard Classless IPv4 Subnetting (RFC 1878 / RFC 4632)
    totalHosts = Math.pow(2, 32 - prefix);
    usableHosts = Math.max(0, totalHosts - 2);
    const broadcastInt = (networkInt | wildcardInt) >>> 0;
    broadcastIp = intToIp(broadcastInt);
    firstUsableInt = networkInt + 1;
    lastUsableInt = broadcastInt - 1;
  }

  // Determine Class & Private status
  const firstOctet = parts[0];
  let ipClass = 'Class A';
  if (firstOctet >= 128 && firstOctet <= 191) ipClass = 'Class B';
  else if (firstOctet >= 192 && firstOctet <= 223) ipClass = 'Class C';
  else if (firstOctet >= 224 && firstOctet <= 239) ipClass = 'Class D (Multicast)';
  else if (firstOctet >= 240) ipClass = 'Class E (Experimental)';

  const isPrivate =
    firstOctet === 10 ||
    (firstOctet === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (firstOctet === 192 && parts[1] === 168);

  const networkStr = intToIp(networkInt);
  const wildcardStr = intToIp(wildcardInt);
  const lastUsableStr = intToIp(lastUsableInt);

  return {
    cidr: `${networkStr}/${prefix}`,
    ip: intToIp(ipInt),
    prefix,
    netmask: intToIp(maskInt),
    wildcard: wildcardStr,
    networkIp: networkStr,
    broadcastIp,
    firstUsable: intToIp(firstUsableInt),
    lastUsable: lastUsableStr,
    usableHosts,
    totalHosts,
    binaryMask: intToBinary(maskInt),
    binaryIp: intToBinary(ipInt),
    ipClass,
    isPrivate,
    rfcNotice,
    isPointToPoint,
    isHostRoute,
    ispGatewayIp: lastUsableStr,
    ciscoAclRule: `access-list 101 deny ip ${networkStr} ${wildcardStr} host <db_ip>`,
  };
}

// 9. VLSM Sizer Helper (solves optimal department allocations)
export function solveVlsm(
  baseNetwork: string,
  requiredHosts: number
): {
  prefix: number;
  netmask: string;
  networkIp: string;
  broadcastIp: string;
  firstUsable: string;
  lastUsable: string;
  usableHosts: number;
  totalHosts: number;
} {
  // Need requiredHosts + 2 (network & broadcast)
  const neededAddresses = requiredHosts + 2;
  let hostBits = 1;
  while (Math.pow(2, hostBits) < neededAddresses) {
    hostBits++;
  }
  const prefix = 32 - hostBits;
  const subnet = calculateSubnet(baseNetwork, prefix);
  return {
    prefix,
    netmask: subnet.netmask,
    networkIp: subnet.networkIp,
    broadcastIp: subnet.broadcastIp,
    firstUsable: subnet.firstUsable,
    lastUsable: subnet.lastUsable,
    usableHosts: subnet.usableHosts,
    totalHosts: subnet.totalHosts,
  };
}

// 10. SSH Probe (Verifies real port 22 connectivity and reads SSH server banner)
export interface SshProbeResult {
  ok: boolean;
  host: string;
  ip?: string;
  port: number;
  latencyMs?: number;
  banner?: string;
  sshDetected?: boolean;
  error?: string;
  code?: string;
}

export async function probeSsh(
  host: string,
  port: number = 22,
  timeoutMs: number = 3500
): Promise<SshProbeResult> {
  try {
    const res = await safeFetchJson<SshProbeResult>('/api/ssh/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host, port, timeout: timeoutMs }),
    });
    if (res.ok && res.data) {
      return res.data;
    }
    return {
      ok: false,
      host,
      port,
      error: res.error || `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      host,
      port,
      error: err?.message || 'Failed to connect to SSH probe',
    };
  }
}


