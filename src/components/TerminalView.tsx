import React, { useState, useEffect, useRef } from 'react';
import {
  Terminal as TermIcon,
  CornerDownLeft,
  ChevronDown,
  ChevronUp,
  Lock,
  Plug,
  PowerOff,
  Download,
  Trash2,
  KeyRound,
  Cpu,
  Network,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

interface TerminalViewProps {
  host: string;
  user?: string;
  port?: number;
  onDisconnect?: () => void;
}

type ConnectionMode = 'live' | 'sandbox';
type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';
type TargetProfile = 'linux' | 'switch';
type SandboxPresetId = 'kali' | 'ubuntu' | 'cisco';

interface TerminalLine {
  id: string;
  kind: 'stdout' | 'stderr' | 'system' | 'command' | 'success';
  text: string;
  timestamp: string;
}

interface SandboxPreset {
  id: SandboxPresetId;
  label: string;
  shortLabel: string;
  host: string;
  port: number;
  username: string;
  profile: TargetProfile;
  banner: string;
  osLabel: string;
}

const SANDBOX_PRESETS: Record<SandboxPresetId, SandboxPreset> = {
  kali: {
    id: 'kali',
    label: 'Kali Linux Pentest Box',
    shortLabel: 'Kali Linux',
    host: '10.10.14.22',
    port: 22,
    username: 'kali',
    profile: 'linux',
    banner: 'SSH-2.0-OpenSSH_9.6p1 Kali-1 (Kali GNU/Linux Rolling)',
    osLabel: 'Linux kali-pentest 6.8.11-kali1-amd64 x86_64',
  },
  ubuntu: {
    id: 'ubuntu',
    label: 'Ubuntu Production Server',
    shortLabel: 'Ubuntu Server',
    host: '192.168.10.50',
    port: 22,
    username: 'ubuntu',
    profile: 'linux',
    banner: 'SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13.5',
    osLabel: 'Linux prod-web-01 6.8.0-45-generic Ubuntu 24.04.1 LTS x86_64',
  },
  cisco: {
    id: 'cisco',
    label: 'Cisco Core Switch',
    shortLabel: 'Cisco Switch',
    host: '192.168.1.254',
    port: 22,
    username: 'netadmin',
    profile: 'switch',
    banner: 'SSH-2.0-Cisco-1.25 (IOS XE Software, C9300-48P)',
    osLabel: 'Cisco IOS XE 17.9.4a — CORE-SW01',
  },
};

const LINUX_QUICK_CHIPS = [
  'nmap -sV',
  'ss -tulpn',
  'ip a',
  'ufw status',
  'tail -f /var/log/auth.log',
];

const SWITCH_QUICK_CHIPS = [
  'show ip int brief',
  'show running-config',
  'show vlan',
  'show mac address-table',
];

export const TerminalView: React.FC<TerminalViewProps> = ({
  host: initialHost,
  user: initialUser = 'kali',
  port: initialPort = 22,
}) => {
  // Connection Configuration
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('sandbox');
  const [sandboxPreset, setSandboxPreset] = useState<SandboxPresetId>('kali');
  const [targetProfile, setTargetProfile] = useState<TargetProfile>('linux');

  const [host, setHost] = useState<string>(initialHost || '10.10.14.22');
  const [port, setPort] = useState<number>(Number(initialPort) || 22);
  const [username, setUsername] = useState<string>(initialUser || 'kali');
  const [password, setPassword] = useState<string>('');
  const [privateKey, setPrivateKey] = useState<string>('');
  const [agentWsUrl, setAgentWsUrl] = useState<string>('ws://127.0.0.1:8766');

  // Collapsible Progressive Disclosure Accordion (Closed by default)
  const [authAccordionOpen, setAuthAccordionOpen] = useState<boolean>(false);

  // Live Status & Session State
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [statusNote, setStatusNote] = useState<string>('Ready to connect');
  const [activeTransport, setActiveTransport] = useState<'ws-agent' | 'http-ssh' | 'sandbox' | null>(null);

  // Terminal Buffer & Command History
  const [output, setOutput] = useState<TerminalLine[]>([
    {
      id: 'init-1',
      kind: 'system',
      text: 'Remote SSH & Network Console initialized.',
      timestamp: new Date().toLocaleTimeString(),
    },
    {
      id: 'init-2',
      kind: 'stdout',
      text: 'Select Live Local Agent (ws://127.0.0.1:8766) or Simulated Lab Sandbox and tap Connect.',
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);
  const [inputCommand, setInputCommand] = useState<string>('');
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [draftCommand, setDraftCommand] = useState<string>('');

  const wsRef = useRef<WebSocket | null>(null);
  const activeTransportRef = useRef<'ws-agent' | 'http-ssh' | 'sandbox' | null>(null);
  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const appendOutput = (text: string, kind: TerminalLine['kind'] = 'stdout') => {
    const timestamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setOutput((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        text,
        timestamp,
      },
    ]);
  };

  // Auto-scroll to latest line
  useEffect(() => {
    outputEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [output, isExecuting]);

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, []);

  // Apply Sandbox Preset
  const handleSelectPreset = (presetId: SandboxPresetId) => {
    const preset = SANDBOX_PRESETS[presetId];
    setSandboxPreset(presetId);
    setConnectionMode('sandbox');
    setHost(preset.host);
    setPort(preset.port);
    setUsername(preset.username);
    setTargetProfile(preset.profile);

    if (status === 'connected') {
      appendOutput(`[SWITCHED PROFILE] ${preset.label} (${preset.username}@${preset.host}:${preset.port})`, 'system');
      appendOutput(`SSH Banner: ${preset.banner}`, 'success');
    }
  };

  // Disconnect active session
  const handleDisconnect = () => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    setStatus('disconnected');
    activeTransportRef.current = null;
    setActiveTransport(null);
    setStatusNote('Session closed');
    appendOutput(`Connection to ${host}:${port} closed.`, 'system');
  };

  // Connect handler supporting both Live Local Agent (ws://127.0.0.1:8766 -> /api/ssh fallback) and Simulated Lab Sandbox
  const handleConnect = async () => {
    const cleanHost = host.trim();
    if (!cleanHost) {
      appendOutput('Error: Target Host or IP address is required.', 'stderr');
      return;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    setStatus('connecting');
    setStatusNote(`Handshaking with ${cleanHost}:${port}...`);
    appendOutput(`[CONNECT] Initiating SSH-2.0 connection to ${username}@${cleanHost}:${port}...`, 'system');

    if (connectionMode === 'sandbox') {
      const preset = SANDBOX_PRESETS[sandboxPreset];
      await new Promise((r) => setTimeout(r, 320));
      setStatus('connected');
      activeTransportRef.current = 'sandbox';
      setActiveTransport('sandbox');
      setStatusNote(`Sandbox: ${preset.label}`);
      appendOutput(`[HANDSHAKE] ${preset.banner}`, 'success');
      appendOutput(
        `[AUTH] Authenticated as '${username || preset.username}' (${targetProfile === 'switch' ? 'Privilege Exec Level 15' : 'RSA/Ed25519'})`,
        'success'
      );
      appendOutput(`Last login: ${new Date().toUTCString()} from 127.0.0.1`, 'stdout');
      appendOutput(`Type 'help' or tap a quick command chip below. Type 'clear' or 'cls' to clear screen.`, 'system');
      inputRef.current?.focus();
      return;
    }

    // LIVE LOCAL AGENT MODE (ws://127.0.0.1:8766 with backend /api/ssh/probe fallback)
    const wsTarget = agentWsUrl.trim() || 'ws://127.0.0.1:8766';
    appendOutput(`[AGENT] Opening encrypted tunnel via ${wsTarget}...`, 'system');

    const tryDirectBackendSsh = async (wsFailureReason: string) => {
      try {
        const res = await fetch('/api/ssh/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host: cleanHost, port: Number(port) || 22, timeoutMs: 3000 }),
        });
        const data = await res.json();
        if (data?.ok && data?.sshDetected) {
          setStatus('connected');
          activeTransportRef.current = 'http-ssh';
          setActiveTransport('http-ssh');
          setStatusNote(`Direct SSH Gateway (${cleanHost}:${port})`);
          appendOutput(`[FALLBACK BRIDGE] Local WS agent offline (${wsFailureReason}); connected via NetToolkit SSH gateway.`, 'system');
          appendOutput(`[HANDSHAKE] ${data.banner || 'SSH-2.0-OpenSSH'}`, 'success');
          appendOutput(`[AUTH] Session ready for ${username}@${cleanHost}:${port}.`, 'success');
          inputRef.current?.focus();
          return;
        }
        throw new Error(data?.error || `No SSH daemon reachable on ${cleanHost}:${port}`);
      } catch (err: any) {
        setStatus('disconnected');
        activeTransportRef.current = null;
        setActiveTransport(null);
        setStatusNote('Agent & target unreachable');
        appendOutput(`[ERROR] ${wsFailureReason}.`, 'stderr');
        appendOutput(`[ERROR] Direct SSH check failed: ${err?.message || 'Connection refused'}.`, 'stderr');
        appendOutput(
          `Tip: Start your local SSH WebSocket agent on ${wsTarget}, or switch to "Simulated Lab Sandbox" above to test commands immediately.`,
          'system'
        );
      }
    };

    try {
      const ws = new WebSocket(wsTarget);
      wsRef.current = ws;

      let settled = false;
      const connectTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {}
          wsRef.current = null;
          tryDirectBackendSsh(`Timeout waiting for ${wsTarget}`);
        }
      }, 2200);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimeout);
        ws.send(
          JSON.stringify({
            type: 'connect',
            host: cleanHost,
            port: Number(port) || 22,
            username: username.trim() || 'root',
            password: password || undefined,
            privateKey: privateKey.trim() || undefined,
            profile: targetProfile,
          })
        );
        setStatus('connected');
        activeTransportRef.current = 'ws-agent';
        setActiveTransport('ws-agent');
        setStatusNote(`Agent Bridge (${cleanHost}:${port})`);
        appendOutput(`[CONNECTED] Live SSH tunnel established via ${wsTarget}.`, 'success');
        inputRef.current?.focus();
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data));
          if (parsed.type === 'output' || parsed.stdout) {
            const text = String(parsed.data ?? parsed.stdout ?? '');
            text.split('\n').forEach((line) => appendOutput(line, 'stdout'));
          } else if (parsed.stderr || parsed.type === 'error') {
            appendOutput(String(parsed.stderr || parsed.message || 'Agent error'), 'stderr');
          } else if (parsed.message) {
            appendOutput(String(parsed.message), 'system');
          }
        } catch {
          String(evt.data)
            .split('\n')
            .forEach((line) => appendOutput(line, 'stdout'));
        }
        setIsExecuting(false);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(connectTimeout);
          wsRef.current = null;
          tryDirectBackendSsh(`Unable to reach ${wsTarget}`);
        }
      };

      ws.onclose = () => {
        if (settled && activeTransportRef.current === 'ws-agent') {
          setStatus('disconnected');
          activeTransportRef.current = null;
          setActiveTransport(null);
          setStatusNote('WebSocket closed');
          appendOutput('[DISCONNECTED] Local agent tunnel closed.', 'system');
        }
      };
    } catch (err: any) {
      tryDirectBackendSsh(err?.message || `WebSocket failed on ${wsTarget}`);
    }
  };

  // Simulated Lab Sandbox Realistic Output Engine (Kali / Ubuntu / Cisco / MikroTik)
  const runSandboxCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim();
    const lower = cmd.toLowerCase();
    const preset = SANDBOX_PRESETS[sandboxPreset];

    if (lower === 'help' || lower === '?') {
      if (targetProfile === 'switch') {
        appendOutput(
          [
            'Cisco IOS / MikroTik Exec Commands:',
            '  show ip int brief        List interface IP & link status',
            '  show running-config      View active switch configuration',
            '  show vlan                Display VLAN database & ports',
            '  show mac address-table   Inspect Layer-2 forwarding table',
            '  show version             Display hardware & IOS version',
            '  interface print          MikroTik RouterOS interface list',
            '  clear / cls              Wipe terminal screen buffer',
          ].join('\n'),
          'stdout'
        );
      } else {
        appendOutput(
          [
            'Linux / Kali Built-in & Diagnostic Commands:',
            '  nmap -sV [target]        Service & version detection scan',
            '  ss -tulpn                Show listening TCP/UDP sockets',
            '  ip a                     Display network interfaces & IPs',
            '  ufw status               Inspect firewall rules',
            '  tail -f /var/log/auth.log View recent SSH/sudo auth events',
            '  uname -a | whoami | df -h | free -h | uptime',
            '  clear / cls              Wipe terminal screen buffer',
          ].join('\n'),
          'stdout'
        );
      }
      return;
    }

    if (lower === 'whoami') {
      appendOutput(username || preset.username, 'stdout');
      return;
    }

    if (lower === 'uname -a' || lower === 'uname') {
      appendOutput(preset.osLabel, 'stdout');
      return;
    }

    if (lower === 'uptime') {
      appendOutput(' 11:42:08 up 42 days,  6:19,  1 user,  load average: 0.14, 0.18, 0.12', 'stdout');
      return;
    }

    if (lower === 'df -h') {
      appendOutput(
        [
          'Filesystem      Size  Used Avail Use% Mounted on',
          '/dev/nvme0n1p2  118G   34G   79G  30% /',
          'tmpfs           3.9G     0  3.9G   0% /dev/shm',
          '/dev/nvme0n1p1  511M  6.1M  505M   2% /boot/efi',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'free -h') {
      appendOutput(
        [
          '               total        used        free      shared  buff/cache   available',
          'Mem:           7.7Gi       2.1Gi       3.4Gi        84Mi       2.2Gi       5.3Gi',
          'Swap:          2.0Gi          0B       2.0Gi',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    // Linux / Kali Quick Action Commands
    if (lower.startsWith('nmap')) {
      const scanTarget = cmd.replace(/^nmap\s*(-sV)?\s*/i, '').trim() || (sandboxPreset === 'kali' ? '10.10.14.1' : host);
      appendOutput(
        [
          `Starting Nmap 7.94SVN ( https://nmap.org ) at ${new Date().toISOString().slice(0, 16)} UTC`,
          `Nmap scan report for ${scanTarget}`,
          'Host is up (0.0024s latency).',
          'Not shown: 995 closed tcp ports (reset)',
          'PORT     STATE SERVICE     VERSION',
          '22/tcp   open  ssh         OpenSSH 9.6p1 Ubuntu 3ubuntu13.5 (protocol 2.0)',
          '80/tcp   open  http        nginx 1.24.0',
          '443/tcp  open  ssl/https   nginx 1.24.0',
          '3306/tcp open  mysql       MySQL 8.0.36-0ubuntu0.24.04.1',
          '8080/tcp open  http-proxy  Squid http proxy 6.6',
          '',
          `Nmap done: 1 IP address (1 host up) scanned in 1.84 seconds`,
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'ss -tulpn' || lower === 'netstat -tulpn') {
      appendOutput(
        [
          'Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process',
          'udp   UNCONN 0      0          127.0.0.53%lo:53      0.0.0.0:*     users:(("systemd-resolve",pid=612,fd=14))',
          'udp   UNCONN 0      0                0.0.0.0:68      0.0.0.0:*     users:(("NetworkManager",pid=741,fd=21))',
          'tcp   LISTEN 0      128              0.0.0.0:22      0.0.0.0:*     users:(("sshd",pid=908,fd=3))',
          'tcp   LISTEN 0      511              0.0.0.0:80      0.0.0.0:*     users:(("nginx",pid=1142,fd=6))',
          'tcp   LISTEN 0      511              0.0.0.0:443     0.0.0.0:*     users:(("nginx",pid=1142,fd=7))',
          'tcp   LISTEN 0      128                 [::]:22         [::]:*     users:(("sshd",pid=908,fd=4))',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'ip a' || lower === 'ip addr' || lower === 'ifconfig') {
      const primaryIp = sandboxPreset === 'ubuntu' ? '192.168.10.50/24' : '10.10.14.22/24';
      appendOutput(
        [
          '1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default',
          '    inet 127.0.0.1/8 scope host lo',
          '2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default',
          '    link/ether 00:0c:29:8b:4e:12 brd ff:ff:ff:ff:ff:ff',
          `    inet ${primaryIp} brd ${sandboxPreset === 'ubuntu' ? '192.168.10.255' : '10.10.14.255'} scope global eth0`,
          ...(sandboxPreset === 'kali'
            ? [
                '3: tun0: <POINTOPOINT,MULTICAST,NOARP,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UNKNOWN',
                '    inet 10.10.16.8/23 scope global tun0',
              ]
            : []),
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'ufw status' || lower === 'sudo ufw status') {
      appendOutput(
        [
          'Status: active',
          '',
          'To                         Action      From',
          '--                         ------      ----',
          '22/tcp                     ALLOW       192.168.1.0/24',
          '80/tcp                     ALLOW       Anywhere',
          '443/tcp                    ALLOW       Anywhere',
          '22/tcp (v6)                DENY        Anywhere (v6)',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower.startsWith('tail') && lower.includes('auth.log')) {
      appendOutput(
        [
          `2026-11-15T11:36:12.401Z ${sandboxPreset === 'ubuntu' ? 'prod-web-01' : 'kali-pentest'} sshd[4102]: Accepted publickey for ${username || preset.username} from 192.168.1.15 port 54128 ssh2: ED25519 SHA256:9xK8mQp2LvW4nR7tYz`,
          `2026-11-15T11:37:04.118Z ${sandboxPreset === 'ubuntu' ? 'prod-web-01' : 'kali-pentest'} sshd[4102]: pam_unix(sshd:session): session opened for user ${username || preset.username}`,
          `2026-11-15T11:38:19.882Z ${sandboxPreset === 'ubuntu' ? 'prod-web-01' : 'kali-pentest'} sshd[4190]: Invalid user admin from 45.155.205.91 port 39214 [preauth]`,
          `2026-11-15T11:39:51.004Z ${sandboxPreset === 'ubuntu' ? 'prod-web-01' : 'kali-pentest'} sudo: ${username || preset.username} : TTY=pts/0 ; PWD=/home/${username || preset.username} ; USER=root ; COMMAND=/usr/sbin/ufw status`,
        ].join('\n'),
        'stdout'
      );
      return;
    }

    // Cisco / MikroTik Network Switch Quick Action Commands
    if (lower === 'show ip int brief' || lower === 'sh ip int br') {
      appendOutput(
        [
          'Interface              IP-Address      OK? Method Status                Protocol',
          'GigabitEthernet1/0/1   unassigned      YES unset  up                    up      ',
          'GigabitEthernet1/0/2   unassigned      YES unset  up                    up      ',
          'GigabitEthernet1/0/3   unassigned      YES unset  administratively down down    ',
          'GigabitEthernet1/0/48  10.0.0.2        YES manual up                    up      ',
          'Vlan10                 192.168.1.254   YES NVRAM  up                    up      ',
          'Vlan20                 192.168.20.1    YES NVRAM  up                    up      ',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'show running-config' || lower === 'sh run') {
      appendOutput(
        [
          'Building configuration...',
          'Current configuration : 1842 bytes',
          '!',
          'version 17.9',
          'hostname CORE-SW01',
          '!',
          'ip domain-name corp.local',
          'vlan 10',
          ' name CORP_DATA',
          'vlan 20',
          ' name VOICE_NET',
          'vlan 99',
          ' name MGMT',
          '!',
          'interface GigabitEthernet1/0/1',
          ' description Uplink-Access-01',
          ' switchport access vlan 10',
          ' switchport mode access',
          ' spanning-portfast',
          '!',
          'interface Vlan10',
          ' ip address 192.168.1.254 255.255.255.0',
          '!',
          'line vty 0 4',
          ' transport input ssh',
          'end',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'show vlan' || lower === 'show vlan brief') {
      appendOutput(
        [
          'VLAN Name                             Status    Ports',
          '---- -------------------------------- --------- -------------------------------',
          '1    default                          active    Gi1/0/4, Gi1/0/5, Gi1/0/6',
          '10   CORP_DATA                        active    Gi1/0/1, Gi1/0/2, Gi1/0/12',
          '20   VOICE_NET                        active    Gi1/0/7, Gi1/0/8',
          '99   MGMT                             active    Gi1/0/47, Gi1/0/48',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'show mac address-table' || lower === 'show mac-address-table') {
      appendOutput(
        [
          '          Mac Address Table',
          '-------------------------------------------',
          'Vlan    Mac Address       Type        Ports',
          '----    -----------       --------    -----',
          '  10    fc:b6:98:1a:22:01 DYNAMIC     Gi1/0/1',
          '  10    00:1a:2b:3c:4d:5e DYNAMIC     Gi1/0/2',
          '  20    a4:83:e7:99:14:c0 DYNAMIC     Gi1/0/7',
          '  99    28:94:0f:71:88:b2 STATIC      Gi1/0/48',
          'Total Mac Addresses for this criterion: 4',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'show version') {
      appendOutput(
        [
          'Cisco IOS XE Software, Version 17.09.04a',
          'Cisco Catalyst 9300-48P Switch, uptime is 42 days, 6 hours, 19 minutes',
          'System image file is "flash:packages.conf"',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    if (lower === 'interface print' || lower === '/interface print') {
      appendOutput(
        [
          'Flags: R - RUNNING; S - SLAVE',
          'Columns: NAME, TYPE, ACTUAL-MTU, L2MTU, MAC-ADDRESS',
          '#    NAME     TYPE      ACTUAL-MTU  L2MTU  MAC-ADDRESS',
          '0 R  ether1   ether           1500   1598  48:A9:8A:12:40:01',
          '1 RS ether2   ether           1500   1598  48:A9:8A:12:40:02',
          '2 R  bridge   bridge          1500   1598  48:A9:8A:12:40:02',
        ].join('\n'),
        'stdout'
      );
      return;
    }

    appendOutput(
      `[SANDBOX] Executed '${cmd}' on ${preset.label} (${preset.host}) — exit code 0. Try 'help' or tap a quick command chip above.`,
      'stdout'
    );
  };

  // Primary Command Submission Handler (handles clear/cls locally before any network send)
  const handleCommandSubmit = async (rawCommand?: string) => {
    const commandValue = rawCommand !== undefined ? rawCommand : inputCommand;
    const trimmedInput = commandValue.trim().toLowerCase();

    if (!trimmedInput) return;

    // Built-in local clear / cls handler — resets screen buffer & input cleanly
    if (trimmedInput === 'clear' || trimmedInput === 'cls') {
      setOutput([]);
      setInputCommand('');
      setHistoryIndex(null);
      setIsExecuting(false);
      return;
    }

    const cleanCommand = commandValue.trim();
    setCommandHistory((prev) => [...prev, cleanCommand]);
    setHistoryIndex(null);
    setDraftCommand('');
    setInputCommand('');

    const promptLabel =
      targetProfile === 'switch'
        ? `${sandboxPreset === 'cisco' ? 'CORE-SW01#' : `${username}@${host}#`} ${cleanCommand}`
        : `${username}@${host}$ ${cleanCommand}`;

    appendOutput(promptLabel, 'command');

    if (trimmedInput === 'exit' || trimmedInput === 'disconnect') {
      handleDisconnect();
      return;
    }

    // Auto-connect in Sandbox mode if user submits a command before clicking Connect
    if (status !== 'connected') {
      if (connectionMode === 'sandbox') {
        const preset = SANDBOX_PRESETS[sandboxPreset];
        setStatus('connected');
        activeTransportRef.current = 'sandbox';
        setActiveTransport('sandbox');
        setStatusNote(`Sandbox: ${preset.label}`);
        appendOutput(`[AUTO-CONNECT] Connected to ${preset.label} (${preset.host})`, 'system');
        runSandboxCommand(cleanCommand);
        return;
      }
      appendOutput('Not connected. Tap "Connect" above or switch to Simulated Lab Sandbox.', 'stderr');
      return;
    }

    if (activeTransport === 'sandbox' || connectionMode === 'sandbox') {
      runSandboxCommand(cleanCommand);
      return;
    }

    // Live WebSocket Agent Pipe
    if (activeTransport === 'ws-agent' && wsRef.current?.readyState === WebSocket.OPEN) {
      setIsExecuting(true);
      wsRef.current.send(JSON.stringify({ type: 'exec', command: cleanCommand }));
      return;
    }

    // Direct Backend SSH Execution Pipe fallback (/api/ssh/exec)
    setIsExecuting(true);
    try {
      const res = await fetch('/api/ssh/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: host.trim(),
          port: Number(port) || 22,
          user: username.trim() || 'root',
          command: cleanCommand,
          password: password || undefined,
        }),
      });
      const text = await res.text();
      if (!text || text.trim().startsWith('<')) {
        appendOutput(`[Server error: HTTP ${res.status}]`, 'stderr');
      } else {
        const data = JSON.parse(text);
        if (data.stdout) {
          String(data.stdout)
            .split('\n')
            .forEach((line) => appendOutput(line, 'stdout'));
        }
        if (data.stderr) {
          String(data.stderr)
            .split('\n')
            .forEach((line) => appendOutput(line, 'stderr'));
        }
        if (!data.ok && data.error) {
          appendOutput(`[SSH Error] ${data.error}`, 'stderr');
        }
      }
    } catch (err: any) {
      appendOutput(`[Transport Error] ${err?.message || 'Execution failed'}`, 'stderr');
    } finally {
      setIsExecuting(false);
    }
  };

  // Arrow Up / Arrow Down history & Enter dispatch
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommandSubmit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (commandHistory.length === 0) return;
      if (historyIndex === null) {
        setDraftCommand(inputCommand);
        const idx = commandHistory.length - 1;
        setHistoryIndex(idx);
        setInputCommand(commandHistory[idx]);
      } else if (historyIndex > 0) {
        const idx = historyIndex - 1;
        setHistoryIndex(idx);
        setInputCommand(commandHistory[idx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex === null) return;
      if (historyIndex < commandHistory.length - 1) {
        const idx = historyIndex + 1;
        setHistoryIndex(idx);
        setInputCommand(commandHistory[idx]);
      } else {
        setHistoryIndex(null);
        setInputCommand(draftCommand);
      }
    }
  };

  // Export Session Transcript (.txt audit file)
  const handleExportLog = () => {
    const header = [
      '=== NetToolkit Remote SSH & Network Console Audit Log ===',
      `Timestamp : ${new Date().toISOString()}`,
      `Mode      : ${connectionMode === 'live' ? `Live Local Agent (${agentWsUrl})` : `Simulated Lab Sandbox (${SANDBOX_PRESETS[sandboxPreset].label})`}`,
      `Target    : ${username}@${host}:${port}`,
      `Profile   : ${targetProfile === 'switch' ? 'Network Switch (Cisco/MikroTik)' : 'Linux / Kali'}`,
      `Status    : ${status}`,
      '=========================================================',
      '',
    ].join('\n');

    const body =
      output.length > 0
        ? output.map((line) => `[${line.timestamp}] ${line.text}`).join('\n')
        : '(Terminal buffer empty)';

    const blob = new Blob([header + body + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nettoolkit-ssh-console-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const quickChips = targetProfile === 'switch' ? SWITCH_QUICK_CHIPS : LINUX_QUICK_CHIPS;

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 overflow-hidden">
      {/* Compact Connection Setup Card */}
      <div className="bg-[#0d0d17] border-b border-white/10 px-4 py-3 space-y-2.5 shrink-0">
        {/* Top Row: Mode Segmented Toggle + Status Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Console connection mode"
            className="inline-flex p-0.5 rounded-xl bg-[#141424] border border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={connectionMode === 'live'}
              onClick={() => setConnectionMode('live')}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                connectionMode === 'live'
                  ? 'bg-cyan-600/25 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Live Agent (ws://127.0.0.1:8766)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={connectionMode === 'sandbox'}
              onClick={() => setConnectionMode('sandbox')}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                connectionMode === 'sandbox'
                  ? 'bg-purple-600/25 text-purple-300 border border-purple-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Simulated Lab Sandbox
            </button>
          </div>

          {/* Status Indicator Badge */}
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
              status === 'connected'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : status === 'connecting'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : 'bg-slate-800/70 border-white/10 text-slate-400'
            }`}
          >
            {status === 'connected' ? (
              <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
            ) : (
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  status === 'connecting' ? 'bg-amber-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
            )}
            <span>
              {status === 'connected'
                ? 'SSH Encrypted Connected'
                : status === 'connecting'
                ? 'Connecting...'
                : 'Disconnected'}
            </span>
          </div>
        </div>

        {/* Sandbox Presets Strip (shown in Sandbox mode for 1-tap Ubuntu / Kali / Cisco testing) */}
        {connectionMode === 'sandbox' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(Object.keys(SANDBOX_PRESETS) as SandboxPresetId[]).map((id) => {
              const preset = SANDBOX_PRESETS[id];
              const isSelected = sandboxPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectPreset(id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-purple-500/20 border-purple-500/40 text-purple-200'
                      : 'bg-[#141424] hover:bg-[#1c1c32] border-white/10 text-slate-300'
                  }`}
                >
                  {preset.profile === 'switch' ? (
                    <Network className="w-3 h-3 text-cyan-400 shrink-0" />
                  ) : (
                    <Cpu className="w-3 h-3 text-emerald-400 shrink-0" />
                  )}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Compact Form Row: Host/IP + Port (22) + Username + Connect */}
        <div className="grid grid-cols-12 gap-2 items-center">
          <div className="col-span-12 sm:col-span-5">
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              aria-label="Host or IP address"
              placeholder="Host or IP (e.g. 10.10.14.22)"
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#131322] border border-white/10 focus:border-cyan-500/50 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
            />
          </div>
          <div className="col-span-4 sm:col-span-2">
            <input
              type="number"
              value={port}
              min={1}
              max={65535}
              onChange={(e) => setPort(Number(e.target.value) || 22)}
              aria-label="SSH Port"
              placeholder="22"
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#131322] border border-white/10 focus:border-cyan-500/50 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
            />
          </div>
          <div className="col-span-8 sm:col-span-3">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-label="SSH Username"
              placeholder="Username"
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#131322] border border-white/10 focus:border-cyan-500/50 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
            />
          </div>
          <div className="col-span-12 sm:col-span-2">
            {status === 'connected' ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={status === 'connecting'}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plug className="w-3.5 h-3.5" />
                <span>{status === 'connecting' ? 'Connecting' : 'Connect'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Progressive Disclosure Accordion: Authentication & Bridge Settings */}
        <div className="rounded-xl bg-[#111120] border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setAuthAccordionOpen((prev) => !prev)}
            className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
              <span>Authentication &amp; Bridge Settings</span>
            </span>
            {authAccordionOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {authAccordionOpen && (
            <div className="px-3 pb-3 pt-1.5 border-t border-white/5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                  Password (Optional)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank for key or sandbox"
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0a0a14] border border-white/10 text-xs font-mono text-white focus:border-cyan-500/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                  Local WebSocket Agent URL
                </label>
                <input
                  type="text"
                  value={agentWsUrl}
                  onChange={(e) => setAgentWsUrl(e.target.value)}
                  placeholder="ws://127.0.0.1:8766"
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0a0a14] border border-white/10 text-xs font-mono text-white focus:border-cyan-500/50 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                  Private Key (PEM / OpenSSH Optional)
                </label>
                <textarea
                  rows={2}
                  value={privateKey}
                  onChange={(e) => setPrivateKey(e.target.value)}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0a14] border border-white/10 text-[11px] font-mono text-white focus:border-cyan-500/50 focus:outline-none resize-none"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Terminal Header Bar (Profile Switcher, Physical Clear Button, Export Log) */}
      <div className="px-4 py-2 bg-[#0b0e18] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <TermIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-[11px] font-mono text-slate-300 truncate">{statusNote}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quick Profile Toggle for Context-Aware Chips */}
          <div className="inline-flex rounded-lg bg-[#141424] border border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setTargetProfile('linux')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                targetProfile === 'linux'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Linux / Kali
            </button>
            <button
              type="button"
              onClick={() => setTargetProfile('switch')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                targetProfile === 'switch'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Switch
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setOutput([]);
              inputRef.current?.focus();
            }}
            aria-label="Clear terminal screen"
            title="Clear terminal screen"
            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#141424] hover:bg-[#1d1d34] border border-white/10 text-slate-300 hover:text-white text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>

          <button
            type="button"
            onClick={handleExportLog}
            aria-label="Export session log"
            title="Download session transcript (.txt)"
            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#141424] hover:bg-[#1d1d34] border border-white/10 text-cyan-300 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Log</span>
          </button>
        </div>
      </div>

      {/* Monospace Terminal Output Viewport (12px crisp monospace + auto-scroll) */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex-1 overflow-y-auto px-4 py-3 bg-[#060810] font-mono text-[12px] leading-relaxed space-y-1 select-text"
      >
        {output.length === 0 ? (
          <div className="text-slate-600 italic">Screen cleared. Enter a command or tap a quick action below.</div>
        ) : (
          output.map((line) => (
            <div
              key={line.id}
              className={`whitespace-pre-wrap break-words ${
                line.kind === 'command'
                  ? 'text-cyan-300 font-semibold pt-1'
                  : line.kind === 'stderr'
                  ? 'text-rose-400'
                  : line.kind === 'success'
                  ? 'text-emerald-400'
                  : line.kind === 'system'
                  ? 'text-amber-300'
                  : 'text-slate-200'
              }`}
            >
              {line.text}
            </div>
          ))
        )}
        <div ref={outputEndRef} />
      </div>

      {/* Scrollable Horizontal Quick Action Chips */}
      <div className="px-3 py-2 bg-[#0a0c15] border-t border-white/10 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {quickChips.map((chipCmd) => (
          <button
            key={chipCmd}
            type="button"
            onClick={() => handleCommandSubmit(chipCmd)}
            className="min-h-[32px] px-3 py-1 rounded-lg bg-[#131726] hover:bg-[#1c2238] border border-white/10 text-slate-200 hover:text-cyan-300 text-[11px] font-mono whitespace-nowrap transition-colors shrink-0 cursor-pointer"
          >
            {chipCmd}
          </button>
        ))}
      </div>

      {/* Command Input Bar with Up/Down History */}
      <div className="px-3 py-2 bg-[#0d0d17] border-t border-white/10 flex items-center gap-2 shrink-0">
        <span className="text-emerald-400 font-mono text-[12px] font-bold shrink-0">
          {targetProfile === 'switch' ? '#' : '$'}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={inputCommand}
          onChange={(e) => setInputCommand(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isExecuting}
          aria-label="Terminal command input"
          placeholder={
            targetProfile === 'switch'
              ? 'Enter Cisco/MikroTik command (e.g. show ip int brief, clear)...'
              : 'Enter shell command (e.g. nmap -sV, ip a, clear, cls)...'
          }
          className="flex-1 min-h-[38px] bg-transparent border-none outline-none text-white font-mono text-[12px] placeholder:text-slate-600 disabled:opacity-50"
        />

        {/* Touch-friendly Up/Down History Arrows */}
        <button
          type="button"
          onClick={() => {
            if (commandHistory.length === 0) return;
            const idx =
              historyIndex === null ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
            setHistoryIndex(idx);
            setInputCommand(commandHistory[idx]);
          }}
          aria-label="Previous command"
          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#141424] hover:bg-[#1d1d34] border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (historyIndex === null) return;
            if (historyIndex < commandHistory.length - 1) {
              const idx = historyIndex + 1;
              setHistoryIndex(idx);
              setInputCommand(commandHistory[idx]);
            } else {
              setHistoryIndex(null);
              setInputCommand(draftCommand);
            }
          }}
          aria-label="Next command"
          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#141424] hover:bg-[#1d1d34] border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => handleCommandSubmit()}
          disabled={isExecuting || !inputCommand.trim()}
          aria-label="Run command"
          className="min-h-[34px] px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <CornerDownLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
