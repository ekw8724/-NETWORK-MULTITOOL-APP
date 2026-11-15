import React, { useState, useEffect } from 'react';
import {
  Activity,
  GitFork,
  Terminal,
  Radio,
  Scan,
  Network,
  Globe,
  Code2,
  ShieldCheck,
  FileText,
  Wifi,
  Cpu,
  Binary,
  Gauge,
  Router,
  ChevronRight,
  X,
  FolderPlus,
  BookOpen,
  Sliders,
  Search,
} from 'lucide-react';
import { TOOL_CATALOG } from '../data/toolCatalog';
import { ToolId } from '../types/network';
import { TargetInputField } from './TargetInputField';
import { validateNetworkTarget } from '../utils/targetValidator';

interface ToolGridProps {
  mode: 'everyday' | 'pro';
  onSelectTool: (id: ToolId, target?: string) => void;
  onOpenProTools: () => void;
}

interface CustomTarget {
  target: string;
  type: string;
}

const TOOLS_SEARCH_STORAGE_KEY = 'nettoolkit_tools_search';
const EVERYDAY_TOOL_IDS: ToolId[] = ['router', 'lanscan', 'speedtest', 'ping'];

const CONCISE_LABELS: Partial<Record<ToolId, { title: string; desc: string }>> = {
  router: {
    title: 'Router Check',
    desc: 'Test home router gateway speed and status',
  },
  lanscan: {
    title: "Who's on Wi-Fi",
    desc: 'See phones, TVs, and laptops on your network',
  },
  speedtest: {
    title: 'Speed Test',
    desc: 'Measure download, upload, and latency',
  },
  ping: {
    title: 'Ping Check',
    desc: 'Check if a website or server is reachable',
  },
  dns: {
    title: 'DNS Lookup',
    desc: 'Query A, AAAA, MX, TXT, and NS records',
  },
  portscan: {
    title: 'Port Scan',
    desc: 'Check open TCP services on a host',
  },
  mac: {
    title: 'MAC Vendor Lookup',
    desc: 'Identify hardware brand from a MAC address',
  },
  traceroute: {
    title: 'Traceroute',
    desc: 'Inspect hop-by-hop network path',
  },
  ssh: {
    title: 'Remote SSH & Console',
    desc: 'Ubuntu, Kali, Cisco & MikroTik terminal',
  },
  telnet: {
    title: 'Telnet Console',
    desc: 'Raw TCP terminal session',
  },
  http: {
    title: 'HTTP Check',
    desc: 'Inspect web status codes and headers',
  },
  tls: {
    title: 'TLS Certificate',
    desc: 'Check SSL expiry, chain, and cipher',
  },
  whois: {
    title: 'WHOIS Lookup',
    desc: 'Domain registrar and owner details',
  },
  wifi: {
    title: 'Wi-Fi Monitor',
    desc: 'Link quality, signal, and channels',
  },
  inventory: {
    title: 'Device Inventory',
    desc: 'Saved hardware assets and notes',
  },
  ipcalc: {
    title: 'IP Calculator',
    desc: 'CIDR subnet masks and host ranges',
  },
  diagnostics: {
    title: 'Path Suite',
    desc: 'Visual MTR, Multi-DNS, and pipeline checks',
  },
  agentdocs: {
    title: 'Local CLI Agent',
    desc: 'Download 802.11 wireless scanner binary',
  },
};

