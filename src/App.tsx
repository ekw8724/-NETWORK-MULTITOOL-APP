import React, { useState, useCallback } from 'react';
import { DeviceFrame } from './components/DeviceFrame';
import { WifiSpeedDashboard } from './components/dashboard/WifiSpeedDashboard';
import { WifiNearbyView } from './components/dashboard/WifiNearbyView';
import { ToolGrid } from './components/ToolGrid';
import { SettingsView } from './components/SettingsView';
import { PingView } from './components/tools/PingView';
import { SpeedTestView } from './components/tools/SpeedTestView';
import { TerminalView } from './components/TerminalView';
import { TelnetView } from './components/tools/TelnetView';
import { PortScanView } from './components/tools/PortScanView';
import { TracerouteView } from './components/tools/TracerouteView';
import { DnsView } from './components/tools/DnsView';
import { SubnetCalcView } from './components/tools/SubnetCalcView';
import { HttpTlsView } from './components/tools/HttpTlsView';
import { WhoisView } from './components/tools/WhoisView';
import { LanWifiView } from './components/tools/LanWifiView';
import { MacLookupView } from './components/tools/MacLookupView';
import { AssetInventoryView } from './components/tools/AssetInventoryView';
import { RouterCheckView } from './components/tools/RouterCheckView';
import { DiagnosticPathSuiteView } from './components/tools/DiagnosticPathSuiteView';
import { AgentDocsView } from './components/tools/AgentDocsView';
import { VivaReportModal } from './components/VivaReportModal';
import { ToolId } from './types/network';
import { getRecentToolIds, recordRecentTool, RecentToolEntry } from './utils/recentTools';
import { LayoutGrid, ArrowLeft, Gauge, Settings, FolderPlus, ShieldCheck } from 'lucide-react';

export type NavRoute =
  | { screen: 'dashboard' }
  | { screen: 'wifi-nearby' }
  | { screen: 'tools' }
  | { screen: 'pro-tools' }
  | { screen: 'inventory' }
  | { screen: 'settings' }
  | { screen: 'tool'; toolId: ToolId; target?: string };

const TOOL_TITLES: Record<ToolId, string> = {
  ping: 'Ping Check',
  speedtest: 'Speed Test',
  ssh: 'Remote SSH',
  telnet: 'Telnet Console',
  portscan: 'Port Scan',
  traceroute: 'Traceroute',
  dns: 'DNS Lookup',
  ipcalc: 'IP Calculator',
  http: 'HTTP Check',
  tls: 'SSL / TLS Check',
  whois: 'WHOIS Lookup',
  lanscan: "Who's on Wi-Fi",
  wifi: 'Wi-Fi Monitor',
  mac: 'MAC Lookup',
  inventory: 'Inventory',
  router: 'Router Check',
  diagnostics: 'Path Suite',
  agentdocs: 'CLI Agent',
};

function getRouteTitle(route: NavRoute): string {
  switch (route.screen) {
    case 'dashboard':
      return 'NetToolkit';
    case 'wifi-nearby':
      return 'Wi-Fi & Nearby';
    case 'tools':
      return 'Tools';
    case 'pro-tools':
      return 'Pro Tools';
    case 'inventory':
      return 'Inventory';
    case 'settings':
      return 'Settings';
    case 'tool':
      return TOOL_TITLES[route.toolId] || 'Network Tool';
  }
}

