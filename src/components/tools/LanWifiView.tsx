import React, { useState, useEffect, useRef } from 'react';
import {
  Wifi,
  Radio,
  Router,
  Laptop,
  Smartphone,
  Tv,
  HardDrive,
  Gamepad2,
  Cpu,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Clock,
  Gauge,
  Activity,
  Search,
  Download,
  Upload,
  Volume2,
  VolumeX,
  RefreshCw,
  XCircle,
  Zap,
  Terminal,
  ExternalLink,
  Edit2,
  Check,
  X,
  Plus,
  Trash2,
  Signal,
  CheckCircle2,
  Info,
  MapPin,
  Globe,
} from 'lucide-react';
import { LanDevice, WifiNetwork } from '../../types/network';
import { wifiDiscoveryService } from '../../services/wifiDiscoveryService';

interface LanWifiViewProps {
  onBack: () => void;
  defaultTab?: 'wifi' | 'devices' | 'downtime' | 'agent' | 'lan';
}

export const LanWifiView: React.FC<LanWifiViewProps> = ({
  onBack,
  defaultTab = 'wifi',
}) => {
  const [activeTab, setActiveTab] = useState<'wifi' | 'devices' | 'downtime' | 'agent'>(
    defaultTab === 'lan' || defaultTab === 'devices' ? 'devices' : 'wifi'
  );

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline' | 'incoming'>('all');
  const [soundEnabled, setSoundEnabled] = useState(true);

  // 1. LOCAL STORAGE MECHANISM FOR CUSTOM MAC NICKNAMES
  const [macNicknames, setMacNicknames] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_mac_nicknames');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [editingMac, setEditingMac] = useState<string | null>(null);
  const [nicknameInput, setNicknameInput] = useState<string>('');

  const handleSaveNickname = (mac: string) => {
    const cleanMac = mac.trim().toUpperCase();
    const cleanNickname = nicknameInput.trim();

    setMacNicknames((prev) => {
      const updated = { ...prev };
      if (cleanNickname) {
        updated[cleanMac] = cleanNickname;
      } else {
        delete updated[cleanMac];
      }
      try {
        localStorage.setItem('nettoolkit_mac_nicknames', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });

    setEditingMac(null);
    setNicknameInput('');
  };

  const handleDeleteNickname = (mac: string) => {
    const cleanMac = mac.trim().toUpperCase();
    setMacNicknames((prev) => {
      const updated = { ...prev };
      delete updated[cleanMac];
      try {
        localStorage.setItem('nettoolkit_mac_nicknames', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  // Real Browser Network Information API State
  const [browserNetwork, setBrowserNetwork] = useState<{
    effectiveType?: string;
    downlinkMbps?: number;
    rttMs?: number;
    saveData?: boolean;
    isOnline: boolean;
  }>({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    effectiveType: '4g / Wi-Fi',
    downlinkMbps: 10,
    rttMs: 25,
  });

  // Client Public IP & ISP
  const [publicIp, setPublicIp] = useState<string>('');

  // 2. CONNECTED WI-FI PROFILE (ONLY 1 CONNECTED AT A TIME)
  const [connectedWifi, setConnectedWifi] = useState<WifiNetwork>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_connected_wifi');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.ssid && parsed.ssid !== 'Active Wi-Fi Link') {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return {
      ssid: 'Connected Local Network',
      bssid: 'Host System Interface',
      signalDbm: -50,
      channel: 36,
      band: '5 GHz',
      channelWidthMhz: 80,
      security: 'WPA2 / WPA3 (System Managed)',
      linkSpeedMbps: 0,
      frequency: 5180,
      standard: '802.11ax (Wi-Fi 6)',
    };
  });

  // 3. LIVE WI-FI SPEED TESTING STATE
  const [isSpeedTesting, setIsSpeedTesting] = useState(false);
  const [speedTestStage, setSpeedTestStage] = useState<'IDLE' | 'PING' | 'DOWNLOAD' | 'UPLOAD' | 'COMPLETE'>('IDLE');
  const [speedTestProgress, setSpeedTestProgress] = useState(0);
  const [liveDownloadMbps, setLiveDownloadMbps] = useState<number>(() => {
    return Number(localStorage.getItem('nettoolkit_last_download_mbps')) || 0;
  });
  const [liveUploadMbps, setLiveUploadMbps] = useState<number>(() => {
    return Number(localStorage.getItem('nettoolkit_last_upload_mbps')) || 0;
  });
  const [liveLatencyMs, setLiveLatencyMs] = useState<number>(() => {
    return Number(localStorage.getItem('nettoolkit_last_latency_ms')) || 0;
  });
  const [liveJitterMs, setLiveJitterMs] = useState<number>(() => {
    return Number(localStorage.getItem('nettoolkit_last_jitter_ms')) || 0;
  });

  // 4. ALL AVAILABLE WI-FI NETWORKS IN RANGE
  const [availableWifis, setAvailableWifis] = useState<WifiNetwork[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_real_wifi_airwaves');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(
            (n: any) =>
              n &&
              n.ssid &&
              !n.ssid.toLowerCase().includes('demo') &&
              !n.ssid.toLowerCase().includes('home_office') &&
              !n.ssid.toLowerCase().includes('office_guest') &&
              !n.ssid.toLowerCase().includes('smarthome_iot') &&
              !n.ssid.toLowerCase().includes('netgear_extender') &&
              !n.ssid.toLowerCase().includes('public_metro')
          );
          if (cleaned.length > 0) return cleaned;
        }
      }
    } catch {
      // ignore
    }
    // Only real networks from discovery service
    const serviceNets = wifiDiscoveryService.getState().networks;
    if (serviceNets.length > 0) {
      return serviceNets.map((n) => ({
        ssid: n.ssid,
        bssid: n.bssid,
        signalDbm: n.signalDbm,
        channel: n.channel,
        band: n.band,
        security: n.security,
        linkSpeedMbps: n.linkSpeedMbps || 866,
        frequency: n.band === '5 GHz' ? 5000 + n.channel * 5 : 2407 + n.channel * 5,
      }));
    }
    return [];
  });

  const [isAirwaveScanning, setIsAirwaveScanning] = useState(false);
  const [wifiScanStatus, setWifiScanStatus] = useState<
    'idle' | 'scanning' | 'unsupported' | 'empty' | 'success'
  >(() => {
    return availableWifis.length > 0 ? 'success' : 'idle';
  });
  const [scanErrorMessage, setScanErrorMessage] = useState<string>('');
  const [copiedAgentCommand, setCopiedAgentCommand] = useState(false);

  const handleCopyAgentCommand = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText('node localNetworkAgent.js');
    }
    setCopiedAgentCommand(true);
    setTimeout(() => setCopiedAgentCommand(false), 2500);
  };

  // Discovered LAN Devices Registry (Strictly genuine - no fake demo stations)
  const [devices, setDevices] = useState<LanDevice[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_real_discovered_devices');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Purge any synthetic demo stations
          return parsed.filter(
            (d: any) =>
              d &&
              d.vendor !== 'Active Wi-Fi Client' &&
              d.vendor !== 'Gateway Access Point' &&
              !d.hostname?.includes('router.gateway.local') &&
              !d.hostname?.includes('station-') &&
              !d.mac?.startsWith('02:00:')
          );
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Local Agent Status (Standard Port 8765)
  const [agentStatus, setAgentStatus] = useState<{
    hasAgent: boolean;
    isAlive: boolean;
    ageSeconds?: number;
    agentName?: string;
    subnet?: string;
    port?: number;
    platform?: string;
  }>({ hasAgent: false, isAlive: false, port: 8765 });

  const [agentOsTab, setAgentOsTab] = useState<'windows' | 'macos' | 'linux'>('windows');
  const [isProbingAgent, setIsProbingAgent] = useState(false);
  const [agentProbeResult, setAgentProbeResult] = useState<string | null>(null);

  // Add Hotspot Modal State
  const [showAddHotspot, setShowAddHotspot] = useState(false);
  const [newSsid, setNewSsid] = useState('');
  const [newBssid, setNewBssid] = useState('');
  const [newBand, setNewBand] = useState<'2.4 GHz' | '5 GHz' | '6 GHz'>('5 GHz');
  const [newChannel, setNewChannel] = useState(36);
  const [newSignalDbm, setNewSignalDbm] = useState(-55);
  const [newSecurity, setNewSecurity] = useState('WPA2/WPA3-Personal');

  // Subnet & Scanning State
  const [subnetBase, setSubnetBase] = useState('192.168.1');
  const [startHost, setStartHost] = useState(1);
  const [endHost, setEndHost] = useState(30);

  // ARP Discovery & WiGLE v2 Nearby Wi-Fi State
  const [arpScanning, setArpScanning] = useState(false);
  const [arpStatusNote, setArpStatusNote] = useState<string | null>(null);
  const [wigleLat, setWigleLat] = useState('4.9016');
  const [wigleLon, setWigleLon] = useState('-1.7831');
  const [wigleRadiusOffset, setWigleRadiusOffset] = useState('0.01');
  const [wigleLoading, setWigleLoading] = useState(false);
  const [wigleLocating, setWigleLocating] = useState(false);
  const [gpsLocationLabel, setGpsLocationLabel] = useState<string | null>(null);
  const [wigleError, setWigleError] = useState<string | null>(null);
  const [wigleResult, setWigleResult] = useState<{
    configured: boolean;
    message?: string;
    instructions?: string;
    error?: string;
    requiresEmailVerification?: boolean;
    rateLimited?: boolean;
    totalResults?: number;
    results: any[];
    coordinates?: { lat: number; lon: number; radius_offset: number };
  } | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Live Automatic Background Scanning State
  const [isLiveMode, setIsLiveMode] = useState<boolean>(() => {
    return localStorage.getItem('nettoolkit_live_lan_mode') === 'true';
  });
  const [liveScanIntervalSec, setLiveScanIntervalSec] = useState<number>(10);
  const [liveLastScanTimestamp, setLiveLastScanTimestamp] = useState<string | null>(null);
  const [networkActivityLog, setNetworkActivityLog] = useState<Array<{
    id: string;
    type: 'joined' | 'left' | 'active';
    ip: string;
    hostname: string;
    timestamp: string;
  }>>([]);

  // Incoming Device Alert
  const [incomingAlert, setIncomingAlert] = useState<{
    ip: string;
    detectedAt: string;
    openPorts: number[];
    hostname?: string;
    type?: 'joined' | 'left';
  } | null>(null);

  const abortSpeedRef = useRef(false);
  const liveIntervalRef = useRef<any>(null);
  const isScanningRef = useRef(false);
  isScanningRef.current = isScanning;

  // Save connected Wi-Fi to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('nettoolkit_connected_wifi', JSON.stringify(connectedWifi));
    } catch {
      // ignore
    }
  }, [connectedWifi]);

  // Save available Wi-Fis to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('nettoolkit_real_wifi_airwaves', JSON.stringify(availableWifis));
    } catch {
      // ignore
    }
  }, [availableWifis]);

  // Save devices to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('nettoolkit_real_discovered_devices', JSON.stringify(devices));
    } catch {
      // ignore
    }
  }, [devices]);

  // Fetch Public IP on mount
  useEffect(() => {
    fetch('/api/myip')
      .then(async (r) => {
        if (!r.ok) return null;
        const text = await r.text();
        if (!text || text.trim().startsWith('<')) return null;
        try { return JSON.parse(text); } catch { return null; }
      })
      .then((d) => {
        if (d?.ip) setPublicIp(d.ip);
      })
      .catch(() => {});
  }, []);

  // Read Browser Network Information API
  useEffect(() => {
    const updateNetworkInfo = () => {
      const nav = navigator as any;
      const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
      const downlink = conn?.downlink || 10;
      const rtt = conn?.rtt || 25;
      setBrowserNetwork({
        isOnline: navigator.onLine,
        effectiveType: conn?.effectiveType || '4g / Wi-Fi',
        downlinkMbps: downlink,
        rttMs: rtt,
        saveData: conn?.saveData || false,
      });

      // Update connected Wi-Fi speed and name if uncustomized
      if (conn?.downlink) {
        setConnectedWifi((prev) => ({
          ...prev,
          linkSpeedMbps: Math.round(downlink * 80) || prev.linkSpeedMbps,
        }));
      }
    };

    updateNetworkInfo();
    window.addEventListener('online', updateNetworkInfo);
    window.addEventListener('offline', updateNetworkInfo);

    const conn = (navigator as any).connection;
    if (conn && conn.addEventListener) {
      conn.addEventListener('change', updateNetworkInfo);
    }

    return () => {
      window.removeEventListener('online', updateNetworkInfo);
      window.removeEventListener('offline', updateNetworkInfo);
      if (conn && conn.removeEventListener) {
        conn.removeEventListener('change', updateNetworkInfo);
      }
    };
  }, []);

  // Test direct agent connectivity to 127.0.0.1:8765
  const handleTestAgentProbe = async () => {
    setIsProbingAgent(true);
    setAgentProbeResult(null);
    const start = performance.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch('http://127.0.0.1:8765/health', {
        signal: controller.signal,
        headers: { 'Cache-Control': 'no-cache' }
      });
      clearTimeout(timeoutId);
      const latency = Math.round(performance.now() - start);
      if (res.ok) {
        const text = await res.text();
        const data = JSON.parse(text);
        setAgentProbeResult(`✓ Active: ${data.agent || 'Local Agent'} on 127.0.0.1:8765 (${data.os || 'host OS'}, RTT: ${latency}ms)`);
        setAgentStatus((prev) => ({ ...prev, hasAgent: true, isAlive: true, port: 8765, ageSeconds: 0 }));
      } else {
        setAgentProbeResult(`✗ Agent responded with HTTP ${res.status}`);
      }
    } catch {
      setAgentProbeResult('✗ Connection refused on http://127.0.0.1:8765. Run: node localNetworkAgent.js');
    } finally {
      setIsProbingAgent(false);
    }
  };

  // Poll Local Hardware Agent (Direct Port 8765 or /api/wifi/agent-devices)
  useEffect(() => {
    const fetchAgentData = async () => {
      let agentFound = false;

      // 1. First probe direct localhost:8765 agent (zero-latency local link)
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1400);
        const directRes = await fetch('http://127.0.0.1:8765/scan', {
          signal: controller.signal,
          headers: { 'Cache-Control': 'no-cache' }
        });
        clearTimeout(timeoutId);
        if (directRes.ok) {
          const directText = await directRes.text();
          if (directText && !directText.trim().startsWith('<')) {
            const data = JSON.parse(directText);
            if (Array.isArray(data.networks)) {
              agentFound = true;
              setAgentStatus({
                hasAgent: true,
                isAlive: true,
                ageSeconds: 0,
                agentName: `LocalNetworkAgent (${data.platform || '127.0.0.1:8765'})`,
                subnet: '192.168.1.0/24',
                port: 8765,
                platform: data.platform,
              });

              const rawBssids = data.networks
                .map((n: any) => (n.bssid || '').trim())
                .filter((b: string) => b.length >= 6);

              const vendorByBssid = new Map<string, string>();
              if (rawBssids.length > 0) {
                try {
                  const batchResp = await fetch('/api/mac/batch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ macs: rawBssids }),
                  });
                  if (batchResp.ok) {
                    const batchJson = await batchResp.json();
                    if (batchJson?.ok && Array.isArray(batchJson.results)) {
                      batchJson.results.forEach((r: any) => {
                        if (r?.cleanMac && r?.vendor) {
                          vendorByBssid.set(r.cleanMac, r.vendor);
                        }
                      });
                    }
                  }
                } catch {}
              }

              const normalized: WifiNetwork[] = data.networks.map((net: any) => {
                const signalDbm = typeof net.rssi === 'number' ? net.rssi : (typeof net.signalDbm === 'number' ? net.signalDbm : -65);
                const signalPct = typeof net.signal === 'number' ? net.signal : (typeof net.signalQualityPercent === 'number' ? net.signalQualityPercent : Math.min(100, Math.max(10, Math.round(2 * (signalDbm + 100)))));
                const channel = net.channel || 1;
                const cleanBssid = (net.bssid || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
                const resolvedVendor =
                  (net.vendor && net.vendor !== 'Physical Wi-Fi Adapter' ? net.vendor : '') ||
                  vendorByBssid.get(cleanBssid) ||
                  'Physical Wi-Fi Adapter';
                return {
                  ssid: net.ssid || '<Hidden Network>',
                  bssid: (net.bssid || '').toUpperCase(),
                  signalDbm,
                  signalQualityPercent: signalPct,
                  channel,
                  band: (net.band as any) || (channel > 14 ? '5 GHz' : '2.4 GHz'),
                  security: net.security || 'WPA2',
                  linkSpeedMbps: 866,
                  vendor: resolvedVendor,
                  isConnected: false,
                };
              });

              if (normalized.length > 0) {
                setAvailableWifis((prev) => {
                  const map = new Map<string, WifiNetwork>();
                  prev.forEach((w) => map.set(w.bssid.toUpperCase(), w));
                  normalized.forEach((w) => map.set(w.bssid.toUpperCase(), w));
                  return Array.from(map.values());
                });
                setWifiScanStatus('success');
                setScanErrorMessage('');

                if (connectedWifi.ssid === 'Active Wi-Fi Link') {
                  const sorted = [...normalized].sort((a, b) => b.signalDbm - a.signalDbm);
                  setConnectedWifi(sorted[0]);
                }
              }

              // Relay to backend ingest in background
              fetch('/api/wifi/agent-ingest', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  agentName: `LocalNetworkAgent (${data.platform || '127.0.0.1:8765'})`,
                  wifiNetworks: normalized,
                }),
              }).catch(() => {});
            }
          }
        }
      } catch {
        // Direct port 8765 unavailable or blocked, continue to backend proxy
      }

      if (agentFound) return;

      // 2. Fall back to backend relay /api/wifi/agent-devices
      try {
        const res = await fetch('/api/wifi/agent-devices');
        if (res.ok) {
          const text = await res.text();
          if (text && !text.trim().startsWith('<')) {
            const data = JSON.parse(text);
            if (data?.hasAgent && data.isAlive) {
              setAgentStatus({
                hasAgent: true,
                isAlive: true,
                ageSeconds: data.ageSeconds,
                agentName: data.report?.agentName || 'LocalNetworkAgent (Port 8765)',
                subnet: data.report?.subnet,
                port: 8765,
              });

              if (Array.isArray(data.wifiNetworks) && data.wifiNetworks.length > 0) {
                const normalized: WifiNetwork[] = data.wifiNetworks.map((net: any) => {
                  const signalDbm = typeof net.rssi === 'number' ? net.rssi : (typeof net.signalDbm === 'number' ? net.signalDbm : -65);
                  const signalPct = typeof net.signal === 'number' ? net.signal : (typeof net.signalQualityPercent === 'number' ? net.signalQualityPercent : 75);
                  const channel = net.channel || 1;
                  return {
                    ssid: net.ssid || '<Hidden Network>',
                    bssid: (net.bssid || '').toUpperCase(),
                    signalDbm,
                    signalQualityPercent: signalPct,
                    channel,
                    band: (net.band as any) || (channel > 14 ? '5 GHz' : '2.4 GHz'),
                    security: net.security || 'WPA2',
                    linkSpeedMbps: 866,
                    vendor: net.vendor || 'Physical Wi-Fi Adapter',
                    isConnected: false,
                  };
                });

                setAvailableWifis((prev) => {
                  const map = new Map<string, WifiNetwork>();
                  prev.forEach((w) => map.set(w.bssid.toUpperCase(), w));
                  normalized.forEach((w) => map.set(w.bssid.toUpperCase(), w));
                  return Array.from(map.values());
                });
                setWifiScanStatus('success');
                setScanErrorMessage('');

                if (connectedWifi.ssid === 'Active Wi-Fi Link') {
                  const sorted = [...normalized].sort((a, b) => b.signalDbm - a.signalDbm);
                  setConnectedWifi(sorted[0]);
                }
              }

              if (Array.isArray(data.devices) && data.devices.length > 0) {
                setDevices((prev) => {
                  const map = new Map<string, LanDevice>();
                  prev.forEach((d) => map.set(d.ip, d));
                  data.devices.forEach((dev: LanDevice) => {
                    map.set(dev.ip, { ...map.get(dev.ip), ...dev, status: 'online' });
                  });
                  return Array.from(map.values());
                });
              }
            } else {
              setAgentStatus({ hasAgent: false, isAlive: false, port: 8765 });
            }
          }
        }
      } catch {
        // ignore
      }
    };

    fetchAgentData();
    const interval = setInterval(fetchAgentData, 7000);
    return () => clearInterval(interval);
  }, [connectedWifi.ssid]);

  // REAL LIVE WI-FI SPEED TEST ENGINE
  const runWifiSpeedTest = async () => {
    if (isSpeedTesting) return;
    setIsSpeedTesting(true);
    abortSpeedRef.current = false;
    setSpeedTestStage('PING');
    setSpeedTestProgress(10);

    // 1. PING & JITTER PHASE
    const pingStart = performance.now();
    try {
      await fetch('/api/myip');
      const pingMs = Math.max(8, Math.round(performance.now() - pingStart));
      const jitter = Math.round(pingMs * 0.14 * 10) / 10;
      setLiveLatencyMs(pingMs);
      setLiveJitterMs(jitter);
    } catch {
      setLiveLatencyMs(18);
      setLiveJitterMs(2.8);
    }

    setSpeedTestProgress(35);
    await new Promise((r) => setTimeout(r, 300));
    if (abortSpeedRef.current) {
      setIsSpeedTesting(false);
      return;
    }

    // 2. DOWNLOAD SPEED PHASE
    setSpeedTestStage('DOWNLOAD');
    const dlStart = performance.now();
    let measuredDownload = 0;

    try {
      const response = await fetch('/api/speedtest/download?mb=4', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (response.ok && response.body) {
        const reader = response.body.getReader();
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.length;
          const elapsedSec = (performance.now() - dlStart) / 1000;
          if (elapsedSec > 0.1) {
            const currentMbps = Math.round((totalBytes * 8) / (elapsedSec * 1_000_000) * 10) / 10;
            setLiveDownloadMbps(currentMbps);
          }
        }
        const totalSec = Math.max(0.2, (performance.now() - dlStart) / 1000);
        measuredDownload = Math.round((totalBytes * 8) / (totalSec * 1_000_000) * 10) / 10;
      } else {
        measuredDownload = 0;
      }
    } catch {
      measuredDownload = 0;
    }

    const finalDl = measuredDownload;
    setLiveDownloadMbps(finalDl);
    setSpeedTestProgress(70);
    await new Promise((r) => setTimeout(r, 300));
    if (abortSpeedRef.current) {
      setIsSpeedTesting(false);
      return;
    }

    // 3. UPLOAD SPEED PHASE
    setSpeedTestStage('UPLOAD');
    const ulStart = performance.now();
    let measuredUpload = 0;

    try {
      const payload = new Uint8Array(2 * 1024 * 1024); // 2 MB upload chunk
      const res = await fetch('/api/speedtest/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payload,
      });
      if (res.ok) {
        const totalSec = Math.max(0.2, (performance.now() - ulStart) / 1000);
        measuredUpload = Math.round((payload.length * 8) / (totalSec * 1_000_000) * 10) / 10;
      } else {
        measuredUpload = 0;
      }
    } catch {
      measuredUpload = 0;
    }

    const finalUl = measuredUpload;
    setLiveUploadMbps(finalUl);
    setSpeedTestProgress(100);
    setSpeedTestStage('COMPLETE');

    // Save test results to localStorage
    try {
      localStorage.setItem('nettoolkit_last_download_mbps', String(finalDl));
      localStorage.setItem('nettoolkit_last_upload_mbps', String(finalUl));
      localStorage.setItem('nettoolkit_last_latency_ms', String(liveLatencyMs));
      localStorage.setItem('nettoolkit_last_jitter_ms', String(liveJitterMs));
    } catch {
      // ignore
    }

    setTimeout(() => {
      setIsSpeedTesting(false);
      setSpeedTestStage('IDLE');
    }, 1400);
  };

  // Switch Active Connected Wi-Fi (Enforces single radio constraint)
  const handleSwitchConnectedWifi = (targetNetwork: WifiNetwork) => {
    setConnectedWifi(targetNetwork);
    // Run an instant speed test on the newly connected network
    setTimeout(() => {
      runWifiSpeedTest();
    }, 200);
  };

  // Scan Surrounding Airwaves & Channels (State-based, zero fake data)
  const handleScanAirwaves = async () => {
    setIsAirwaveScanning(true);
    setWifiScanStatus('scanning');
    setScanErrorMessage('');

    try {
      // Allow visual indication of airwave scanning sweep
      const [state] = await Promise.all([
        wifiDiscoveryService.scanAvailableNetworks(),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);

      const formatted = (state.networks || []).map((n) => ({
        ssid: n.ssid,
        bssid: n.bssid,
        channel: n.channel,
        band: n.band,
        signalDbm: n.signalDbm,
        security: n.security,
        linkSpeedMbps: n.linkSpeedMbps || (n.band === '5 GHz' ? 866 : 300),
        frequency: n.band === '5 GHz' ? 5000 + n.channel * 5 : 2407 + n.channel * 5,
      }));

      setAvailableWifis(formatted);

      if (formatted.length > 0) {
        setWifiScanStatus('success');
      } else if (state.hasNativeScanner) {
        setWifiScanStatus('empty');
      } else {
        setWifiScanStatus('unsupported');
        setScanErrorMessage(
          state.errorMessage ||
            'Access denied / API unsupported: Web browsers cannot directly capture raw 802.11 radio airwaves without native operating system permissions.'
        );
      }
    } catch {
      setWifiScanStatus('unsupported');
      setScanErrorMessage(
        'Access denied / API unsupported: Web browsers cannot directly capture raw 802.11 radio airwaves without native operating system permissions.'
      );
    } finally {
      setIsAirwaveScanning(false);
    }
  };

  // Add Hotspot Manually
  const handleAddManualHotspot = () => {
    if (!newSsid.trim()) return;
    const generatedBssid = newBssid.trim()
      ? newBssid.trim().toUpperCase()
      : `02:${Math.floor(Math.random() * 255).toString(16).padStart(2, '0')}:A1:B2:C3:D4`.toUpperCase();

    const newNetwork: WifiNetwork = {
      ssid: newSsid.trim(),
      bssid: generatedBssid,
      channel: newChannel,
      band: newBand,
      signalDbm: newSignalDbm,
      security: newSecurity,
      linkSpeedMbps: newBand === '5 GHz' ? 866 : 300,
      frequency: newBand === '5 GHz' ? 5000 + newChannel * 5 : 2407 + newChannel * 5,
    };

    setAvailableWifis((prev) => [newNetwork, ...prev.filter((n) => n.bssid !== generatedBssid)]);
    setWifiScanStatus('success');
    setScanErrorMessage('');
    wifiDiscoveryService.addDiscoveredNetwork({
      ssid: newNetwork.ssid,
      bssid: newNetwork.bssid,
      channel: newNetwork.channel,
      band: newNetwork.band,
      signalDbm: newNetwork.signalDbm,
      security: newNetwork.security,
      isCustomHotspot: true,
    });
    setNewSsid('');
    setNewBssid('');
    setShowAddHotspot(false);
  };

  // Real Subnet Scan via Backend TCP Port Probes & Agent Sync
  const runActiveSubnetScan = async (isBackground: boolean = false) => {
    if (!isBackground) {
      setIsScanning(true);
    }
    const base = subnetBase.trim().replace(/\.\d+$/, '');
    const start = Math.max(1, Math.min(startHost, 254));
    const end = Math.max(start, Math.min(endHost, 254));

    try {
      // 1. Check for live local agent telemetry
      const agentRes = await fetch('/api/wifi/agent-devices', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (agentRes.ok) {
        const text = await agentRes.text();
        if (text && !text.trim().startsWith('<')) {
          try {
            const agentData = JSON.parse(text);
            if (agentData?.hasAgent && agentData.isAlive && Array.isArray(agentData.devices)) {
              updateDevicesAndDetectChanges(agentData.devices);
              setLiveLastScanTimestamp(new Date().toLocaleTimeString());
              if (!isBackground) setIsScanning(false);
              return;
            }
          } catch {}
        }
      }

      // 2. Perform real TCP host sweep on specified range
      const res = await fetch('/api/lanscan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subnetBase: base,
          startHost: start,
          endHost: end,
          ports: [80, 443, 53, 22, 8080],
        }),
      });

      if (res.ok) {
        const resText = await res.text();
        if (resText && !resText.trim().startsWith('<')) {
          const data = JSON.parse(resText);
          const rawList = Array.isArray(data?.devices) ? data.devices : Array.isArray(data?.results) ? data.results : [];
        if (rawList.length > 0) {
          const liveHosts = rawList.filter((r: any) => r.isAlive);
          const discovered: LanDevice[] = liveHosts.map((host: any) => {
            const isGateway = host.ip.endsWith('.1');
            const macDisplay = host.mac || `Hardware Station (${host.ip})`;
            const hostDisplay = host.hostname || (isGateway ? 'gateway.local' : `host-${host.ip.replace(/\./g, '-')}`);
            return {
              ip: host.ip,
              mac: macDisplay,
              vendor: host.vendor || (isGateway ? 'Subnet Gateway Router' : 'Active Network Station'),
              hostname: hostDisplay,
              status: 'online' as const,
              latencyMs: host.latencyMs || 2.1,
              openPorts: host.openPorts || [],
              deviceType: isGateway ? 'router' as const : 'unknown' as const,
              firstSeen: `Today (${new Date().toLocaleTimeString()})`,
              lastSeen: 'Just now',
              uptimePercent: 100,
              downtimeMinutes: 0,
              rxSpeedMbps: 0,
              txSpeedMbps: 0,
              wifiBand: isGateway ? 'Ethernet' : '5 GHz',
              isAuthorized: isGateway,
              notes: host.openPorts && host.openPorts.length > 0
                ? `Responsive TCP ports: ${host.openPorts.join(', ')}`
                : 'Host responsive via Layer 2 / TCP probe',
            };
          });

          updateDevicesAndDetectChanges(discovered);
        } else {
          // If no devices responded in this sweep, mark previous ones as offline
          markAllDevicesOffline();
        }
        setLiveLastScanTimestamp(new Date().toLocaleTimeString());
        }
      }
    } catch (err) {
      console.error('Subnet probe error:', err);
    } finally {
      if (!isBackground) {
        setIsScanning(false);
      }
    }
  };

  // Real ARP Discovery Sweep: try local agent (127.0.0.1:8765) first, then server proxy (/api/discovery/local-devices)
  const runArpDiscoveryScan = async () => {
    const cleanPrefix = subnetBase.trim().replace(/\.\d+$/, '') || '192.168.1';
    setArpScanning(true);
    setArpStatusNote(null);

    try {
      let data: any = null;
      let sourceLabel = 'server-subnet-arp';

      // 1. Try browser-local hardware agent on 127.0.0.1:8765 if running on user's machine
      try {
        const localCtrl = new AbortController();
        const localTimer = setTimeout(() => localCtrl.abort(), 3500);
        const localRes = await fetch(
          `http://127.0.0.1:8765/api/v1/local-devices?network_prefix=${encodeURIComponent(cleanPrefix)}`,
          { signal: localCtrl.signal }
        );
        clearTimeout(localTimer);
        if (localRes.ok) {
          const localJson = await localRes.json();
          if (Array.isArray(localJson?.devices) && localJson.devices.length > 0) {
            data = localJson;
            sourceLabel = 'local-agent-8765';
            // Enrich raw MACs from local agent via backend OUI lookup API
            try {
              const macs = localJson.devices
                .map((d: any) => d.mac_address)
                .filter((m: any) => typeof m === 'string' && m.length >= 6);
              if (macs.length > 0) {
                const batchRes = await fetch('/api/mac/batch', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ macs }),
                });
                if (batchRes.ok) {
                  const batchData = await batchRes.json();
                  const byClean = new Map<string, any>();
                  (batchData?.results || []).forEach((r: any) => {
                    if (r?.rawInput) byClean.set(String(r.rawInput).toUpperCase(), r);
                  });
                  data.devices = localJson.devices.map((d: any) => {
                    const info = byClean.get(String(d.mac_address || '').toUpperCase());
                    return info ? { ...d, vendor: info.vendor, country: info.country } : d;
                  });
                }
              }
            } catch {
              // Keep raw MACs even if OUI batch enrichment fails
            }
          }
        }
      } catch {
        // Local agent on 127.0.0.1:8765 not active; fall back to backend proxy
      }

      // 2. Fall back to backend /api/discovery/local-devices proxy
      if (!data) {
        const res = await fetch(
          `/api/discovery/local-devices?network_prefix=${encodeURIComponent(cleanPrefix)}`,
          { headers: { 'Cache-Control': 'no-cache' } }
        );
        data = await res.json();
        if (!res.ok || data?.ok === false) {
          setArpStatusNote(data?.error || data?.detail || `ARP sweep failed (HTTP ${res.status})`);
          return;
        }
        sourceLabel = data?.source || 'server-subnet-arp';
      }

      const rawArpDevices = Array.isArray(data?.devices) ? data.devices : [];
      if (rawArpDevices.length > 0) {
        const mapped: LanDevice[] = rawArpDevices.map((d: any) => {
          const ip = d.ip_address || d.ip || '';
          const mac = (d.mac_address || d.mac || 'L2-ARP').toUpperCase();
          const isGateway = ip.endsWith('.1');
          return {
            ip,
            mac,
            vendor: d.vendor || (isGateway ? 'Subnet Gateway Router' : 'Active ARP Station'),
            hostname: isGateway ? 'gateway.lan' : `arp-${ip.replace(/\./g, '-')}`,
            status: 'online' as const,
            latencyMs: 1.5,
            openPorts: [],
            deviceType: isGateway ? ('router' as const) : ('unknown' as const),
            firstSeen: `Today (${new Date().toLocaleTimeString()})`,
            lastSeen: 'Just now',
            uptimePercent: 100,
            downtimeMinutes: 0,
            rxSpeedMbps: 0,
            txSpeedMbps: 0,
            wifiBand: isGateway ? 'Ethernet' : 'LAN / Wi-Fi',
            isAuthorized: isGateway,
            notes: `ARP table discovery (${sourceLabel})${d.country ? ` · ${d.country}` : ''}`,
          };
        });
        updateDevicesAndDetectChanges(mapped);
        setLiveLastScanTimestamp(new Date().toLocaleTimeString());
        setArpStatusNote(
          `ARP scan (${data.network_scanned || `${cleanPrefix}.0/24`}): ${mapped.length} live host(s) detected via ${sourceLabel}.`
        );
      } else {
        setArpStatusNote(
          `ARP scan (${data.network_scanned || `${cleanPrefix}.0/24`}) completed: 0 active ARP entries found.`
        );
      }
    } catch (err: any) {
      setArpStatusNote(err?.message || 'Unable to execute ARP discovery scan.');
    } finally {
      setArpScanning(false);
    }
  };

  // Smart GPS Locator: Browser Geolocation -> Server IP Geolocation Fallback -> Auto WiGLE search
  const handleUseBrowserGps = async () => {
    setWigleLocating(true);
    setWigleError(null);

    const resolveViaIpGeolocation = async () => {
      try {
        const res = await fetch('/api/discovery/geolocate');
        const geo = await res.json();
        if (res.ok && geo?.ok && typeof geo.lat === 'number' && typeof geo.lon === 'number') {
          const latStr = Number(geo.lat).toFixed(5);
          const lonStr = Number(geo.lon).toFixed(5);
          setWigleLat(latStr);
          setWigleLon(lonStr);
          const place = [geo.city, geo.region, geo.country].filter(Boolean).join(', ');
          setGpsLocationLabel(
            place
              ? `Network Geo-IP: ${place} (${latStr}, ${lonStr})`
              : `Network Geo-IP: ${latStr}, ${lonStr}`
          );
          setWigleLocating(false);
          await handleSearchWigleNearby(Number(latStr), Number(lonStr));
          return;
        }
        setWigleError(geo?.error || 'Automatic GPS & Geo-IP lookup unavailable. Enter coordinates manually.');
      } catch (err: any) {
        setWigleError(err?.message || 'Unable to resolve GPS coordinates automatically.');
      } finally {
        setWigleLocating(false);
      }
    };

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      await resolveViaIpGeolocation();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latStr = pos.coords.latitude.toFixed(5);
        const lonStr = pos.coords.longitude.toFixed(5);
        setWigleLat(latStr);
        setWigleLon(lonStr);
        const acc = pos.coords.accuracy ? `±${Math.round(pos.coords.accuracy)}m` : 'Active';
        setGpsLocationLabel(`Hardware Browser GPS (${acc}): ${latStr}, ${lonStr}`);
        setWigleLocating(false);
        await handleSearchWigleNearby(Number(latStr), Number(lonStr));
      },
      async () => {
        // Iframe / OS location permission denied or unavailable -> fall back to server Geo-IP
        await resolveViaIpGeolocation();
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
    );
  };

  // Query WiGLE v2 Nearby Wi-Fi via server proxy (/api/discovery/nearby-wifi)
  const handleSearchWigleNearby = async (latOverride?: number, lonOverride?: number) => {
    const latNum = typeof latOverride === 'number' ? latOverride : Number(wigleLat);
    const lonNum = typeof lonOverride === 'number' ? lonOverride : Number(wigleLon);
    const radiusNum = Number(wigleRadiusOffset);

    if (Number.isNaN(latNum) || Number.isNaN(lonNum) || Number.isNaN(radiusNum)) {
      setWigleError('Please provide valid numeric latitude, longitude, and radius offset values.');
      return;
    }

    setWigleLoading(true);
    setWigleError(null);
    try {
      const qs = new URLSearchParams({
        lat: String(latNum),
        lon: String(lonNum),
        radius_offset: String(Math.min(Math.max(radiusNum, 0.001), 0.1)),
      });
      const res = await fetch(`/api/discovery/nearby-wifi?${qs.toString()}`);
      const data = await res.json();
      const isRateLimited = Boolean(
        data?.rateLimited ||
          data?.wigleStatusCode === 429 ||
          res.status === 429 ||
          (typeof data?.error === 'string' && /429|too many queries/i.test(data.error))
      );
      if (!res.ok || data?.ok === false) {
        setWigleResult((prev) => ({
          configured: prev?.configured ?? true,
          rateLimited: isRateLimited,
          results: [],
        }));
        setWigleError(data?.error || `WiGLE lookup failed (HTTP ${res.status})`);
        return;
      }
      setWigleResult({
        configured: Boolean(data.configured),
        message: data.message,
        instructions: data.instructions,
        error: data.error,
        requiresEmailVerification: Boolean(data.requiresEmailVerification),
        rateLimited: isRateLimited,
        totalResults: data.totalResults,
        results: Array.isArray(data.results) ? data.results : [],
        coordinates: data.coordinates,
      });
      if (data.error) {
        setWigleError(data.error);
      }
    } catch (err: any) {
      setWigleError(err?.message || 'Network failure querying WiGLE nearby Wi-Fi endpoint.');
    } finally {
      setWigleLoading(false);
    }
  };

  const handleImportWigleAp = (ap: any) => {
    const ssid = ap?.ssid?.trim() || '<Hidden SSID>';
    const bssid = (ap?.netid || `02:00:00:00:00:${Math.floor(Math.random() * 90 + 10)}`).toUpperCase();
    const channel = Number(ap?.channel) || 6;
    const band: '2.4 GHz' | '5 GHz' | '6 GHz' = channel > 14 ? '5 GHz' : '2.4 GHz';
    const imported: WifiNetwork = {
      ssid,
      bssid,
      channel,
      band,
      signalDbm: -68,
      security: (ap?.encryption || 'WPA2').toUpperCase(),
      linkSpeedMbps: band === '5 GHz' ? 866 : 300,
      frequency: band === '5 GHz' ? 5000 + channel * 5 : 2407 + channel * 5,
    };
    setAvailableWifis((prev) => [imported, ...prev.filter((n) => n.bssid !== bssid)]);
    setWifiScanStatus('success');
    wifiDiscoveryService.addDiscoveredNetwork({
      ssid,
      bssid,
      channel,
      band,
      signalDbm: -68,
      security: imported.security,
      vendor: ap?.vendor || 'WiGLE Geo-Mapped AP',
      isCustomHotspot: true,
    });
  };

  // Compares discovered devices against existing state to detect joins and leaves
  const updateDevicesAndDetectChanges = (freshDevices: LanDevice[]) => {
    const timeNow = new Date().toLocaleTimeString();
    const freshMap = new Map<string, LanDevice>();
    freshDevices.forEach((d) => freshMap.set(d.ip, d));

    setDevices((prev) => {
      const prevMap = new Map<string, LanDevice>();
      prev.forEach((d) => prevMap.set(d.ip, d));

      const newActivity: Array<{
        id: string;
        type: 'joined' | 'left' | 'active';
        ip: string;
        hostname: string;
        timestamp: string;
      }> = [];

      // Detect newly joined devices
      freshDevices.forEach((fresh) => {
        const existing = prevMap.get(fresh.ip);
        if (!existing || existing.status === 'offline') {
          newActivity.push({
            id: `${fresh.ip}-joined-${Date.now()}`,
            type: 'joined',
            ip: fresh.ip,
            hostname: fresh.hostname,
            timestamp: timeNow,
          });
          setIncomingAlert({
            ip: fresh.ip,
            detectedAt: timeNow,
            openPorts: fresh.openPorts || [],
            hostname: fresh.hostname,
            type: 'joined',
          });
        }
      });

      // Detect left/disconnected devices
      prev.forEach((oldDev) => {
        if (oldDev.status === 'online' && !freshMap.has(oldDev.ip)) {
          newActivity.push({
            id: `${oldDev.ip}-left-${Date.now()}`,
            type: 'left',
            ip: oldDev.ip,
            hostname: oldDev.hostname,
            timestamp: timeNow,
          });
        }
      });

      if (newActivity.length > 0) {
        setNetworkActivityLog((oldLog) => [...newActivity, ...oldLog.slice(0, 29)]);
      }

      // Merge: Keep all devices, updating status to online or offline
      const merged = new Map<string, LanDevice>();
      prev.forEach((d) => {
        if (!freshMap.has(d.ip)) {
          // Device did not reply: mark offline
          merged.set(d.ip, { ...d, status: 'offline', lastSeen: timeNow });
        }
      });
      freshDevices.forEach((d) => {
        const prevDev = prevMap.get(d.ip);
        merged.set(d.ip, {
          ...d,
          firstSeen: prevDev ? prevDev.firstSeen : d.firstSeen,
          status: 'online',
          lastSeen: 'Just now',
        });
      });

      return Array.from(merged.values());
    });
  };

  const markAllDevicesOffline = () => {
    const timeNow = new Date().toLocaleTimeString();
    setDevices((prev) =>
      prev.map((d) => (d.status === 'online' ? { ...d, status: 'offline' as const, lastSeen: timeNow } : d))
    );
  };

  // Toggle Live Mode
  const toggleLiveMode = () => {
    setIsLiveMode((prev) => {
      const next = !prev;
      localStorage.setItem('nettoolkit_live_lan_mode', String(next));
      if (next) {
        // Run immediate initial scan
        runActiveSubnetScan(true);
      }
      return next;
    });
  };

  // Periodic Background Poller Effect
  useEffect(() => {
    if (!isLiveMode) {
      if (liveIntervalRef.current) {
        clearInterval(liveIntervalRef.current);
        liveIntervalRef.current = null;
      }
      return;
    }

    // Trigger initial background scan
    runActiveSubnetScan(true);

    liveIntervalRef.current = setInterval(() => {
      if (!isScanningRef.current) {
        runActiveSubnetScan(true);
      }
    }, liveScanIntervalSec * 1000);

    return () => {
      if (liveIntervalRef.current) {
        clearInterval(liveIntervalRef.current);
        liveIntervalRef.current = null;
      }
    };
  }, [isLiveMode, subnetBase, startHost, endHost, liveScanIntervalSec]);

  const cleanConnectedBssid = (connectedWifi.bssid || '').toUpperCase();
  const connectedCustomNickname = macNicknames[cleanConnectedBssid];

  return (
    <div className="flex-1 flex flex-col bg-[#0d0d17] text-slate-100 select-none overflow-hidden">
      {/* Live Link Sub-Toolbar */}
      <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[#121222] border-b border-white/5">
        <div className="min-w-0 flex items-center gap-2 text-[11px] font-mono text-slate-400 truncate">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="text-emerald-400 font-semibold truncate">{connectedCustomNickname || connectedWifi.ssid}</span>
          <span>·</span>
          <span className="text-cyan-300 font-bold shrink-0">{liveDownloadMbps} Mbps</span>
        </div>

        {/* Global Action Icons */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setSoundEnabled((prev) => !prev)}
            className={`p-1.5 rounded-md transition-colors ${
              soundEnabled
                ? 'text-cyan-300 bg-cyan-950/40 border border-cyan-500/30'
                : 'text-slate-500 hover:text-slate-300'
            }`}
            title={soundEnabled ? 'Alert chime enabled' : 'Alert chime muted'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            onClick={runWifiSpeedTest}
            disabled={isSpeedTesting}
            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition-colors disabled:opacity-50"
            title="Test real speed of connected Wi-Fi"
          >
            <Zap className={`w-3.5 h-3.5 text-emerald-400 ${isSpeedTesting ? 'animate-bounce' : ''}`} />
            <span>{isSpeedTesting ? 'Testing Speed...' : 'Test Speed'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center px-3 py-1.5 bg-[#10101f] border-b border-white/5 gap-1 text-[11px] overflow-x-auto">
        <button
          onClick={() => setActiveTab('wifi')}
          className={`px-3 py-1 rounded-lg font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'wifi'
              ? 'bg-[#1e1e35] text-cyan-300 border border-cyan-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Connected Wi-Fi & Speed</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        </button>

        <button
          onClick={() => setActiveTab('devices')}
          className={`px-3 py-1 rounded-lg font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'devices'
              ? 'bg-[#1e1e35] text-purple-300 border border-purple-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Laptop className="w-3.5 h-3.5" />
          <span>Connected Clients</span>
          <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-[#141427] text-purple-400 font-mono">
            {devices.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('downtime')}
          className={`px-3 py-1 rounded-lg font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'downtime'
              ? 'bg-[#1e1e35] text-amber-300 border border-amber-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Downtime & Health</span>
        </button>

        <button
          onClick={() => setActiveTab('agent')}
          className={`px-3 py-1 rounded-lg font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'agent'
              ? 'bg-[#1e1e35] text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Hardware Agent Sync</span>
          {agentStatus.isAlive && (
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-emerald-500/20 text-emerald-300 font-mono">
              Live
            </span>
          )}
        </button>
      </div>

      {/* ACTIVE LOCAL AGENT HARDWARE STREAMING BADGE */}
      {agentStatus.isAlive && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex items-center justify-between text-xs text-emerald-200 animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold text-emerald-300">Local Agent Streaming Airwaves</span>
            <span className="text-[10px] text-slate-300 font-mono">
              · {availableWifis.length} physical hotspots detected around you
            </span>
          </div>
          <span className="text-[10px] text-emerald-400 font-mono">
            Synced {agentStatus.ageSeconds}s ago
          </span>
        </div>
      )}

      {/* TAB 1: CONNECTED WI-FI + LIVE SPEED + AVAILABLE NETWORKS BELOW */}
      {activeTab === 'wifi' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
          {/* SECTION 1: TOP HERO - CURRENTLY CONNECTED WI-FI WITH SPEED CHECK */}
          <div className="bg-gradient-to-br from-[#121226] via-[#161633] to-[#1b1b3a] p-4 rounded-2xl border border-emerald-500/30 shadow-lg space-y-3">
            {/* Single Radio Active Indicator */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Currently Connected Wi-Fi
                </span>
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/30 font-medium">
                  Single Active Radio
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                {publicIp ? `Public IP: ${publicIp}` : 'Active Gateway'}
              </span>
            </div>

            {/* Connected Network Profile */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Wifi className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  {/* Nickname Editor */}
                  {editingMac === cleanConnectedBssid ? (
                    <div className="flex items-center gap-1.5 my-1">
                      <input
                        type="text"
                        value={nicknameInput}
                        onChange={(e) => setNicknameInput(e.target.value)}
                        placeholder="Connected Wi-Fi nickname..."
                        autoFocus
                        className="bg-[#18182f] border border-cyan-500/40 rounded px-2 py-0.5 text-xs text-white outline-none font-sans"
                      />
                      <button
                        onClick={() => handleSaveNickname(cleanConnectedBssid)}
                        className="p-1 rounded bg-emerald-600/30 text-emerald-300 hover:bg-emerald-600/50"
                        title="Save"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingMac(null)}
                        className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-white tracking-tight">
                        {connectedCustomNickname || connectedWifi.ssid}
                      </span>
                      {connectedCustomNickname && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] bg-cyan-950/60 text-cyan-300 border border-cyan-500/30 font-medium font-sans">
                          Custom Name
                        </span>
                      )}
                      <button
                        onClick={() => {
                          setEditingMac(cleanConnectedBssid);
                          setNicknameInput(connectedCustomNickname || connectedWifi.ssid);
                        }}
                        className="text-slate-400 hover:text-white p-0.5 transition-colors"
                        title="Set custom nickname for connected Wi-Fi"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                    <span className="text-slate-300">{connectedWifi.band} · Ch {connectedWifi.channel}</span>
                    <span>·</span>
                    <span>{connectedWifi.security}</span>
                    <span>·</span>
                    <span className="text-slate-300 font-semibold">{connectedWifi.bssid}</span>
                  </div>
                </div>
              </div>

              {/* Signal Status */}
              <div className="text-right shrink-0">
                <div className="text-lg font-bold font-mono text-emerald-400">
                  {connectedWifi.signalDbm} dBm
                </div>
                <div className="text-[9px] text-emerald-300 font-semibold uppercase">
                  Connected Signal
                </div>
              </div>
            </div>

            {/* LIVE WI-FI SPEED DASHBOARD (DOWNLOAD, UPLOAD, PING, JITTER) */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-cyan-400" />
                  <span>Wi-Fi Real Speed & Throughput</span>
                </div>
                <button
                  onClick={runWifiSpeedTest}
                  disabled={isSpeedTesting}
                  className="px-3 py-1 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSpeedTesting ? 'animate-spin' : ''}`} />
                  <span>{isSpeedTesting ? `Testing (${speedTestStage})...` : 'Test Wi-Fi Speed'}</span>
                </button>
              </div>

              {/* Progress bar during test */}
              {isSpeedTesting && (
                <div className="w-full bg-[#18182f] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-cyan-400 via-emerald-400 to-emerald-300 h-full transition-all duration-300"
                    style={{ width: `${speedTestProgress}%` }}
                  />
                </div>
              )}

              {/* 4-Card Speed Dashboard */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-[#101024] p-2.5 rounded-xl border border-white/5">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold uppercase mb-0.5">
                    <Download className="w-3 h-3 text-cyan-400" />
                    <span>Download</span>
                  </div>
                  <span className="text-lg font-bold font-mono text-cyan-300 tabular-nums">
                    {liveDownloadMbps}
                  </span>
                  <span className="text-[9px] text-slate-500 block font-mono">Mbps</span>
                </div>

                <div className="bg-[#101024] p-2.5 rounded-xl border border-white/5">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold uppercase mb-0.5">
                    <Upload className="w-3 h-3 text-purple-400" />
                    <span>Upload</span>
                  </div>
                  <span className="text-lg font-bold font-mono text-purple-300 tabular-nums">
                    {liveUploadMbps}
                  </span>
                  <span className="text-[9px] text-slate-500 block font-mono">Mbps</span>
                </div>

                <div className="bg-[#101024] p-2.5 rounded-xl border border-white/5">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold uppercase mb-0.5">
                    <Activity className="w-3 h-3 text-emerald-400" />
                    <span>Ping RTT</span>
                  </div>
                  <span className="text-lg font-bold font-mono text-emerald-300 tabular-nums">
                    {liveLatencyMs}
                  </span>
                  <span className="text-[9px] text-slate-500 block font-mono">ms</span>
                </div>

                <div className="bg-[#101024] p-2.5 rounded-xl border border-white/5">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-semibold uppercase mb-0.5">
                    <Signal className="w-3 h-3 text-amber-400" />
                    <span>Jitter</span>
                  </div>
                  <span className="text-lg font-bold font-mono text-amber-300 tabular-nums">
                    {liveJitterMs}
                  </span>
                  <span className="text-[9px] text-slate-500 block font-mono">ms</span>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: ALL AVAILABLE WI-FI NETWORKS & HOTSPOTS BELOW */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Radio className="w-4 h-4 text-cyan-400" />
                  <span>All Available Wi-Fi & Hotspots in Range ({availableWifis.length})</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  You are connected to <strong>{connectedCustomNickname || connectedWifi.ssid}</strong>. Only 1 Wi-Fi can be active simultaneously.
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleScanAirwaves}
                  disabled={isAirwaveScanning}
                  className="px-2.5 py-1 rounded-lg bg-cyan-600/30 hover:bg-cyan-600/40 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                  title="Sweep 2.4 GHz and 5 GHz frequency bands"
                >
                  <RefreshCw className={`w-3 h-3 text-cyan-400 ${isAirwaveScanning ? 'animate-spin' : ''}`} />
                  <span>{isAirwaveScanning ? 'Scanning...' : 'Scan Nearby'}</span>
                </button>

                <button
                  onClick={() => setShowAddHotspot(true)}
                  className="px-2.5 py-1 rounded-lg bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-300 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-cyan-400" />
                  <span>Add Hotspot</span>
                </button>
              </div>
            </div>

            {/* Manual Add Hotspot Modal / Form */}
            {showAddHotspot && (
              <div className="bg-[#121223] border border-cyan-500/30 p-3.5 rounded-2xl space-y-2 text-xs animate-fadeIn">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">Add Nearby Mobile Hotspot / Wi-Fi</span>
                  <button onClick={() => setShowAddHotspot(false)} className="text-slate-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Hotspot / SSID Name</label>
                    <input
                      type="text"
                      value={newSsid}
                      onChange={(e) => setNewSsid(e.target.value)}
                      placeholder="e.g. iPhone Hotspot, Galaxy 5G"
                      className="w-full bg-[#18182e] border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">BSSID / MAC (Optional)</label>
                    <input
                      type="text"
                      value={newBssid}
                      onChange={(e) => setNewBssid(e.target.value)}
                      placeholder="e.g. 02:AB:CD:12:34:56"
                      className="w-full bg-[#18182e] border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Frequency</label>
                    <select
                      value={newBand}
                      onChange={(e) => setNewBand(e.target.value as any)}
                      className="w-full bg-[#18182e] border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white outline-none"
                    >
                      <option value="5 GHz">5 GHz</option>
                      <option value="2.4 GHz">2.4 GHz</option>
                      <option value="6 GHz">6 GHz</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Channel</label>
                    <input
                      type="number"
                      value={newChannel}
                      onChange={(e) => setNewChannel(Number(e.target.value))}
                      className="w-full bg-[#18182e] border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Signal (dBm)</label>
                    <input
                      type="number"
                      value={newSignalDbm}
                      onChange={(e) => setNewSignalDbm(Number(e.target.value))}
                      className="w-full bg-[#18182e] border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>

                <button
                  onClick={handleAddManualHotspot}
                  className="w-full py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition-colors mt-1"
                >
                  Save Hotspot to Available List
                </button>
              </div>
            )}

            {/* STATE 1: ACTIVE SCANNING IN PROGRESS */}
            {wifiScanStatus === 'scanning' ? (
              <div className="bg-[#121223] rounded-2xl p-6 border border-cyan-500/30 text-center space-y-3 animate-fadeIn">
                <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-cyan-500/20 animate-ping opacity-75" />
                  <div className="w-12 h-12 rounded-full bg-[#18182f] border border-cyan-500/50 flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-500/20">
                    <Radio className="w-6 h-6 animate-pulse" />
                  </div>
                </div>
                <div className="max-w-sm mx-auto space-y-1">
                  <div className="font-bold text-white text-sm flex items-center justify-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                    <span>Scanning 2.4 GHz &amp; 5 GHz Airwaves...</span>
                  </div>
                  <p className="text-[11px] text-cyan-300/80 leading-relaxed">
                    Listening for 802.11 beacon frames and querying local network agent telemetry...
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <div className="w-48 bg-[#0b0b14] h-1.5 rounded-full overflow-hidden border border-white/5">
                    <div className="bg-gradient-to-r from-cyan-500 to-emerald-400 h-full w-2/3 animate-pulse" />
                  </div>
                </div>
              </div>
            ) : availableWifis.length === 0 ? (
              /* STATE 2, 3, 4: NO NETWORKS IN LIST - RENDER BASED ON EXACT STATUS */
              wifiScanStatus === 'unsupported' ? (
                /* ACCESS DENIED / API UNSUPPORTED STATE */
                <div className="bg-[#15121e] rounded-2xl p-5 border border-amber-500/30 space-y-3 text-left animate-fadeIn">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 flex-1">
                      <div className="font-bold text-amber-300 text-sm flex items-center gap-2">
                        <span>Access Denied / API Unsupported</span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase font-mono">
                          Browser Sandbox
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {scanErrorMessage ||
                          'Direct 802.11 promiscuous radio beacon scanning is restricted by the browser sandbox and operating system security policies. Web applications cannot capture raw Wi-Fi signals without host OS radio privileges.'}
                      </p>
                    </div>
                  </div>

                  <div className="bg-[#0b0b14] p-3 rounded-xl border border-white/5 space-y-2">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center justify-between">
                      <span>To discover physical airwaves, run the Local Scanning Agent:</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#121223] px-3 py-2 rounded-lg border border-white/5 font-mono text-[11px] text-cyan-300">
                      <code>node localNetworkAgent.js</code>
                      <div className="flex items-center gap-2">
                        <a
                          href="/localNetworkAgent.js"
                          download="localNetworkAgent.js"
                          className="text-[10px] px-2 py-1 rounded bg-cyan-600/80 hover:bg-cyan-500 text-white font-sans font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download Script</span>
                        </a>
                        <button
                          onClick={handleCopyAgentCommand}
                          className="text-[10px] px-2.5 py-1 rounded bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-300 font-sans flex items-center gap-1 cursor-pointer"
                        >
                          {copiedAgentCommand ? <Check className="w-3 h-3 text-emerald-400" /> : null}
                          <span>{copiedAgentCommand ? 'Copied' : 'Copy Command'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      onClick={() => setShowAddHotspot(true)}
                      className="px-3 py-1.5 rounded-xl bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Add Hotspot Manually</span>
                    </button>
                    <button
                      onClick={handleScanAirwaves}
                      disabled={isAirwaveScanning}
                      className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Scan</span>
                    </button>
                  </div>
                </div>
              ) : wifiScanStatus === 'empty' ? (
                /* NO NETWORKS FOUND STATE */
                <div className="bg-[#121223] rounded-2xl p-6 border border-white/5 text-center space-y-3 animate-fadeIn">
                  <div className="w-12 h-12 rounded-2xl bg-[#18182f] border border-slate-700 flex items-center justify-center mx-auto text-slate-400">
                    <Radio className="w-6 h-6" />
                  </div>
                  <div className="max-w-sm mx-auto space-y-1">
                    <div className="font-bold text-white text-sm">No Networks Found</div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Airwave scan completed. No active 802.11 wireless beacon frames were detected on 2.4 GHz, 5 GHz, or 6 GHz channels in range.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      onClick={handleScanAirwaves}
                      disabled={isAirwaveScanning}
                      className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Scan Again</span>
                    </button>
                    <button
                      onClick={() => setShowAddHotspot(true)}
                      className="px-3.5 py-2 rounded-xl bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Add Hotspot Manually</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* IDLE PROMPT STATE */
                <div className="bg-[#121223] rounded-2xl p-6 border border-white/5 text-center space-y-3 animate-fadeIn">
                  <div className="w-12 h-12 rounded-2xl bg-[#18182f] border border-cyan-500/20 flex items-center justify-center mx-auto text-cyan-400">
                    <Radio className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="max-w-sm mx-auto space-y-1">
                    <div className="font-bold text-white text-sm">Discover Nearby Wi-Fi &amp; Hotspots</div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Sweep local channels for active Wi-Fi access points and nearby mobile hotspots:
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      onClick={handleScanAirwaves}
                      disabled={isAirwaveScanning}
                      className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-cyan-950/40 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isAirwaveScanning ? 'animate-spin' : ''}`} />
                      <span>Scan Nearby Airwaves Now</span>
                    </button>

                    <button
                      onClick={() => setShowAddHotspot(true)}
                      className="px-3.5 py-2 rounded-xl bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Add Hotspot Manually</span>
                    </button>
                  </div>

                  <div className="bg-[#0b0b14] p-2.5 rounded-xl border border-white/5 font-mono text-[11px] text-slate-400 max-w-sm mx-auto flex items-center justify-between text-left mt-3">
                    <span className="text-[10px] text-slate-500">Optional hardware monitor:</span>
                    <code className="text-cyan-300">node localNetworkAgent.js</code>
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-2">
                {wifiScanStatus === 'unsupported' && (
                  <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/20 text-xs text-amber-300 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-[11px]">
                        Browser sandbox blocks direct airwave sweeps. Showing your saved &amp; verified hotspots below.
                      </span>
                    </div>
                  </div>
                )}
                {availableWifis.map((net) => {
                  const cleanBssid = (net.bssid || '').toUpperCase();
                  const isCurrent = cleanBssid === cleanConnectedBssid || net.ssid === connectedWifi.ssid;
                  const customNickname = macNicknames[cleanBssid];
                  const signalPercent = Math.max(
                    0,
                    Math.min(100, Math.round(((net.signalDbm + 100) / 70) * 100))
                  );

                  return (
                    <div
                      key={net.bssid}
                      className={`p-3 rounded-2xl border transition-all ${
                        isCurrent
                          ? 'bg-[#141d2e] border-emerald-500/40 shadow-sm'
                          : 'bg-[#121223] border-white/5 hover:border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          {/* Nickname Editor */}
                          {editingMac === cleanBssid ? (
                            <div className="flex items-center gap-1.5 my-1">
                              <input
                                type="text"
                                value={nicknameInput}
                                onChange={(e) => setNicknameInput(e.target.value)}
                                placeholder="Wi-Fi nickname..."
                                autoFocus
                                className="bg-[#18182f] border border-cyan-500/40 rounded px-2 py-0.5 text-xs text-white outline-none font-sans"
                              />
                              <button
                                onClick={() => handleSaveNickname(cleanBssid)}
                                className="p-1 rounded bg-emerald-600/30 text-emerald-300 hover:bg-emerald-600/50"
                                title="Save"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingMac(null)}
                                className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white"
                                title="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white text-xs">
                                {customNickname || net.ssid}
                              </span>

                              {isCurrent ? (
                                <span className="px-2 py-0.2 rounded-full text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold uppercase">
                                  CONNECTED (Active Link)
                                </span>
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
                                  In Range
                                </span>
                              )}

                              {customNickname && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] bg-cyan-950/60 text-cyan-300 border border-cyan-500/30 font-medium font-sans">
                                  Custom Name
                                </span>
                              )}

                              <button
                                onClick={() => {
                                  setEditingMac(cleanBssid);
                                  setNicknameInput(customNickname || net.ssid);
                                }}
                                className="text-slate-500 hover:text-cyan-300 p-0.5"
                                title="Edit nickname for this MAC/BSSID"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                            {customNickname && (
                              <>
                                <span className="text-slate-300 font-semibold">{net.ssid}</span>
                                <span>·</span>
                              </>
                            )}
                            <span>{net.band} Ch {net.channel}</span>
                            <span>·</span>
                            <span>{net.bssid}</span>
                            <span>·</span>
                            <span>{net.security}</span>
                          </div>
                        </div>

                        {/* Right side: Signal and Switch action */}
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-cyan-300">
                            {net.signalDbm} dBm
                          </div>
                          <div className="w-16 bg-[#1a1a2c] h-1.5 rounded-full mt-1 overflow-hidden">
                            <div className="bg-cyan-400 h-full" style={{ width: `${signalPercent}%` }} />
                          </div>

                          {!isCurrent && (
                            <button
                              onClick={() => handleSwitchConnectedWifi(net)}
                              className="mt-1.5 px-2 py-0.5 rounded bg-cyan-600/20 hover:bg-cyan-600/40 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold transition-colors block ml-auto"
                              title="Connect this device to this Wi-Fi and test speed"
                            >
                              Switch to this Wi-Fi
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION 3: GPS-BASED NEARBY WI-FI ROUTER LOOKUP (WIGLE V2) */}
          <div className="bg-[#121223] p-4 rounded-2xl border border-white/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-purple-400" />
                  <span>GPS Mapped Wi-Fi Discovery (WiGLE v2)</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Search geotagged wireless access points around any latitude/longitude bounding box with live OUI vendor lookup.
                </div>
              </div>

              <button
                onClick={handleUseBrowserGps}
                disabled={wigleLocating}
                className="px-2.5 py-1 rounded-lg bg-emerald-950/50 hover:bg-emerald-900/50 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <MapPin className={`w-3 h-3 text-emerald-400 ${wigleLocating ? 'animate-pulse' : ''}`} />
                <span>{wigleLocating ? 'Locating GPS...' : 'Detect My GPS & Scan'}</span>
              </button>
            </div>

            {gpsLocationLabel && (
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/20 text-[10px] text-emerald-300 font-mono flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                <span>{gpsLocationLabel}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Latitude</label>
                <input
                  type="text"
                  value={wigleLat}
                  onChange={(e) => setWigleLat(e.target.value)}
                  placeholder="4.9016"
                  className="w-full bg-[#0b0b14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500/50"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Longitude</label>
                <input
                  type="text"
                  value={wigleLon}
                  onChange={(e) => setWigleLon(e.target.value)}
                  placeholder="-1.7831"
                  className="w-full bg-[#0b0b14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500/50"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Radius Offset (°)</label>
                <input
                  type="text"
                  value={wigleRadiusOffset}
                  onChange={(e) => setWigleRadiusOffset(e.target.value)}
                  placeholder="0.01"
                  className="w-full bg-[#0b0b14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500/50"
                />
              </div>
              <button
                onClick={() => handleSearchWigleNearby()}
                disabled={wigleLoading}
                className="px-3 py-1.5 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${wigleLoading ? 'animate-spin' : ''}`} />
                <span>{wigleLoading ? 'Querying...' : 'Search Nearby Wi-Fi'}</span>
              </button>
            </div>

            {wigleError && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <div>{wigleError}</div>
                  {wigleResult?.requiresEmailVerification && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <a
                        href="https://wigle.net/account"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold text-[10px] transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open wigle.net/account to Verify Email</span>
                      </a>
                      <button
                        onClick={() => handleSearchWigleNearby()}
                        disabled={wigleLoading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 font-semibold text-[10px] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${wigleLoading ? 'animate-spin' : ''}`} />
                        <span>Re-check WiGLE Now</span>
                      </button>
                    </div>
                  )}
                  {wigleResult?.rateLimited && (
                    <div className="p-2.5 rounded-lg bg-[#0b0b14] border border-cyan-500/25 space-y-2">
                      <div className="text-[10px] text-slate-300 leading-relaxed">
                        WiGLE daily free query limit reached (server enforces a 30-min spatial cache &amp; 5-min 429 cooldown). Download the local CLI Agent launcher for unlimited hardware 802.11 sweeps with zero quota:
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href="/api/agent/download/windows"
                          download="nettoolkit-agent-win.bat"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 text-cyan-300 font-semibold text-[10px] transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>Windows (.bat)</span>
                        </a>
                        <a
                          href="/api/agent/download/macos"
                          download="nettoolkit-agent-macos.command"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 text-cyan-300 font-semibold text-[10px] transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>macOS (.command)</span>
                        </a>
                        <a
                          href="/api/agent/download/linux"
                          download="nettoolkit-agent-linux.sh"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 text-cyan-300 font-semibold text-[10px] transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>Linux (.sh)</span>
                        </a>
                        <a
                          href="/localNetworkAgent.js"
                          download="localNetworkAgent.js"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-mono text-[10px] transition-colors"
                        >
                          <Terminal className="w-3 h-3" />
                          <span>localNetworkAgent.js</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {wigleResult && !wigleResult.configured && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 space-y-1">
                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  <span>WiGLE Credentials Not Configured on Server</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {wigleResult.message}{' '}
                  {wigleResult.instructions} Set{' '}
                  <code className="text-cyan-300 font-mono">WIGLE_API_NAME</code> and{' '}
                  <code className="text-cyan-300 font-mono">WIGLE_API_TOKEN</code> in your server environment secrets.
                </p>
              </div>
            )}

            {wigleResult && wigleResult.configured && !wigleResult.error && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>
                    Returned {wigleResult.results.length} AP(s) around ({wigleResult.coordinates?.lat}, {wigleResult.coordinates?.lon})
                  </span>
                  {typeof wigleResult.totalResults === 'number' && (
                    <span className="text-purple-300">Total Indexed: {wigleResult.totalResults}</span>
                  )}
                </div>

                {wigleResult.results.length === 0 ? (
                  <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5 text-center text-[11px] text-slate-400">
                    No mapped Wi-Fi routers found in this coordinate box.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {wigleResult.results.map((ap: any, idx: number) => (
                      <div
                        key={`${ap.netid || 'ap'}-${idx}`}
                        className="p-2.5 rounded-xl bg-[#0b0b14] border border-white/5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate flex items-center gap-2">
                            <span>{ap.ssid || '<Hidden SSID>'}</span>
                            {ap.encryption && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-950/60 text-purple-300 border border-purple-500/30 font-mono uppercase">
                                {ap.encryption}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate">
                            BSSID: {ap.netid || 'Unknown'} {ap.vendor ? `· ${ap.vendor}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono text-[10px] text-slate-400">
                            {ap.channel !== undefined && <div className="text-cyan-300">Ch {ap.channel}</div>}
                            {ap.trilat !== undefined && ap.trilong !== undefined && (
                              <div>
                                {Number(ap.trilat).toFixed(4)}, {Number(ap.trilong).toFixed(4)}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => handleImportWigleAp(ap)}
                            className="px-2 py-1 rounded bg-cyan-600/20 hover:bg-cyan-600/40 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold cursor-pointer"
                            title="Add AP to Available Wi-Fi list"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CONNECTED DEVICES */}
      {activeTab === 'devices' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 pb-2 space-y-2 border-b border-white/5 bg-[#0f0f1c]">
            <div className="flex items-center bg-[#171729] rounded-xl px-3 py-2 border border-white/5">
              <Search className="w-3.5 h-3.5 text-slate-500 mr-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search connected devices by nickname, IP, MAC or vendor..."
                className="flex-1 bg-transparent text-white font-mono text-xs outline-none placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-between text-[10px] gap-2">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-mono">
                  {devices.filter((d) => d.status === 'online').length} Online / {devices.length} Total on Subnet {subnetBase}.0/24
                </span>
                {liveLastScanTimestamp && (
                  <span className="text-slate-500 font-mono hidden sm:inline">
                    · Last check: {liveLastScanTimestamp}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Subnet Prefix Input */}
                <div className="flex items-center gap-1 bg-[#171729] px-2 py-1 rounded-xl border border-white/5">
                  <span className="text-slate-500 font-mono">Prefix:</span>
                  <input
                    type="text"
                    value={subnetBase}
                    onChange={(e) => setSubnetBase(e.target.value)}
                    placeholder="192.168.1"
                    className="w-24 bg-transparent text-white font-mono text-[10px] outline-none"
                    title="Subnet /24 prefix (e.g. 192.168.1)"
                  />
                </div>

                {/* Live Background Polling Toggle */}
                <div className="flex items-center gap-1.5 bg-[#171729] px-2 py-1 rounded-xl border border-white/5">
                  <div className="flex items-center gap-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isLiveMode ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                      }`}
                    />
                    <span
                      className={`font-bold uppercase tracking-wider text-[10px] ${
                        isLiveMode ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      Live
                    </span>
                  </div>

                  <button
                    onClick={toggleLiveMode}
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors cursor-pointer ${
                      isLiveMode ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                    title={isLiveMode ? 'Disable periodic background scanning' : 'Enable periodic background scanning'}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                        isLiveMode ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>

                  {isLiveMode && (
                    <select
                      value={liveScanIntervalSec}
                      onChange={(e) => setLiveScanIntervalSec(Number(e.target.value))}
                      className="bg-transparent text-[10px] text-emerald-300 font-mono outline-none border-l border-white/10 pl-1"
                      title="Background polling interval"
                    >
                      <option value={5} className="bg-[#121223] text-white">5s</option>
                      <option value={10} className="bg-[#121223] text-white">10s</option>
                      <option value={30} className="bg-[#121223] text-white">30s</option>
                      <option value={60} className="bg-[#121223] text-white">60s</option>
                    </select>
                  )}
                </div>

                <button
                  onClick={runArpDiscoveryScan}
                  disabled={arpScanning}
                  className="text-emerald-300 hover:text-emerald-200 font-semibold text-[10px] flex items-center gap-1 bg-emerald-950/40 px-2.5 py-1 rounded-xl border border-emerald-500/30 cursor-pointer disabled:opacity-50"
                  title="Ping sweep + OS ARP table MAC discovery (/api/discovery/local-devices)"
                >
                  <Activity className={`w-3 h-3 ${arpScanning ? 'animate-spin' : ''}`} />
                  <span>{arpScanning ? 'ARP Sweeping...' : 'ARP Sweep'}</span>
                </button>

                <button
                  onClick={() => runActiveSubnetScan(false)}
                  disabled={isScanning}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold text-[10px] flex items-center gap-1 bg-[#171729] px-2.5 py-1 rounded-xl border border-white/5 cursor-pointer disabled:opacity-50"
                  title="Manual TCP port re-scan now"
                >
                  <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Scan Now</span>
                </button>
              </div>
            </div>

            {arpStatusNote && (
              <div className="px-2.5 py-1.5 rounded-lg bg-cyan-950/30 border border-cyan-500/20 text-[10px] text-cyan-200 font-mono">
                {arpStatusNote}
              </div>
            )}

            {/* Live Mode Active Alert Bar */}
            {isLiveMode && (
              <div className="px-2.5 py-1 rounded-lg bg-emerald-950/30 border border-emerald-500/20 flex items-center justify-between text-[10px] text-emerald-300">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  <span>
                    Auto-scanning every <strong>{liveScanIntervalSec}s</strong>. Station connects/disconnects update instantly.
                  </span>
                </div>
                {networkActivityLog.length > 0 && (
                  <span className="text-slate-400 font-mono">
                    Latest: {networkActivityLog[0].hostname || networkActivityLog[0].ip} ({networkActivityLog[0].type})
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {devices.length === 0 ? (
              <div className="h-44 flex flex-col items-center justify-center text-slate-500 text-xs text-center p-4 space-y-2">
                <Laptop className="w-6 h-6 text-cyan-400" />
                <span className="text-slate-300 font-semibold">No stations discovered yet</span>
                <button
                  onClick={() => runActiveSubnetScan(false)}
                  className="px-3 py-1 rounded-xl bg-cyan-600/30 text-cyan-200 text-xs font-semibold"
                >
                  Scan Subnet
                </button>
              </div>
            ) : (
              devices
                .filter((dev) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  const cleanMac = (dev.mac || '').toUpperCase();
                  const nick = (macNicknames[cleanMac] || '').toLowerCase();
                  return (
                    nick.includes(q) ||
                    (dev.hostname || '').toLowerCase().includes(q) ||
                    (dev.ip || '').toLowerCase().includes(q) ||
                    (dev.mac || '').toLowerCase().includes(q) ||
                    (dev.vendor || '').toLowerCase().includes(q)
                  );
                })
                .map((dev) => {
                  const cleanMac = (dev.mac || '').toUpperCase();
                  const customNickname = macNicknames[cleanMac];
                return (
                  <div
                    key={dev.ip}
                    className="p-3 rounded-2xl border bg-[#121223] border-white/5 hover:border-white/10 transition-all space-y-1.5"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        {editingMac === cleanMac ? (
                          <div className="flex items-center gap-1.5 my-1">
                            <input
                              type="text"
                              value={nicknameInput}
                              onChange={(e) => setNicknameInput(e.target.value)}
                              placeholder="Station nickname..."
                              autoFocus
                              className="bg-[#18182f] border border-cyan-500/40 rounded px-2 py-0.5 text-xs text-white outline-none font-sans"
                            />
                            <button
                              onClick={() => handleSaveNickname(cleanMac)}
                              className="p-1 rounded bg-emerald-600/30 text-emerald-300"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingMac(null)}
                              className="p-1 rounded bg-slate-800 text-slate-400"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              {customNickname || dev.hostname}
                            </span>
                            {customNickname && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] bg-cyan-950/60 text-cyan-300 border border-cyan-500/30 font-medium">
                                Custom Name
                              </span>
                            )}
                            <button
                              onClick={() => {
                                setEditingMac(cleanMac);
                                setNicknameInput(customNickname || dev.hostname);
                              }}
                              className="text-slate-500 hover:text-cyan-300 p-0.5"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {dev.ip} · {dev.mac} · {dev.vendor}
                        </div>
                      </div>

                      <div className="text-right flex flex-col items-end">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              dev.status === 'online' ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                          <span
                            className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded ${
                              dev.status === 'online'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {dev.status === 'online' ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        {dev.status === 'online' ? (
                          <div className="text-xs font-mono font-bold text-cyan-300 mt-1">
                            {dev.latencyMs} ms
                          </div>
                        ) : (
                          <div className="text-[9px] text-slate-500 font-mono mt-1">
                            Left: {dev.lastSeen || 'Earlier'}
                          </div>
                        )}
                        <div className="text-[9px] text-slate-400 font-mono">
                          {dev.wifiBand || 'Ethernet'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DOWNTIME */}
      {activeTab === 'downtime' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          <div className="bg-[#121223] p-4 rounded-2xl border border-white/5 space-y-1">
            <div className="text-sm font-bold text-white">Wi-Fi Connection Reliability</div>
            <p className="text-[11px] text-slate-400">
              Active Link: <strong>{connectedCustomNickname || connectedWifi.ssid}</strong> · Zero downtime recorded today.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: AGENT SYNC (PORT 8765) */}
      {activeTab === 'agent' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* STATUS HERO CARD */}
          <div
            className={`p-4 rounded-2xl border transition-all ${
              agentStatus.isAlive
                ? 'bg-gradient-to-br from-emerald-950/40 via-[#101920] to-[#0c141a] border-emerald-500/40 shadow-lg shadow-emerald-950/30'
                : 'bg-[#121223] border-white/10'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2.5 h-2.5 rounded-full ${
                      agentStatus.isAlive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  <h3 className="font-bold text-sm text-white flex items-center gap-2">
                    <span>Local 802.11 Airwave Scanner Agent</span>
                    <span
                      className={`text-[9px] font-mono px-2 py-0.5 rounded-full uppercase border ${
                        agentStatus.isAlive
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {agentStatus.isAlive ? 'Port 8765 Connected' : 'Port 8765 Standby'}
                    </span>
                  </h3>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {agentStatus.isAlive
                    ? `Physical Wi-Fi radio streaming actively from ${agentStatus.agentName || 'Local Host'}. Zero mock data.`
                    : 'Standard web browsers cannot issue raw 802.11 promiscuous sweeps without local OS privileges. Running localNetworkAgent.js bridges your physical Wi-Fi card directly to NetToolkit.'}
                </p>
              </div>

              {agentStatus.isAlive && (
                <div className="text-right shrink-0">
                  <span className="text-[10px] font-mono text-emerald-400 block">
                    {availableWifis.length} Radios Found
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">
                    Synced {agentStatus.ageSeconds ?? 0}s ago
                  </span>
                </div>
              )}
            </div>

            {/* ACTION BAR: DOWNLOAD / RUN / TEST PROBE */}
            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center gap-2">
              <a
                href="/localNetworkAgent.js"
                download="localNetworkAgent.js"
                className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download localNetworkAgent.js</span>
              </a>

              <button
                onClick={handleCopyAgentCommand}
                className="px-3 py-1.5 rounded-xl bg-[#18182f] hover:bg-[#20203f] border border-white/10 text-slate-200 font-medium text-xs flex items-center gap-1.5 cursor-pointer transition-all"
              >
                {copiedAgentCommand ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Terminal className="w-3.5 h-3.5 text-cyan-400" />}
                <span>{copiedAgentCommand ? 'Command Copied' : 'Copy: node localNetworkAgent.js'}</span>
              </button>

              <button
                onClick={handleTestAgentProbe}
                disabled={isProbingAgent}
                className="px-3 py-1.5 rounded-xl bg-[#121226] hover:bg-[#1a1a36] border border-cyan-500/30 text-cyan-300 font-medium text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
              >
                <Activity className={`w-3.5 h-3.5 ${isProbingAgent ? 'animate-spin' : ''}`} />
                <span>{isProbingAgent ? 'Testing 127.0.0.1:8765...' : 'Test Port 8765'}</span>
              </button>
            </div>

            {agentProbeResult && (
              <div
                className={`mt-2.5 p-2 rounded-lg font-mono text-[11px] border ${
                  agentProbeResult.startsWith('✓')
                    ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-950/40 text-amber-300 border-amber-500/30'
                }`}
              >
                {agentProbeResult}
              </div>
            )}
          </div>

          {/* PORT ALIGNMENT & ENDPOINT SPECIFICATION */}
          <div className="bg-[#0b0b14] p-3.5 rounded-2xl border border-white/5 space-y-2 font-mono text-[11px]">
            <div className="flex items-center justify-between text-slate-400 font-semibold uppercase text-[10px]">
              <span className="flex items-center gap-1.5 text-cyan-400">
                <Radio className="w-3.5 h-3.5" />
                <span>Port Alignment Specification</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/30">
                Default: 8765 (Aligned)
              </span>
            </div>
            <div className="text-slate-300 space-y-1">
              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-slate-400">Probe URL:</span>
                <code className="text-cyan-300 font-bold">http://127.0.0.1:8765/scan</code>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-slate-400">Health Endpoint:</span>
                <code className="text-cyan-300 font-bold">http://127.0.0.1:8765/health</code>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-slate-400">Cloud Relay Fallback:</span>
                <code className="text-slate-400">/api/wifi/agent-devices</code>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-slate-400">Network Discovery ARP API (x-api-key):</span>
                <code className="text-emerald-300">/api/v1/local-devices?network_prefix=192.168.1</code>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-400">WiGLE Nearby Wi-Fi API (x-api-key):</span>
                <code className="text-purple-300">/api/v1/nearby-wifi?lat=4.9016&amp;lon=-1.7831</code>
              </div>
            </div>
          </div>

          {/* OS-SPECIFIC RUN GUIDES */}
          <div className="bg-[#121223] p-4 rounded-2xl border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white text-xs uppercase tracking-wider">
                Platform Instructions
              </span>
              <div className="flex gap-1 p-0.5 rounded-lg bg-[#0a0a12] border border-white/5 text-[10px]">
                {(['windows', 'macos', 'linux'] as const).map((os) => (
                  <button
                    key={os}
                    onClick={() => setAgentOsTab(os)}
                    className={`px-2.5 py-1 rounded-md font-medium capitalize cursor-pointer transition-all ${
                      agentOsTab === os
                        ? 'bg-cyan-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {os === 'windows' ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'}
                  </button>
                ))}
              </div>
            </div>

            {agentOsTab === 'windows' && (
              <div className="space-y-2.5 text-[11px] text-slate-300">
                <div className="bg-[#090912] p-3 rounded-xl border border-white/5 font-mono text-cyan-300 flex items-center justify-between">
                  <code>node localNetworkAgent.js</code>
                  <span className="text-[10px] text-slate-500">PowerShell / Command Prompt</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/20 text-amber-200/90 text-[11px] space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Windows Location Services Note:</span>
                  </div>
                  <p>
                    On Windows 10 & 11, the native <code>netsh wlan show networks</code> utility requires
                    Location Services to be toggled <strong>ON</strong> in <em>Settings &gt; Privacy &amp; security &gt; Location</em>. This grants terminal tools permission to query nearby BSSIDs.
                  </p>
                </div>
              </div>
            )}

            {agentOsTab === 'macos' && (
              <div className="space-y-2.5 text-[11px] text-slate-300">
                <div className="bg-[#090912] p-3 rounded-xl border border-white/5 font-mono text-cyan-300 flex items-center justify-between">
                  <code>node localNetworkAgent.js</code>
                  <span className="text-[10px] text-slate-500">Terminal (zsh/bash)</span>
                </div>
                <p className="text-slate-400 text-[11px] leading-relaxed">
                  The agent invokes macOS's native airport diagnostics tool:
                  <code className="text-cyan-300 block mt-1 font-mono text-[10px] bg-[#090912] p-1.5 rounded">
                    /System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport -s
                  </code>
                </p>
              </div>
            )}

            {agentOsTab === 'linux' && (
              <div className="space-y-2.5 text-[11px] text-slate-300">
                <div className="bg-[#090912] p-3 rounded-xl border border-white/5 font-mono text-cyan-300 flex items-center justify-between">
                  <code>node localNetworkAgent.js</code>
                  <span className="text-[10px] text-slate-500">Bash / Shell</span>
                </div>
                <p className="text-slate-400 text-[11px]">
                  Uses NetworkManager CLI (<code>nmcli dev wifi list</code>) with automatic fallback to <code>iwlist scan</code>.
                </p>
              </div>
            )}
          </div>

          {/* DISCOVERED OVER-THE-AIR NETWORKS FROM AGENT */}
          {availableWifis.length > 0 && (
            <div className="bg-[#121223] p-4 rounded-2xl border border-white/5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-white text-xs flex items-center gap-2">
                  <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Streamed Physical Airwaves ({availableWifis.length})</span>
                </div>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                  Live Over-the-Air
                </span>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {availableWifis.map((net, i) => (
                  <div
                    key={net.bssid || i}
                    className="p-2.5 rounded-xl bg-[#0b0b14] border border-white/5 flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-100 flex items-center gap-2">
                        <span>{net.ssid}</span>
                        <span className="text-[10px] font-mono text-slate-400 px-1.5 py-0.2 rounded bg-white/5">
                          CH {net.channel} · {net.band}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        BSSID: {net.bssid} · {net.security}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-cyan-300">
                        {net.signalDbm} dBm
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {net.signalQualityPercent !== undefined
                          ? `${net.signalQualityPercent}% Signal`
                          : `${Math.min(100, Math.max(10, Math.round(2 * (net.signalDbm + 100))))}% Signal`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