export const ToolGrid: React.FC<ToolGridProps> = ({
  mode,
  onSelectTool,
  onOpenProTools,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    try {
      return localStorage.getItem(TOOLS_SEARCH_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [targetInput, setTargetInput] = useState('');
  const [houseRouterIp, setHouseRouterIp] = useState('192.168.1.1');
  const [customTargets, setCustomTargets] = useState<CustomTarget[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_custom_targets');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const savedRouter = localStorage.getItem('nettoolkit_house_router');
      if (savedRouter) setHouseRouterIp(savedRouter);
    } catch {}
  }, []);

  const updateSearchQuery = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    try {
      if (nextQuery) {
        localStorage.setItem(TOOLS_SEARCH_STORAGE_KEY, nextQuery);
      } else {
        localStorage.removeItem(TOOLS_SEARCH_STORAGE_KEY);
      }
    } catch {}
  };

  const saveCustomTargetsToStorage = (updated: CustomTarget[]) => {
    setCustomTargets(updated);
    try {
      localStorage.setItem('nettoolkit_custom_targets', JSON.stringify(updated));
    } catch {}
  };

  const handleSaveCustomTarget = (targetToSave: string, type: string) => {
    if (!targetToSave.trim()) return;
    const clean = targetToSave.trim();
    if (customTargets.some((t) => t.target.toLowerCase() === clean.toLowerCase())) {
      return;
    }
    saveCustomTargetsToStorage([...customTargets, { target: clean, type }]);
  };

  const handleRemoveCustomTarget = (e: React.MouseEvent, targetToRemove: string) => {
    e.stopPropagation();
    saveCustomTargetsToStorage(customTargets.filter((t) => t.target !== targetToRemove));
  };

  const currentValidation = validateNetworkTarget(targetInput);

  const handleToolClick = (toolId: ToolId) => {
    if (targetInput.trim()) {
      if (!currentValidation.isValid) {
        return;
      }
      onSelectTool(toolId, currentValidation.cleanHost || targetInput.trim());
    } else if (toolId === 'router') {
      onSelectTool('router', houseRouterIp);
    } else {
      onSelectTool(toolId);
    }
  };

  const getToolIcon = (iconName: string) => {
    switch (iconName) {
      case 'Activity':
        return <Activity className="w-4 h-4 text-cyan-400" />;
      case 'GitFork':
        return <GitFork className="w-4 h-4 text-purple-400" />;
      case 'Terminal':
        return <Terminal className="w-4 h-4 text-emerald-400" />;
      case 'Radio':
        return <Radio className="w-4 h-4 text-amber-400" />;
      case 'Scan':
        return <Scan className="w-4 h-4 text-cyan-400" />;
      case 'Network':
        return <Network className="w-4 h-4 text-purple-400" />;
      case 'Globe':
        return <Globe className="w-4 h-4 text-blue-400" />;
      case 'Code2':
        return <Code2 className="w-4 h-4 text-emerald-400" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-4 h-4 text-rose-400" />;
      case 'FileText':
        return <FileText className="w-4 h-4 text-slate-300" />;
      case 'Wifi':
        return <Wifi className="w-4 h-4 text-cyan-400" />;
      case 'Cpu':
        return <Cpu className="w-4 h-4 text-purple-400" />;
      case 'Binary':
        return <Binary className="w-4 h-4 text-amber-400" />;
      case 'Gauge':
        return <Gauge className="w-4 h-4 text-cyan-400" />;
      case 'Router':
        return <Router className="w-4 h-4 text-cyan-400" />;
      case 'FolderPlus':
        return <FolderPlus className="w-4 h-4 text-emerald-400" />;
      case 'BookOpen':
        return <BookOpen className="w-4 h-4 text-cyan-400" />;
      default:
        return <Activity className="w-4 h-4 text-purple-400" />;
    }
  };

  const isCurrentSaved = customTargets.some(
    (t) => t.target.toLowerCase() === targetInput.trim().toLowerCase()
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesToolQuery = (tool: (typeof TOOL_CATALOG)[number]) => {
    if (!normalizedQuery) return true;
    const label = CONCISE_LABELS[tool.id];
    const haystack = [
      label?.title || '',
      label?.desc || '',
      tool.name,
      tool.subtitle,
      tool.category,
      tool.id,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const everydayTools = EVERYDAY_TOOL_IDS.map((id) =>
    TOOL_CATALOG.find((t) => t.id === id)
  ).filter((t): t is NonNullable<typeof t> => Boolean(t));

  const advancedTools = TOOL_CATALOG.filter((t) => !EVERYDAY_TOOL_IDS.includes(t.id));

  const renderToolRow = (tool: (typeof TOOL_CATALOG)[number]) => {
    const label = CONCISE_LABELS[tool.id];
    return (
      <button
        key={tool.id}
        onClick={() => handleToolClick(tool.id)}
        className="w-full min-h-[60px] px-4 py-3 hover:bg-white/[0.03] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#18182b] flex items-center justify-center shrink-0">
            {getToolIcon(tool.iconName)}
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-white whitespace-nowrap">
              {label?.title || tool.name}
            </div>
            <div className="text-[11px] text-slate-400 leading-snug">
              {label?.desc || tool.subtitle}
            </div>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
      </button>
    );
  };

  const renderSearchBar = (placeholder: string) => (
    <div className="sticky top-14 z-20 bg-[#07070d]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-2.5">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => updateSearchQuery(e.target.value)}
            aria-label="Search network utilities"
            placeholder={placeholder}
            className="w-full min-h-[42px] pl-10 pr-10 py-2 rounded-xl bg-[#0f0f1b] border border-white/10 focus:border-cyan-500/50 focus:outline-none text-[13px] text-white placeholder:text-slate-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => updateSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  // PRO TOOLS SUBPAGE (Navigation history managed cleanly by App.tsx)
  if (mode === 'pro') {
    const filteredAdvancedTools = advancedTools.filter(matchesToolQuery);
    const discoveryTools = filteredAdvancedTools.filter((t) => t.category === 'Discovery');
    const reachabilityTools = filteredAdvancedTools.filter((t) => t.category === 'Reachability');
    const webAndOtherTools = filteredAdvancedTools.filter(
      (t) => t.category !== 'Discovery' && t.category !== 'Reachability'
    );

    return (
      <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
        {renderSearchBar('Filter Pro Tools by name or function...')}

        <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-5">
          {/* Optional Shared Target Bar */}
          <div className="space-y-2.5 p-4 rounded-2xl bg-[#0f0f1b] border border-white/10">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Target Host (Optional)
            </div>
            <TargetInputField
              value={targetInput}
              onChange={setTargetInput}
              onEnter={() => handleToolClick('ping')}
              showSaveButton={true}
              onSaveCustomTarget={handleSaveCustomTarget}
              isSaved={isCurrentSaved}
              placeholder="Host, IP, or domain (e.g. 1.1.1.1)"
            />

            <div className="flex items-center gap-2 overflow-x-auto text-xs pb-0.5">
              <button
                onClick={() => setTargetInput(houseRouterIp)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border transition-colors whitespace-nowrap font-mono cursor-pointer ${
                  targetInput === houseRouterIp
                    ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#151524] hover:bg-[#1e1e34] border-white/10 text-slate-300'
                }`}
              >
                Router ({houseRouterIp})
              </button>
              <button
                onClick={() => setTargetInput('1.1.1.1')}
                className={`min-h-[34px] px-3 py-1 rounded-lg border transition-colors whitespace-nowrap font-mono cursor-pointer ${
                  targetInput === '1.1.1.1'
                    ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#151524] hover:bg-[#1e1e34] border-white/10 text-slate-300'
                }`}
              >
                1.1.1.1
              </button>
              <button
                onClick={() => setTargetInput('cloudflare.com')}
                className={`min-h-[34px] px-3 py-1 rounded-lg border transition-colors whitespace-nowrap font-mono cursor-pointer ${
                  targetInput === 'cloudflare.com'
                    ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#151524] hover:bg-[#1e1e34] border-white/10 text-slate-300'
                }`}
              >
                cloudflare.com
              </button>

              {customTargets.map((item) => (
                <div
                  key={item.target}
                  onClick={() => setTargetInput(item.target)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border transition-colors whitespace-nowrap flex items-center gap-1.5 font-mono cursor-pointer ${
                    targetInput === item.target
                      ? 'bg-purple-950/60 text-purple-300 border-purple-500/40'
                      : 'bg-[#18182c] hover:bg-[#20203a] border-white/10 text-slate-200'
                  }`}
                >
                  <span>{item.target}</span>
                  <button
                    onClick={(e) => handleRemoveCustomTarget(e, item.target)}
                    className="text-slate-400 hover:text-rose-400 cursor-pointer"
                    title="Remove saved target"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {filteredAdvancedTools.length === 0 ? (
            <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 p-6 text-center space-y-2">
              <div className="text-[13px] font-medium text-white">
                No Pro Tools matched &ldquo;{searchQuery.trim()}&rdquo;
              </div>
              <div className="text-[11px] text-slate-400">
                Try searching for DNS, Port, MAC, SSH, Traceroute, or WHOIS.
              </div>
              <button
                type="button"
                onClick={() => updateSearchQuery('')}
                className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 text-xs font-medium cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : (
            <>
              {/* Categorized Full-Width Horizontal List Sections */}
              {reachabilityTools.length > 0 && (
                <section className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
                    Reachability &amp; Routing
                  </div>
                  <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
                    {reachabilityTools.map(renderToolRow)}
                  </div>
                </section>
              )}

              {discoveryTools.length > 0 && (
                <section className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
                    Discovery &amp; Hardware
                  </div>
                  <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
                    {discoveryTools.map(renderToolRow)}
                  </div>
                </section>
              )}

              {webAndOtherTools.length > 0 && (
                <section className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
                    Web, Security &amp; Terminals
                  </div>
                  <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
                    {webAndOtherTools.map(renderToolRow)}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // MAIN TOOLS VIEW (Persistent Search + Clean Horizontal List Rows + Pro Tools Entry)
  const matchingAllTools = normalizedQuery ? TOOL_CATALOG.filter(matchesToolQuery) : [];

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      {renderSearchBar('Search all network tools (e.g. Ping, DNS, MAC, SSH)...')}

      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-6">
        {normalizedQuery ? (
          <section className="space-y-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
              Matching Utilities ({matchingAllTools.length})
            </div>
            {matchingAllTools.length === 0 ? (
              <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 p-6 text-center space-y-2">
                <div className="text-[13px] font-medium text-white">
                  No tools matched &ldquo;{searchQuery.trim()}&rdquo;
                </div>
                <div className="text-[11px] text-slate-400">
                  Try searching for Ping, Speed Test, DNS, Port Scan, MAC, or Router.
                </div>
                <button
                  type="button"
                  onClick={() => updateSearchQuery('')}
                  className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 text-xs font-medium cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
                {matchingAllTools.map(renderToolRow)}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Everyday Essentials */}
            <section className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
                Everyday Checks
              </div>
              <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
                {everydayTools.map(renderToolRow)}
              </div>
            </section>

            {/* Subpage Link for Power Users & IT Diagnostics */}
            <section className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
                Engineering &amp; IT Diagnostics
              </div>
              <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 overflow-hidden">
                <button
                  onClick={onOpenProTools}
                  className="w-full min-h-[64px] px-4 py-3.5 hover:bg-white/[0.03] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                      <Sliders className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-white whitespace-nowrap">
                        Pro Tools ({advancedTools.length})
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">
                        DNS, Port scan, MAC lookup, SSH, Traceroute &amp; CLI Agent
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-purple-400 shrink-0" />
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