export default function App() {
  const [history, setHistory] = useState<NavRoute[]>([{ screen: 'dashboard' }]);
  const [currentTarget, setCurrentTarget] = useState<string>('1.1.1.1');
  const [recentTools, setRecentTools] = useState<RecentToolEntry[]>(() => getRecentToolIds());
  const [isMobileView, setIsMobileView] = useState<boolean>(false);
  const [isVivaOpen, setIsVivaOpen] = useState<boolean>(false);
  const [logoError, setLogoError] = useState<boolean>(false);

  const currentRoute = history[history.length - 1] || { screen: 'dashboard' };
  const canGoBack = history.length > 1;

  const resolveTargetForTool = useCallback(
    (id: ToolId, explicitTarget?: string): string => {
      if (explicitTarget && explicitTarget.trim()) {
        return explicitTarget.trim();
      }
      if (id === 'speedtest') return 'Cloudflare';
      if (id === 'ssh') {
        if (!currentTarget || currentTarget === '1.1.1.1' || currentTarget === 'Cloudflare') {
          return '127.0.0.1';
        }
        return currentTarget;
      }
      if (id === 'router') {
        try {
          return localStorage.getItem('nettoolkit_house_router') || '192.168.1.1';
        } catch {
          return '192.168.1.1';
        }
      }
      if (id === 'dns' || id === 'whois' || id === 'http' || id === 'tls') {
        return currentTarget === '1.1.1.1' ? 'cloudflare.com' : currentTarget;
      }
      if (id === 'ipcalc') return '192.168.1.50';
      return currentTarget;
    },
    [currentTarget]
  );

  const pushRoute = useCallback(
    (nextRoute: NavRoute) => {
      setHistory((prev) => {
        const top = prev[prev.length - 1];
        if (
          top &&
          top.screen === nextRoute.screen &&
          (top.screen !== 'tool' ||
            (nextRoute.screen === 'tool' && top.toolId === nextRoute.toolId))
        ) {
          return prev;
        }
        return [...prev, nextRoute];
      });
    },
    []
  );

  const handleBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ screen: 'dashboard' }]));
  }, []);

  const selectRootTab = useCallback((tab: 'dashboard' | 'tools' | 'inventory') => {
    setHistory([{ screen: tab }]);
  }, []);

  const handleSelectTool = useCallback(
    (id: ToolId, target?: string) => {
      if (id === 'inventory') {
        setRecentTools(recordRecentTool('inventory'));
        pushRoute({ screen: 'inventory' });
        return;
      }
      const nextTarget = resolveTargetForTool(id, target);
      setCurrentTarget(nextTarget);
      setRecentTools(recordRecentTool(id));
      pushRoute({ screen: 'tool', toolId: id, target: nextTarget });
    },
    [pushRoute, resolveTargetForTool]
  );

  const renderActiveToolScreen = (toolId: ToolId, target?: string) => {
    const activeTarget = target || currentTarget;
    switch (toolId) {
      case 'ping':
        return <PingView onBack={handleBack} initialHost={activeTarget} />;
      case 'speedtest':
        return <SpeedTestView onBack={handleBack} />;
      case 'ssh': {
        const targetStr = activeTarget || '';
        let targetHost = targetStr;
        let targetPort = 22;

        if (targetStr.includes(':')) {
          const [h, p] = targetStr.split(':');
          targetHost = h;
          targetPort = Number(p) || 22;
        } else if (!targetStr || targetStr === '1.1.1.1' || targetStr === 'Cloudflare') {
          targetHost = '10.10.14.22';
          targetPort = 22;
        }

        return (
          <TerminalView
            host={targetHost}
            port={targetPort}
            user="kali"
            onDisconnect={handleBack}
          />
        );
      }
      case 'telnet':
        return <TelnetView onBack={handleBack} initialHost={activeTarget || 'telehack.com'} />;
      case 'portscan':
        return <PortScanView onBack={handleBack} initialHost={activeTarget} />;
      case 'traceroute':
        return <TracerouteView onBack={handleBack} initialHost={activeTarget} />;
      case 'dns':
        return (
          <DnsView
            onBack={handleBack}
            initialHost={activeTarget.includes('.') ? activeTarget : 'cloudflare.com'}
          />
        );
      case 'ipcalc':
        return <SubnetCalcView onBack={handleBack} />;
      case 'http':
        return (
          <HttpTlsView
            onBack={handleBack}
            defaultMode="http"
            initialTarget={activeTarget.includes('.') ? activeTarget : 'cloudflare.com'}
          />
        );
      case 'tls':
        return (
          <HttpTlsView
            onBack={handleBack}
            defaultMode="tls"
            initialTarget={activeTarget.includes('.') ? activeTarget : 'cloudflare.com'}
          />
        );
      case 'whois':
        return (
          <WhoisView
            onBack={handleBack}
            initialDomain={activeTarget.includes('.') ? activeTarget : 'cloudflare.com'}
          />
        );
      case 'lanscan':
        return <LanWifiView onBack={handleBack} defaultTab="lan" />;
      case 'wifi':
        return <LanWifiView onBack={handleBack} defaultTab="wifi" />;
      case 'mac':
        return (
          <MacLookupView
            onBack={handleBack}
            initialMac={
              /^[0-9a-fA-F:.\-]{6,20}$/.test((activeTarget || '').trim()) &&
              !/^\d{1,3}(\.\d{1,3}){3}$/.test((activeTarget || '').trim())
                ? activeTarget
                : undefined
            }
            onNavigateTool={(nextId, nextTgt) => handleSelectTool(nextId as ToolId, nextTgt)}
          />
        );
      case 'inventory':
        return (
          <AssetInventoryView
            onBack={handleBack}
            onNavigateTool={(nextId, nextTgt) => handleSelectTool(nextId as ToolId, nextTgt)}
          />
        );
      case 'router': {
        let fallbackRouter = '192.168.1.1';
        try {
          fallbackRouter = localStorage.getItem('nettoolkit_house_router') || '192.168.1.1';
        } catch {}
        return (
          <RouterCheckView
            onBack={handleBack}
            initialRouterIp={
              activeTarget.startsWith('192.') || activeTarget.startsWith('10.')
                ? activeTarget
                : fallbackRouter
            }
            onOpenTool={(nextId, nextTgt) => handleSelectTool(nextId as ToolId, nextTgt)}
          />
        );
      }
      case 'diagnostics':
        return (
          <DiagnosticPathSuiteView
            onBack={handleBack}
            onOpenTool={(nextId, nextTgt) => handleSelectTool(nextId as ToolId, nextTgt)}
            initialTarget={activeTarget.includes('.') ? activeTarget : 'cloudflare.com'}
          />
        );
      case 'agentdocs':
        return (
          <AgentDocsView
            onBack={handleBack}
            onOpenWifiMonitor={() => handleSelectTool('wifi')}
          />
        );
      default:
        return null;
    }
  };

  // Highlighted root bottom tab even when inside subpages of that section
  const activeBottomSection: 'dashboard' | 'tools' | 'inventory' = (() => {
    for (let i = history.length - 1; i >= 0; i--) {
      const r = history[i];
      if (r.screen === 'inventory' || (r.screen === 'tool' && r.toolId === 'inventory')) {
        return 'inventory';
      }
      if (r.screen === 'tools' || r.screen === 'pro-tools') return 'tools';
      if (r.screen === 'dashboard' || r.screen === 'wifi-nearby') return 'dashboard';
    }
    return 'dashboard';
  })();

  const pageTitle = getRouteTitle(currentRoute);

  return (
    <>
      <DeviceFrame
        isMobileView={isMobileView}
        onToggleView={() => setIsMobileView((prev) => !prev)}
      >
        <div className="w-full flex-1 flex flex-col bg-[#07070d]">
          {/* Single Consistent Top App Bar (16px Bold Title + Back Button on Subpages + Settings Action) */}
          <header className="w-full h-14 border-b border-white/10 bg-[#0b0b14]/95 backdrop-blur-md sticky top-0 z-30 shrink-0">
            <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {canGoBack && (
                  <button
                    onClick={handleBack}
                    aria-label="Go back"
                    className="min-h-[44px] min-w-[44px] -ml-2.5 flex items-center justify-center rounded-xl text-cyan-400 hover:text-cyan-300 hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => selectRootTab('dashboard')}
                  aria-label="NetToolkit Home"
                  className="rounded-lg overflow-hidden border border-cyan-500/30 bg-[#0b1322] shrink-0 cursor-pointer hover:border-cyan-400/60 transition-colors flex items-center justify-center"
                >
                  {!logoError ? (
                    <img
                      src="/assets/aistudio/image_2c946cee.png"
                      alt="NetToolkit"
                      onError={() => setLogoError(true)}
                      className={`${canGoBack ? 'w-7 h-7' : 'w-8 h-8'} object-cover block`}
                    />
                  ) : (
                    <span className={`${canGoBack ? 'w-7 h-7' : 'w-8 h-8'} flex items-center justify-center text-cyan-400`}>
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                  )}
                </button>
                <h1 className="text-[16px] font-bold tracking-tight text-white whitespace-nowrap">
                  {pageTitle}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Desktop Navigation Links (hidden on mobile or inside Phone Preview) */}
                {!isMobileView && (
                  <nav
                    aria-label="Primary desktop navigation"
                    className="hidden md:flex items-center gap-6 text-sm font-medium mr-2 shrink-0"
                  >
                    <button
                      onClick={() => selectRootTab('dashboard')}
                      className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeBottomSection === 'dashboard' && currentRoute.screen !== 'settings'
                          ? 'border-cyan-400 text-white'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Dashboard
                    </button>
                    <button
                      onClick={() => selectRootTab('tools')}
                      className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeBottomSection === 'tools' && currentRoute.screen !== 'settings'
                          ? 'border-cyan-400 text-white'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Tools
                    </button>
                    <button
                      onClick={() => selectRootTab('inventory')}
                      className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeBottomSection === 'inventory' && currentRoute.screen !== 'settings'
                          ? 'border-cyan-400 text-white'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Inventory
                    </button>
                  </nav>
                )}

                <button
                  onClick={() =>
                    currentRoute.screen === 'settings'
                      ? handleBack()
                      : pushRoute({ screen: 'settings' })
                  }
                  aria-label="Open Settings"
                  title="Settings"
                  className={`min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
                    currentRoute.screen === 'settings'
                      ? 'text-cyan-300 bg-cyan-500/15'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Active Screen Viewport */}
          <div className={`flex-1 flex flex-col ${isMobileView ? 'pb-16' : 'pb-16 md:pb-0'}`}>
            {currentRoute.screen === 'dashboard' && (
              <WifiSpeedDashboard
                recentTools={recentTools}
                onOpenTool={handleSelectTool}
                onOpenWifiPage={() => pushRoute({ screen: 'wifi-nearby' })}
                onOpenToolsPage={() => pushRoute({ screen: 'tools' })}
              />
            )}

            {currentRoute.screen === 'wifi-nearby' && (
              <WifiNearbyView onOpenTool={handleSelectTool} />
            )}

            {currentRoute.screen === 'tools' && (
              <ToolGrid
                mode="everyday"
                onSelectTool={handleSelectTool}
                onOpenProTools={() => pushRoute({ screen: 'pro-tools' })}
              />
            )}

            {currentRoute.screen === 'pro-tools' && (
              <ToolGrid
                mode="pro"
                onSelectTool={handleSelectTool}
                onOpenProTools={() => pushRoute({ screen: 'pro-tools' })}
              />
            )}

            {currentRoute.screen === 'inventory' && (
              <AssetInventoryView
                onBack={handleBack}
                onNavigateTool={(nextId, nextTgt) => handleSelectTool(nextId as ToolId, nextTgt)}
              />
            )}

            {currentRoute.screen === 'settings' && (
              <SettingsView
                isMobileView={isMobileView}
                onToggleMobileView={() => setIsMobileView((prev) => !prev)}
                onOpenViva={() => setIsVivaOpen(true)}
                onOpenTool={handleSelectTool}
                onClearedRecent={() => setRecentTools(getRecentToolIds())}
              />
            )}

            {currentRoute.screen === 'tool' &&
              renderActiveToolScreen(currentRoute.toolId, currentRoute.target)}
          </div>

          {/* Fixed Clean 3-Icon Bottom Navigation Bar (Dashboard, Tools, Inventory) */}
          <nav
            aria-label="Primary bottom navigation"
            className={`${
              isMobileView ? 'sticky bottom-0 left-0 right-0' : 'md:hidden fixed bottom-0 left-0 right-0'
            } z-40 h-14 bg-[#0b0b14]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-3 items-center shrink-0`}
          >
            <button
              onClick={() => selectRootTab('dashboard')}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeBottomSection === 'dashboard' && currentRoute.screen !== 'settings'
                  ? 'text-cyan-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Gauge className="w-5 h-5" />
              <span>Dashboard</span>
            </button>

            <button
              onClick={() => selectRootTab('tools')}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeBottomSection === 'tools' && currentRoute.screen !== 'settings'
                  ? 'text-cyan-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span>Tools</span>
            </button>

            <button
              onClick={() => selectRootTab('inventory')}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeBottomSection === 'inventory' && currentRoute.screen !== 'settings'
                  ? 'text-cyan-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderPlus className="w-5 h-5" />
              <span>Inventory</span>
            </button>
          </nav>
        </div>
      </DeviceFrame>

      <VivaReportModal
        isOpen={isVivaOpen}
        onClose={() => setIsVivaOpen(false)}
      />
    </>
  );
}
