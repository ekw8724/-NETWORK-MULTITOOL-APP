export type ToolId =
  | 'ping'
  | 'traceroute'
  | 'ssh'
  | 'telnet'
  | 'portscan'
  | 'lanscan'
  | 'dns'
  | 'http'
  | 'tls'
  | 'whois'
  | 'wifi'
  | 'mac'
  | 'inventory'
  | 'ipcalc'
  | 'speedtest'
  | 'router'
  | 'diagnostics'
  | 'agentdocs';

export interface ToolMeta {
  id: ToolId;
  name: string;
  category: 'Reachability' | 'Terminal' | 'Discovery' | 'Web & Security' | 'Utilities';
  subtitle: string;
  iconName: string;
}

export interface MtrHopItem {
  hop: number;
  ip: string;
  hostname: string;
  asn: string;
  org: string;
  lossPercent: number;
  currentMs: number;
  bestMs: number;
  avgMs: number;
  worstMs: number;
  recentRtts: number[];
  status: 'ok' | 'warning' | 'error' | 'timeout';
}

export interface DiagnosticFaultBanner {
  detected: boolean;
  hop: number;
  ip: string;
  hostname: string;
  asn: string;
  reason: string;
  lossPercent: number;
  deltaMs: number;
  message: string;
}

export interface MultiResolverResult {
  id: string;
  name: string;
  ip: string;
  latencyMs: number;
  records: Record<string, Array<{ value: string; ttl: number }>>;
}

export interface SubnetAuditHost {
  ip: string;
  mac: string;
  vendor: string;
  hostname: string;
  deviceType?: string;
  latencyMs: number;
  openPorts: Array<{
    port: number;
    service: string;
    isTelnet?: boolean;
    isTls?: boolean;
    isSsh?: boolean;
  }>;
  status: 'online' | 'filtered';
}

export interface FullStackHealthReport {
  target: string;
  overallStatus: 'healthy' | 'degraded' | 'critical';
  score: number;
  timestamp: string;
  stages: {
    dns?: { name: string; status: 'pass' | 'fail' | 'warn'; latencyMs: number; ip?: string; details: string };
    icmp?: { name: string; status: 'pass' | 'fail' | 'warn'; latencyMs: number; lossPercent: number; details: string };
    tcp?: { name: string; status: 'pass' | 'fail' | 'warn'; openPorts: number[]; closedPorts: number[]; latencyMs: number; details: string };
    tls?: { name: string; status: 'pass' | 'fail' | 'warn'; protocol?: string; cipher?: string; issuer?: string; daysRemaining?: number; details: string };
  };
  rootCauseSummary: string;
}

export type ProbeDataSource = 'live' | 'fallback' | 'offline';

export interface PingSample {
  seq: number;
  timeMs: number;
  status: 'ok' | 'timeout' | 'error';
  bytes: number;
  ttl: number;
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface PingResult {
  host: string;
  ip: string;
  sent: number;
  received: number;
  lossPercent: number;
  minMs: number;
  maxMs: number;
  avgMs: number;
  samples: PingSample[];
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface TracerouteHop {
  hop: number;
  ip: string;
  hostname?: string;
  timeMs: number;
  asNumber?: string;
  location?: string;
  status: 'ok' | 'timeout';
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface PortStatus {
  port: number;
  service?: string;
  status: 'open' | 'closed' | 'filtered';
  latencyMs: number;
  banner?: string;
  source?: ProbeDataSource;
}

export interface DnsRecordResult {
  host: string;
  type: string;
  resolver: string;
  elapsedMs: number;
  records: any[];
  error?: string;
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface TlsCertResult {
  host: string;
  port: number;
  authorized: boolean;
  authorizationError: string | null;
  protocol: string;
  cipher: string;
  subject: Record<string, string>;
  issuer: Record<string, string>;
  validFrom: string;
  validTo: string;
  daysRemaining: number;
  fingerprint: string;
  fingerprint256: string;
  serialNumber: string;
  subjectAltNames?: string;
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface HttpCheckResult {
  url: string;
  finalUrl: string;
  status: number;
  statusText: string;
  ttfbMs: number;
  headers: Record<string, string>;
  source?: ProbeDataSource;
  statusNote?: string;
}

export interface SpeedTestMetrics {
  downloadMbps: number;
  uploadMbps: number;
  latencyMs: number;
  jitterMs: number;
  stage: 'idle' | 'ping' | 'download' | 'upload' | 'complete';
  progress: number;
  samples: number[];
  server: string;
  clientIp: string;
}

export interface WifiNetwork {
  ssid: string;
  bssid: string;
  signalDbm: number;
  channel: number;
  band: '2.4 GHz' | '5 GHz' | '6 GHz';
  security: string;
  linkSpeedMbps: number;
  frequency: number;
  channelWidthMhz?: number;
  standard?: '802.11ax (Wi-Fi 6)' | '802.11ac (Wi-Fi 5)' | '802.11n (Wi-Fi 4)';
  clientsCount?: number;
  signalQualityPercent?: number;
  vendor?: string;
  isConnected?: boolean;
}

export interface LanDevice {
  ip: string;
  mac: string;
  vendor: string;
  hostname: string;
  status: 'online' | 'offline' | 'idle';
  latencyMs: number;
  openPorts: number[];
  deviceType?: 'router' | 'laptop' | 'smartphone' | 'tv' | 'iot' | 'nas' | 'tablet' | 'gaming' | 'unknown';
  firstSeen?: string;
  lastSeen?: string;
  uptimePercent?: number;
  downtimeMinutes?: number;
  lastDowntimeStart?: string;
  rxSpeedMbps?: number;
  txSpeedMbps?: number;
  currentDownloadKbps?: number;
  currentUploadKbps?: number;
  signalDbm?: number;
  wifiBand?: '2.4 GHz' | '5 GHz' | '6 GHz' | 'Ethernet';
  isIncomingNew?: boolean;
  isAuthorized?: boolean;
  notes?: string;
}

export interface SubnetInfo {
  cidr: string;
  ip: string;
  prefix: number;
  netmask: string;
  wildcard: string;
  networkIp: string;
  broadcastIp: string;
  firstUsable: string;
  lastUsable: string;
  usableHosts: number;
  totalHosts: number;
  binaryMask: string;
  binaryIp: string;
  ipClass: string;
  isPrivate: boolean;
  rfcNotice?: string;
  isPointToPoint?: boolean;
  isHostRoute?: boolean;
  ispGatewayIp?: string;
  ciscoAclRule?: string;
}

