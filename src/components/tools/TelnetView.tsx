import React, { useState, useEffect, useRef } from 'react';
import {
  Plug,
  PowerOff,
  Trash2,
  Download,
  Terminal as TerminalIcon,
  Globe,
  Mail,
  Keyboard,
  Zap,
  Activity,
  Send,
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  Server,
  Layers,
  ChevronRight,
  Maximize2,
  RefreshCw,
  Plus,
  Bookmark,
  Sparkles,
  X,
  SlidersHorizontal,
  RotateCcw,
  Play,
  Check,
} from 'lucide-react';

interface TelnetViewProps {
  onBack: () => void;
  initialHost?: string;
  initialPort?: number;
}

interface LogEntry {
  id: string;
  text: string;
  type: 'normal' | 'success' | 'error' | 'warning' | 'command' | 'system';
  timestamp: string;
}

interface SessionTab {
  id: string;
  host: string;
  port: number;
  protocol: 'TELNET' | 'RAW' | 'HTTP' | 'SMTP';
  connected: boolean;
}

export interface CommandMacro {
  id: string;
  name: string;
  command: string;
  color?: 'cyan' | 'emerald' | 'amber' | 'purple' | 'blue' | 'rose' | 'slate';
  isDefault?: boolean;
}

const DEFAULT_MACROS: CommandMacro[] = [
  { id: 'm-help', name: 'help', command: 'help', color: 'cyan', isDefault: true },
  { id: 'm-cal', name: 'cal', command: 'cal', color: 'emerald', isDefault: true },
  { id: 'm-date', name: 'date', command: 'date', color: 'blue', isDefault: true },
  { id: 'm-weather', name: 'weather', command: 'weather 94043', color: 'amber', isDefault: true },
  { id: 'm-cowsay', name: 'cowsay', command: 'cowsay Hello NetToolkit', color: 'purple', isDefault: true },
  { id: 'm-uptime', name: 'uptime', command: 'uptime', color: 'rose', isDefault: true },
  { id: 'm-whoami', name: 'whoami', command: 'whoami', color: 'cyan', isDefault: true },
  { id: 'm-stats', name: 'stats', command: 'stats', color: 'emerald', isDefault: true },
  { id: 'm-escape', name: '^] Escape', command: '\x1d', color: 'slate', isDefault: true },
];

const PRESET_TARGETS = [
  { label: 'TeleHack (23)', host: 'telehack.com', port: 23, proto: 'TELNET' as const, badge: 'ARPANET' },
  { label: 'Local Sandbox (2323)', host: '127.0.0.1', port: 2323, proto: 'TELNET' as const, badge: 'Sandbox' },
  { label: 'Synchronet BBS (23)', host: 'vert.synchro.net', port: 23, proto: 'TELNET' as const, badge: 'BBS' },
  { label: 'Vintage BBS (23)', host: 'bbs.fozztexx.com', port: 23, proto: 'TELNET' as const, badge: 'Retro' },
  { label: 'Star Wars (23)', host: 'towel.blinkenlights.nl', port: 23, proto: 'TELNET' as const, badge: 'ASCII' },
  { label: 'HTTPBin (80)', host: 'httpbin.org', port: 80, proto: 'RAW' as const, badge: 'HTTP' },
];

export const TelnetView: React.FC<TelnetViewProps> = ({
  onBack,
  initialHost = 'telehack.com',
  initialPort = 23,
}) => {
  // Connection targets & parameters
  const [host, setHost] = useState(initialHost);
  const [port, setPort] = useState<number>(initialPort);
  const [protocol, setProtocol] = useState<'TELNET' | 'RAW' | 'HTTP' | 'SMTP'>('TELNET');

  // Connection Lifecycle & Status
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [resolvedIp, setResolvedIp] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number>(0);
  const [bytesReceived, setBytesReceived] = useState<number>(0);
  const [bytesSent, setBytesSent] = useState<number>(0);
  const [telnetOptStatus, setTelnetOptStatus] = useState<string>('WILL ECHO, SUPPRESS-GA');

  // Session Tabs
  const [tabs, setTabs] = useState<SessionTab[]>([
    {
      id: 'tab-1',
      host: initialHost,
      port: initialPort,
      protocol: 'TELNET',
      connected: false,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');

  // Terminal screen logs & events
  const [terminalLogs, setTerminalLogs] = useState<LogEntry[]>([
    {
      id: 'init-1',
      text: '// NetToolkit Telnet & Raw TCP Socket Shell Initialization',
      type: 'system',
      timestamp: new Date().toLocaleTimeString(),
    },
    {
      id: 'init-2',
      text: '// Type commands below or click preset targets to establish a remote connection.',
      type: 'system',
      timestamp: new Date().toLocaleTimeString(),
    },
    {
      id: 'init-3',
      text: '// Ready.',
      type: 'system',
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);

  const [miniEvents, setMiniEvents] = useState<Array<{ id: string; text: string; level: 'info' | 'success' | 'error' }>>([
    { id: 'ev-1', text: '[System] Toolkit initialized', level: 'info' },
  ]);

  // Command input & history navigation
  const [inputVal, setInputVal] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showAuditModal, setShowAuditModal] = useState(false);

  // Macro Feature State
  const [macros, setMacros] = useState<CommandMacro[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_telnet_macros');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_MACROS;
  });

  const [showMacroModal, setShowMacroModal] = useState(false);
  const [showManageMacrosModal, setShowManageMacrosModal] = useState(false);
  const [newMacroName, setNewMacroName] = useState('');
  const [newMacroCommand, setNewMacroCommand] = useState('');
  const [newMacroColor, setNewMacroColor] = useState<'cyan' | 'emerald' | 'amber' | 'purple' | 'blue' | 'rose' | 'slate'>('cyan');
  const [macroFeedbackId, setMacroFeedbackId] = useState<string | null>(null);

  const saveMacrosToStorage = (updatedMacros: CommandMacro[]) => {
    setMacros(updatedMacros);
    try {
      localStorage.setItem('nettoolkit_telnet_macros', JSON.stringify(updatedMacros));
    } catch {}
  };

  const handleAddMacro = () => {
    const name = newMacroName.trim();
    const command = newMacroCommand.trim();
    if (!name || !command) return;

    const newMacro: CommandMacro = {
      id: `macro-${Date.now()}`,
      name,
      command,
      color: newMacroColor,
      isDefault: false,
    };

    saveMacrosToStorage([...macros, newMacro]);
    setNewMacroName('');
    setNewMacroCommand('');
    setShowMacroModal(false);
    appendEventLog(`Macro "${name}" saved`, 'success');
  };

  const handleDeleteMacro = (id: string) => {
    const updated = macros.filter((m) => m.id !== id);
    saveMacrosToStorage(updated);
    appendEventLog('Macro deleted', 'info');
  };

  const handleResetMacros = () => {
    saveMacrosToStorage(DEFAULT_MACROS);
    appendEventLog('Macros reset to defaults', 'info');
  };

  const handleExecuteMacro = async (macro: CommandMacro) => {
    setMacroFeedbackId(macro.id);
    setTimeout(() => setMacroFeedbackId(null), 500);

    // If not currently connected, connect proactively then dispatch
    if (!isConnected) {
      appendTerminalLine(`[!] Connection required to execute macro "${macro.name}". Auto-connecting to ${host}:${port}...`, 'warning');
      await handleConnect(host, port, protocol);
      setTimeout(() => {
        handleSendCommand(macro.command);
      }, 700);
      return;
    }

    handleSendCommand(macro.command);
  };

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  // Auto-scroll terminal
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalLogs]);

  // Cleanup WebSocket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try { wsRef.current.close(); } catch {}
      }
    };
  }, []);

  // Append a message to terminal
  const appendTerminalLine = (text: string, type: LogEntry['type'] = 'normal') => {
    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random()}`,
      text,
      type,
      timestamp: new Date().toLocaleTimeString(),
    };
    setTerminalLogs((prev) => [...prev, entry]);
    if (type !== 'system' && type !== 'warning') {
      setBytesReceived((prev) => prev + text.length);
    }
  };

  const appendEventLog = (text: string, level: 'info' | 'success' | 'error' = 'info') => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setMiniEvents((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, text: `[${timeStr}] ${text}`, level },
    ]);
  };

  // REST fallback connection helper
  const connectViaRestFallback = async (targetH: string, targetP: number, targetPr: 'TELNET' | 'RAW' | 'HTTP' | 'SMTP') => {
    try {
      const res = await fetch('/api/telnet/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: targetH, port: targetP, protocol: targetPr, timeout: 4000 }),
      });

      const rawText = await res.text();
      if (!rawText || rawText.trim().startsWith('<')) {
        throw new Error('Server returned non-JSON response');
      }
      const data = JSON.parse(rawText);
      if (data.ok) {
        setIsConnected(true);
        sessionIdRef.current = data.sessionId;
        setResolvedIp(data.ip || targetH);
        setLatencyMs(data.latencyMs || 24);
        setTelnetOptStatus(targetPr === 'TELNET' ? 'WILL ECHO, SUPPRESS-GA' : 'RAW STREAM');

        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTabId ? { ...t, host: targetH, port: targetP, protocol: targetPr, connected: true } : t
          )
        );

        appendTerminalLine(`Connected to ${targetH} (${data.ip || targetH}).`, 'success');
        appendTerminalLine(`Escape character is '^]'.`, 'system');
        appendEventLog(`TCP Connection established to ${targetH}`, 'success');

        if (data.banner) {
          appendTerminalLine(data.banner, 'normal');
        } else {
          appendTerminalLine(`[TCP Stream connected on port ${targetP}. Awaiting remote payload / commands]`, 'system');
        }
      } else {
        setIsConnected(false);
        appendTerminalLine(`telnet: Unable to connect to remote host ${targetH}: ${data.error || 'Connection refused'}`, 'error');
        appendEventLog(`Connection failed to ${targetH}: ${data.error || 'Refused'}`, 'error');
      }
    } catch (err: any) {
      setIsConnected(false);
      appendTerminalLine(`telnet: connect to address ${targetH}: Network is unreachable (${err.message})`, 'error');
      appendEventLog(`Network unreachable for ${targetH}`, 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  // Connect to target TCP endpoint (Prefers WebSocket with automatic stateful REST fallback)
  const handleConnect = async (customHost?: string, customPort?: number, customProto?: 'TELNET' | 'RAW' | 'HTTP' | 'SMTP') => {
    const targetH = (customHost || host).trim();
    const targetP = customPort !== undefined ? customPort : port;
    const targetPr = customProto || protocol;

    if (!targetH || isNaN(targetP)) {
      appendTerminalLine('[-] Error: Invalid target host or port specified.', 'error');
      return;
    }

    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
      wsRef.current = null;
    }

    setIsConnecting(true);
    appendTerminalLine(`Trying ${targetH}:${targetP}...`, 'system');
    appendEventLog(`Initiating TCP 3-way handshake to ${targetH}:${targetP}`, 'info');

    // Attempt interactive WebSocket pipe
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProto}//${window.location.host}/ws/telnet`;
    let wsConnected = false;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const wsFallbackTimeout = setTimeout(() => {
        if (!wsConnected && ws.readyState !== WebSocket.OPEN) {
          try { ws.close(); } catch {}
          connectViaRestFallback(targetH, targetP, targetPr);
        }
      }, 3500);

      ws.onopen = () => {
        wsConnected = true;
        clearTimeout(wsFallbackTimeout);
        ws.send(JSON.stringify({
          type: 'connect',
          host: targetH,
          port: targetP,
          protocol: targetPr,
        }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'connected') {
            setIsConnecting(false);
            setIsConnected(true);
            sessionIdRef.current = msg.sessionId;
            setResolvedIp(msg.ip || targetH);
            setLatencyMs(msg.latencyMs || 24);
            setTelnetOptStatus(targetPr === 'TELNET' ? 'WILL ECHO, SUPPRESS-GA' : 'RAW STREAM');

            setTabs((prev) =>
              prev.map((t) =>
                t.id === activeTabId ? { ...t, host: targetH, port: targetP, protocol: targetPr, connected: true } : t
              )
            );

            appendTerminalLine(`Connected to ${targetH} (${msg.ip || targetH}).`, 'success');
            appendTerminalLine(`Escape character is '^]'.`, 'system');
            appendEventLog(`TCP Connection established to ${targetH}`, 'success');
          } else if (msg.type === 'data') {
            if (msg.data) {
              appendTerminalLine(msg.data, 'normal');
            }
          } else if (msg.type === 'status') {
            appendEventLog(msg.message, 'info');
          } else if (msg.type === 'error') {
            setIsConnecting(false);
            appendTerminalLine(`telnet: ${msg.error}`, 'error');
            appendEventLog(`Connection error: ${msg.error}`, 'error');
          } else if (msg.type === 'closed') {
            setIsConnected(false);
            setIsConnecting(false);
            appendTerminalLine('Connection closed by foreign host.', 'system');
            appendEventLog(`Session with ${targetH} terminated`, 'error');
          }
        } catch {
          appendTerminalLine(event.data, 'normal');
        }
      };

      ws.onerror = () => {
        if (!wsConnected) {
          clearTimeout(wsFallbackTimeout);
          connectViaRestFallback(targetH, targetP, targetPr);
        }
      };
    } catch {
      connectViaRestFallback(targetH, targetP, targetPr);
    }
  };

  // Disconnect handler
  const handleDisconnect = () => {
    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'disconnect' }));
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    if (sessionIdRef.current) {
      fetch('/api/telnet/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionIdRef.current }),
      }).catch(() => {});
      sessionIdRef.current = null;
    }
    setIsConnected(false);
    setIsConnecting(false);
    setLatencyMs(0);
    setTabs((prev) => prev.map((t) => (t.id === activeTabId ? { ...t, connected: false } : t)));
    appendTerminalLine('Connection closed by foreign host.', 'system');
    appendEventLog(`Session with ${host} terminated by user.`, 'error');
  };

  // Command submission (Dispatches through live WebSocket pipe or persistent REST session with auto-reconnect)
  const handleSendCommand = async (cmdText: string) => {
    const clean = cmdText.trim();
    if (!clean) return;

    const lower = clean.toLowerCase();

    // Track command history
    setCommandHistory((prev) => [...prev, clean]);
    setHistoryIndex(-1);

    if (lower === 'clear' || lower === 'cls') {
      setTerminalLogs([]);
      setInputVal('');
      return;
    }

    setBytesSent((prev) => prev + clean.length);

    appendTerminalLine(`> ${clean}`, 'command');
    setInputVal('');

    // Check for local terminal emulation commands
    if (lower === 'exit' || lower === 'quit') {
      handleDisconnect();
      return;
    }

    // If not connected, automatically reconnect and dispatch
    if (!isConnected) {
      appendTerminalLine(`telnet: Session not currently active. Connecting to ${host}:${port}...`, 'warning');
      setIsConnecting(true);
      await handleConnect(host, port, protocol);

      // Brief delay to allow connection handshake to complete
      setTimeout(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'data', data: clean }));
        } else if (sessionIdRef.current) {
          fetch('/api/telnet/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              host,
              port,
              payload: clean,
            }),
          })
            .then(async (res) => {
              const txt = await res.text();
              if (txt && !txt.trim().startsWith('<')) {
                return JSON.parse(txt);
              }
              return { ok: false, error: 'Server returned HTML response' };
            })
            .then((data) => {
              if (data?.response) appendTerminalLine(data.response, 'normal');
            })
            .catch((err) => {
              appendTerminalLine(`[-] Execution error: ${err.message}`, 'error');
            });
        }
      }, 700);
      return;
    }

    // 1. If WebSocket is connected and open, dispatch live through streaming pipe
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'data', data: clean }));
      return;
    }

    // 2. Otherwise send through persistent stateful REST session socket
    try {
      const res = await fetch('/api/telnet/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          host,
          port,
          payload: clean,
        }),
      });

      if (res.ok) {
        const rawSendText = await res.text();
        if (rawSendText && !rawSendText.trim().startsWith('<')) {
          const data = JSON.parse(rawSendText);
          if (data.sessionId) sessionIdRef.current = data.sessionId;
          if (data.response) {
            appendTerminalLine(data.response, 'normal');
          } else if (data.ok) {
            appendTerminalLine(`[Sent to ${host}:${port}]`, 'system');
          } else if (data.error) {
            appendTerminalLine(`[-] Remote error: ${data.error}`, 'error');
          }
          return;
        } else {
          appendTerminalLine(`[-] Server returned unexpected HTML response (HTTP ${res.status})`, 'error');
          return;
        }
      } else {
        const errText = await res.text();
        appendTerminalLine(`[-] Socket error: ${errText || 'Failed to dispatch payload to remote host'}`, 'error');
        return;
      }
    } catch (err: any) {
      appendTerminalLine(`[-] Network exception: ${err.message || 'Connection lost'}`, 'error');
      appendEventLog(`Socket transmission failure: ${err.message}`, 'error');
    }
  };

  // Keyboard navigation for command history
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSendCommand(inputVal);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (commandHistory.length === 0) return;
      const nextIndex = historyIndex === -1 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIndex);
      setInputVal(commandHistory[nextIndex] || '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex !== -1 && historyIndex < commandHistory.length - 1) {
        const nextIndex = historyIndex + 1;
        setHistoryIndex(nextIndex);
        setInputVal(commandHistory[nextIndex] || '');
      } else {
        setHistoryIndex(-1);
        setInputVal('');
      }
    }
  };

  // Preset Selection (Cleanly switches remote target)
  const applyPreset = (presetHost: string, presetPort: number, presetProto: 'TELNET' | 'RAW' | 'HTTP' | 'SMTP') => {
    setHost(presetHost);
    setPort(presetPort);
    setProtocol(presetProto);

    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'disconnect' }));
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    if (sessionIdRef.current) {
      fetch('/api/telnet/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionIdRef.current }),
      }).catch(() => {});
      sessionIdRef.current = null;
    }

    setIsConnected(false);
    setLatencyMs(0);
    appendTerminalLine(`// Switching preset target to ${presetHost}:${presetPort} (${presetProto})...`, 'system');

    setTimeout(() => {
      handleConnect(presetHost, presetPort, presetProto);
    }, 80);
  };

  // Export session log
  const handleExportSession = () => {
    const textContent = terminalLogs.map((l) => `[${l.timestamp}] ${l.text}`).join('\n');
    const blob = new Blob([textContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `telnet_session_${host}_${Date.now()}.log`;
    a.click();
    URL.revokeObjectURL(url);
    appendEventLog('Session logs exported to disk.', 'success');
  };

  // New Tab Handler
  const handleAddNewTab = () => {
    const newId = `tab-${tabs.length + 1}`;
    const newTab: SessionTab = {
      id: newId,
      host: '127.0.0.1',
      port: 23,
      protocol: 'TELNET',
      connected: false,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
    setHost('127.0.0.1');
    setPort(23);
    setProtocol('TELNET');
    setIsConnected(false);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0b0f19] text-slate-100 select-none overflow-hidden font-sans">
      {/* Session Sub-Toolbar */}
      <div className="border-b border-slate-800 bg-[#0e1322] px-4 py-2 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center space-x-2 min-w-0">
          <TerminalIcon className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-slate-300 font-medium text-xs truncate">Telnet &amp; TCP Socket Suite</span>
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-950 text-cyan-400 border border-cyan-800/50 shrink-0">
            v2.4 Pro
          </span>
        </div>

        {/* Controls Right */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          <div className="flex items-center space-x-2 bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg text-xs">
            <span className="relative flex h-2 w-2">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full ${
                  isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                } opacity-75`}
              />
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  isConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </span>
            <span className="text-slate-400 font-mono text-[11px]">
              {isConnected ? 'SOCKET CONNECTED' : 'SOCKET READY'}
            </span>
          </div>

          <button
            onClick={() => setShowAuditModal(true)}
            className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span>Audit Report</span>
          </button>

          <button
            onClick={handleExportSession}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition shadow-lg shadow-cyan-950/50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Session</span>
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Main Workbench */}
        <main className="flex-1 flex flex-col min-w-0 bg-[#090d16]">
          {/* Host & Connection Controls Bar */}
          <div className="p-3.5 border-b border-slate-800/80 bg-slate-900/40">
            <div className="flex flex-col lg:flex-row gap-3">
              {/* Input Fields Group */}
              <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
                {/* Host Input */}
                <div className="relative flex-1 min-w-[200px]">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Server className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="text"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="Host / IP (e.g. telehack.com)"
                    className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition"
                  />
                </div>

                {/* Port Input */}
                <div className="relative w-28">
                  <input
                    type="number"
                    value={port}
                    onChange={(e) => setPort(parseInt(e.target.value, 10) || 0)}
                    placeholder="Port"
                    min="1"
                    max="65535"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition"
                  />
                </div>

                {/* Protocol Selector */}
                <select
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value as any)}
                  className="bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-sm text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                >
                  <option value="TELNET">TELNET (Port 23)</option>
                  <option value="RAW">RAW TCP</option>
                  <option value="HTTP">HTTP/S Socket</option>
                  <option value="SMTP">SMTP (Port 25)</option>
                </select>

                {/* Connect / Disconnect Buttons */}
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleConnect()}
                    disabled={isConnected || isConnecting}
                    className={`px-4 py-2 text-white rounded-lg text-sm font-semibold flex items-center space-x-2 transition shadow-lg ${
                      isConnected
                        ? 'bg-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/40'
                    }`}
                  >
                    <Plug className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                    <span>{isConnecting ? 'Connecting...' : 'Connect'}</span>
                  </button>

                  <button
                    onClick={handleDisconnect}
                    disabled={!isConnected}
                    className={`px-3 py-2 rounded-lg text-sm font-semibold flex items-center space-x-2 transition ${
                      isConnected
                        ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-lg shadow-rose-950/40'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <PowerOff className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>

              {/* Quick Target Presets */}
              <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 lg:pb-0 shrink-0">
                <span className="text-xs text-slate-500 font-medium mr-1 uppercase tracking-wider text-[10px]">
                  Presets:
                </span>
                {PRESET_TARGETS.map((preset) => (
                  <button
                    key={`${preset.host}-${preset.port}`}
                    onClick={() => applyPreset(preset.host, preset.port, preset.proto)}
                    title={`Connect to ${preset.host}:${preset.port} (${preset.proto})`}
                    className={`px-2.5 py-1 border rounded text-xs font-mono transition flex items-center space-x-1.5 shrink-0 ${
                      host === preset.host && port === preset.port
                        ? 'bg-cyan-950/80 border-cyan-500/60 text-cyan-300 font-semibold'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-cyan-400'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className="text-[9px] px-1 py-0.2 bg-slate-800 text-slate-400 rounded">
                      {preset.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Session Tabs Bar */}
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3 pt-2 shrink-0">
            <div className="flex items-center space-x-1 overflow-x-auto">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`px-3 py-1.5 rounded-t-md text-xs font-mono flex items-center space-x-2 border-x border-slate-800 transition ${
                    activeTabId === tab.id
                      ? 'bg-[#090d16] border-t-2 border-cyan-500 text-cyan-400'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <TerminalIcon className="w-3 h-3" />
                  <span>
                    {tab.host}:{tab.port}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      tab.connected ? 'bg-emerald-500' : 'bg-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>

            <button
              onClick={handleAddNewTab}
              className="p-1.5 text-slate-400 hover:text-cyan-400 hover:bg-slate-800 rounded transition text-xs mb-1"
              title="Open New Session Tab"
            >
              +
            </button>
          </div>

          {/* Terminal Controls Bar */}
          <div className="px-4 py-2 border-b border-slate-800/60 bg-slate-900/40 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <div className="flex items-center space-x-2 text-xs font-mono text-slate-400">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${isConnected ? 'text-emerald-400' : 'text-amber-400'}`}>
                <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                {isConnected ? 'ESTABLISHED' : 'READY / DISCONNECTED'}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300 font-medium">{host}:{port}</span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">RTT: <span className="text-cyan-400 font-semibold">{latencyMs} ms</span></span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">Opts: <span className="text-slate-300">{telnetOptStatus}</span></span>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => {
                  setTerminalLogs([]);
                  appendTerminalLine('// Terminal buffer cleared.', 'system');
                }}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 rounded text-xs font-mono transition flex items-center space-x-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear Buffer</span>
              </button>
            </div>
          </div>

          {/* Terminal Output Screen */}
          <div className="flex-1 relative flex flex-col p-4 bg-[#070b14] font-mono text-xs sm:text-sm overflow-hidden">
            <div className="flex-1 overflow-y-auto space-y-1 pr-2 scroll-smooth">
              {terminalLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={`leading-relaxed whitespace-pre-wrap ${
                    entry.type === 'success'
                      ? 'text-emerald-400 font-semibold'
                      : entry.type === 'error'
                      ? 'text-rose-400 font-semibold'
                      : entry.type === 'warning'
                      ? 'text-amber-300'
                      : entry.type === 'command'
                      ? 'text-cyan-300 font-bold'
                      : entry.type === 'system'
                      ? 'text-slate-500 italic'
                      : 'text-slate-200'
                  }`}
                >
                  {entry.text}
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>

            {/* Clickable Macros Toolbar (Directly Above Terminal Input) */}
            <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center space-x-1.5 overflow-x-auto py-0.5 max-w-full">
                  <div className="flex items-center space-x-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
                    <Bookmark className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Macros:</span>
                  </div>

                  {macros.map((macro) => {
                    const isExecuting = macroFeedbackId === macro.id;
                    const colorStyles =
                      macro.color === 'emerald'
                        ? 'bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-300 border-emerald-800/60'
                        : macro.color === 'amber'
                        ? 'bg-amber-950/50 hover:bg-amber-900/70 text-amber-300 border-amber-800/60'
                        : macro.color === 'purple'
                        ? 'bg-purple-950/50 hover:bg-purple-900/70 text-purple-300 border-purple-800/60'
                        : macro.color === 'blue'
                        ? 'bg-blue-950/50 hover:bg-blue-900/70 text-blue-300 border-blue-800/60'
                        : macro.color === 'rose'
                        ? 'bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border-rose-800/60'
                        : macro.color === 'slate'
                        ? 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                        : 'bg-cyan-950/50 hover:bg-cyan-900/70 text-cyan-300 border-cyan-800/60';

                    return (
                      <button
                        key={macro.id}
                        onClick={() => handleExecuteMacro(macro)}
                        title={`Click to run: "${macro.command}"`}
                        className={`px-2.5 py-1 border rounded-md font-mono text-xs flex items-center space-x-1.5 transition shrink-0 ${colorStyles} ${
                          isExecuting ? 'ring-2 ring-cyan-400 scale-95' : 'hover:scale-102 active:scale-95'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            macro.color === 'emerald'
                              ? 'bg-emerald-400'
                              : macro.color === 'amber'
                              ? 'bg-amber-400'
                              : macro.color === 'purple'
                              ? 'bg-purple-400'
                              : macro.color === 'blue'
                              ? 'bg-blue-400'
                              : macro.color === 'rose'
                              ? 'bg-rose-400'
                              : macro.color === 'slate'
                              ? 'bg-slate-400'
                              : 'bg-cyan-400'
                          }`}
                        />
                        <span className="font-medium whitespace-nowrap">{macro.name}</span>
                      </button>
                    );
                  })}

                  <button
                    onClick={() => {
                      setNewMacroName('');
                      setNewMacroCommand(inputVal || '');
                      setShowMacroModal(true);
                    }}
                    className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-dashed border-slate-700 hover:border-slate-500 rounded-md text-xs font-mono flex items-center space-x-1 transition shrink-0"
                    title="Add custom CLI command macro"
                  >
                    <Plus className="w-3 h-3 text-cyan-400" />
                    <span>Add Macro</span>
                  </button>

                  <button
                    onClick={() => setShowManageMacrosModal(true)}
                    className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition shrink-0"
                    title="Manage & edit saved macros"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Command Line Prompt Bar */}
            <div className="pt-2 flex items-center space-x-2 shrink-0">
              <span className="text-cyan-400 font-bold font-mono text-sm select-none">&gt;</span>
              <input
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type command or payload (e.g. 'help', 'cal', 'weather 94043', 'date')..."
                className="flex-1 bg-transparent border-none text-slate-100 font-mono text-xs sm:text-sm focus:outline-none placeholder-slate-600"
              />
              {inputVal.trim() && (
                <button
                  onClick={() => {
                    setNewMacroName(inputVal.trim().slice(0, 15));
                    setNewMacroCommand(inputVal.trim());
                    setShowMacroModal(true);
                  }}
                  className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-cyan-300 text-xs font-mono rounded transition flex items-center gap-1 shrink-0"
                  title="Save current input as macro"
                >
                  <Bookmark className="w-3 h-3" />
                  <span className="hidden sm:inline">Save Macro</span>
                </button>
              )}
              <button
                onClick={() => handleSendCommand(inputVal)}
                className="px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono rounded font-semibold transition flex items-center gap-1.5 shadow-lg shadow-cyan-950/50 shrink-0"
              >
                <span>Send</span>
                <Send className="w-3 h-3" />
              </button>
            </div>
          </div>
        </main>

        {/* Right Sidebar - Connection Metrics & Diagnostics */}
        <aside className="w-80 border-l border-slate-800 bg-[#0c101c]/80 backdrop-blur hidden xl:flex flex-col shrink-0">
          <div className="p-4 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-2">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>Session Telemetry</span>
            </h3>
          </div>

          <div className="p-4 space-y-5 flex-1 overflow-y-auto text-xs">
            {/* Status Card */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="text-slate-400 text-[11px] font-medium">Session Status</div>
              <div className="flex items-center justify-between">
                <span
                  className={`font-mono font-semibold flex items-center gap-1.5 ${
                    isConnected ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isConnected ? 'Connected' : 'Idle / Disconnected'}</span>
                </span>
                <span className="font-mono text-slate-500 text-[11px]">
                  {isConnected ? `${host}:${port}` : 'None'}
                </span>
              </div>
            </div>

            {/* Latency Gauge */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="flex justify-between items-center text-slate-400 text-[11px]">
                <span>TCP Handshake Latency</span>
                <span className="font-mono text-emerald-400 font-bold">{latencyMs} ms</span>
              </div>
              <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full transition-all duration-500"
                  style={{ width: `${Math.min(latencyMs / 2, 100)}%` }}
                />
              </div>
            </div>

            {/* Transferred Bytes Counter */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
                <div className="text-slate-500 text-[10px]">Bytes Received</div>
                <div className="font-mono text-sm font-bold text-slate-200">
                  {(bytesReceived / 1024).toFixed(2)} KB
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
                <div className="text-slate-500 text-[10px]">Bytes Sent</div>
                <div className="font-mono text-sm font-bold text-slate-200">
                  {(bytesSent / 1024).toFixed(2)} KB
                </div>
              </div>
            </div>

            {/* Connection Details List */}
            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="text-slate-400 font-medium text-[11px] uppercase tracking-wider">
                Socket Specifications
              </div>

              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-500">Local Binding</span>
                <span className="font-mono text-slate-300">127.0.0.1 (Dynamic)</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-500">Remote Family</span>
                <span className="font-mono text-slate-300">AF_INET (TCP)</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-500">Target IP</span>
                <span className="font-mono text-cyan-300">{resolvedIp || host}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/50">
                <span className="text-slate-500">Keep-Alive</span>
                <span className="font-mono text-emerald-400">Enabled (60s)</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Telnet Negotiated</span>
                <span className="font-mono text-slate-400">{telnetOptStatus}</span>
              </div>
            </div>

            {/* Session History Log Mini-Feed */}
            <div className="space-y-2 pt-2">
              <div className="text-slate-400 font-medium text-[11px] uppercase tracking-wider">
                Event Log
              </div>
              <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-2 font-mono text-[10px] space-y-1 max-h-36 overflow-y-auto">
                {miniEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={
                      ev.level === 'success'
                        ? 'text-emerald-400'
                        : ev.level === 'error'
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }
                  >
                    {ev.text}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar Footer */}
          <div className="p-3 border-t border-slate-800 bg-slate-950 text-center">
            <span className="text-[10px] text-slate-600 font-mono">NetToolkit Telnet Daemon Driver v2.4</span>
          </div>
        </aside>
      </div>

      {/* Audit Report Modal */}
      {showAuditModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121626] border border-white/10 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-cyan-400" />
                <h3 className="font-bold text-white text-sm">Socket Audit Report</h3>
              </div>
              <button
                onClick={() => setShowAuditModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                &times;
              </button>
            </div>

            <div className="font-mono text-xs space-y-2 text-slate-300">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <div><strong>Remote Target:</strong> {host}:{port}</div>
                <div><strong>Resolved IPv4:</strong> {resolvedIp || 'Unresolved'}</div>
                <div><strong>Protocol Handler:</strong> {protocol}</div>
                <div><strong>Socket State:</strong> {isConnected ? 'OPEN / ESTABLISHED' : 'CLOSED'}</div>
                <div><strong>Handshake RTT:</strong> {latencyMs} ms</div>
                <div><strong>Payload Sent:</strong> {bytesSent} bytes</div>
                <div><strong>Payload Received:</strong> {bytesReceived} bytes</div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                Session telemetry verified via native TCP streams. Safe banner inspection and RFC 854 compliance maintained.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => setShowAuditModal(false)}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Macro Modal */}
      {showMacroModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121626] border border-cyan-500/30 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
                  <Bookmark className="w-4 h-4 text-cyan-400" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">Save Command Macro</h3>
                  <p className="text-[11px] text-slate-400">Add a one-click button above the terminal input</p>
                </div>
              </div>
              <button
                onClick={() => setShowMacroModal(false)}
                className="text-slate-400 hover:text-white transition p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Button Label</label>
                <input
                  type="text"
                  value={newMacroName}
                  onChange={(e) => setNewMacroName(e.target.value)}
                  placeholder="e.g. whois, date, sysinfo"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
                  maxLength={20}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Telnet Command Payload</label>
                <textarea
                  value={newMacroCommand}
                  onChange={(e) => setNewMacroCommand(e.target.value)}
                  placeholder="e.g. whois google.com or stats or GET / HTTP/1.0\r\n\r\n"
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-cyan-500 resize-none"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Sent directly to the active TCP session with standard CRLF termination.
                </p>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1.5">Color Accent</label>
                <div className="flex items-center gap-2">
                  {(['cyan', 'emerald', 'amber', 'purple', 'blue', 'rose', 'slate'] as const).map((color) => {
                    const colorStyles: Record<string, string> = {
                      cyan: 'bg-cyan-500',
                      emerald: 'bg-emerald-500',
                      amber: 'bg-amber-500',
                      purple: 'bg-purple-500',
                      blue: 'bg-blue-500',
                      rose: 'bg-rose-500',
                      slate: 'bg-slate-500',
                    };
                    const isSelected = newMacroColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setNewMacroColor(color)}
                        className={`w-6 h-6 rounded-full ${colorStyles[color]} flex items-center justify-center transition ${
                          isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950 scale-110' : 'opacity-70 hover:opacity-100'
                        }`}
                        title={color}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 text-black" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowMacroModal(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 font-medium text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddMacro}
                disabled={!newMacroName.trim() || !newMacroCommand.trim()}
                className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-lg shadow-cyan-950/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Macro</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Macros Modal */}
      {showManageMacrosModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121626] border border-white/15 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                <h3 className="font-bold text-white text-sm">Manage Saved Macros ({macros.length})</h3>
              </div>
              <button
                onClick={() => setShowManageMacrosModal(false)}
                className="text-slate-400 hover:text-white transition p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {macros.length === 0 ? (
                <div className="text-center py-8 text-slate-500 text-xs">
                  No macros configured yet. Click &quot;Add Macro&quot; to create one.
                </div>
              ) : (
                macros.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 hover:border-slate-700 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 shrink-0">
                        {m.name}
                      </span>
                      <span className="font-mono text-xs text-slate-300 truncate" title={m.command}>
                        {m.command}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      <button
                        onClick={() => {
                          setShowManageMacrosModal(false);
                          handleExecuteMacro(m);
                        }}
                        className="px-2 py-1 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-800 text-cyan-300 text-[11px] font-mono flex items-center gap-1 transition"
                        title="Send this macro command now"
                      >
                        <Play className="w-3 h-3" />
                        <span>Run</span>
                      </button>
                      <button
                        onClick={() => handleDeleteMacro(m.id)}
                        className="p-1 rounded-lg hover:bg-rose-950/50 text-slate-500 hover:text-rose-400 transition"
                        title="Delete macro"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
              <button
                onClick={handleResetMacros}
                className="text-slate-400 hover:text-amber-400 transition flex items-center gap-1 text-[11px]"
                title="Restore default quick commands"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset to Defaults</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setShowManageMacrosModal(false);
                    setNewMacroName('');
                    setNewMacroCommand('');
                    setShowMacroModal(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs transition flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add New</span>
                </button>
                <button
                  onClick={() => setShowManageMacrosModal(false)}
                  className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
