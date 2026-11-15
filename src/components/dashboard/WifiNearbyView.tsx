import React, { useState, useEffect } from 'react';
import {
  Wifi,
  Radio,
  Plus,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  MapPin,
  Globe,
  Terminal,
  BookOpen,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  Lock,
  Sliders,
} from 'lucide-react';
import {
  wifiDiscoveryService,
  WifiDiscoveryState,
  GenuineWifiNetwork,
} from '../../services/wifiDiscoveryService';
import { ToolId } from '../../types/network';

interface WifiNearbyViewProps {
  onOpenTool: (id: ToolId, target?: string) => void;
}

export const WifiNearbyView: React.FC<WifiNearbyViewProps> = ({ onOpenTool }) => {
  const [wifiState, setWifiState] = useState<WifiDiscoveryState>(() =>
    wifiDiscoveryService.getState()
  );

  const [isEditingSsid, setIsEditingSsid] = useState(false);
  const [ssidInput, setSsidInput] = useState('');
  const [copiedSsid, setCopiedSsid] = useState<string | null>(null);
  const [switchNoticeNetwork, setSwitchNoticeNetwork] = useState<GenuineWifiNetwork | null>(null);

  // Add Hotspot Modal
  const [showAddHotspot, setShowAddHotspot] = useState(false);
  const [newSsidInput, setNewSsidInput] = useState('');
  const [newBandInput, setNewBandInput] = useState<'2.4 GHz' | '5 GHz' | '6 GHz'>('5 GHz');
  const [newSecurityInput, setNewSecurityInput] = useState('WPA2/WPA3-Personal');

  // Progressive disclosure for Advanced Discovery (GPS/WiGLE & Local CLI Agent)
  const [showAdvancedDiscovery, setShowAdvancedDiscovery] = useState(false);
  const [showManualCoords, setShowManualCoords] = useState(false);

  // GPS & WiGLE state
  const [gpsLat, setGpsLat] = useState('4.9016');
  const [gpsLon, setGpsLon] = useState('-1.7831');
  const [gpsLocating, setGpsLocating] = useState(false);
  const [gpsLocationLabel, setGpsLocationLabel] = useState<string | null>(null);
  const [wigleSearching, setWigleSearching] = useState(false);
  const [wigleError, setWigleError] = useState<string | null>(null);
  const [wigleAps, setWigleAps] = useState<any[]>([]);
  const [wigleVerificationNeeded, setWigleVerificationNeeded] = useState(false);
  const [wigleRateLimited, setWigleRateLimited] = useState(false);

  useEffect(() => {
    return wifiDiscoveryService.subscribe((state) => {
      setWifiState(state);
    });
  }, []);

  const handleSaveSsid = () => {
    if (ssidInput.trim()) {
      wifiDiscoveryService.setConfirmedConnectedSsid(ssidInput.trim());
    }
    setIsEditingSsid(false);
  };

  const handleCopySsid = (ssid: string) => {
    navigator.clipboard?.writeText(ssid);
    setCopiedSsid(ssid);
    setTimeout(() => setCopiedSsid(null), 2000);
  };

  const handleAddHotspot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSsidInput.trim()) return;
    wifiDiscoveryService.addDiscoveredNetwork({
      ssid: newSsidInput.trim(),
      band: newBandInput,
      security: newSecurityInput,
      signalQualityPercent: 82,
      signalDbm: -58,
      isConnected: false,
    });
    setNewSsidInput('');
    setShowAddHotspot(false);
  };

  const runWigleSearch = async (latOverride?: number, lonOverride?: number) => {
    const latNum = typeof latOverride === 'number' ? latOverride : Number(gpsLat);
    const lonNum = typeof lonOverride === 'number' ? lonOverride : Number(gpsLon);
    if (Number.isNaN(latNum) || Number.isNaN(lonNum)) {
      setWigleError('Please enter valid numeric latitude and longitude.');
      return;
    }

    setWigleSearching(true);
    setWigleError(null);
    setWigleVerificationNeeded(false);
    setWigleRateLimited(false);

    try {
      const qs = new URLSearchParams({
        lat: String(latNum),
        lon: String(lonNum),
        radius_offset: '0.01',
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
        setWigleRateLimited(isRateLimited);
        setWigleError(data?.error || `Location Wi-Fi lookup failed (HTTP ${res.status})`);
        return;
      }
      if (!data.configured) {
        setWigleError(data.message || 'Location Wi-Fi directory credentials are not configured on the server.');
        return;
      }
      if (data.error) {
        setWigleError(data.error);
        setWigleVerificationNeeded(Boolean(data.requiresEmailVerification));
        setWigleRateLimited(isRateLimited);
        setWigleAps([]);
        return;
      }
      const list = Array.isArray(data.results) ? data.results : [];
      setWigleAps(list);
      if (list.length === 0) {
        setWigleError('No mapped Wi-Fi hotspots were found near those coordinates.');
      }
    } catch (err: any) {
      setWigleError(err?.message || 'Unable to reach nearby Wi-Fi lookup service.');
    } finally {
      setWigleSearching(false);
    }
  };

  const handleDetectLocationAndScan = async () => {
    setGpsLocating(true);
    setWigleError(null);

    const fallbackGeoIp = async () => {
      try {
        const res = await fetch('/api/discovery/geolocate');
        const geo = await res.json();
        if (res.ok && geo?.ok && typeof geo.lat === 'number' && typeof geo.lon === 'number') {
          const latStr = Number(geo.lat).toFixed(5);
          const lonStr = Number(geo.lon).toFixed(5);
          setGpsLat(latStr);
          setGpsLon(lonStr);
          const place = [geo.city, geo.region, geo.country].filter(Boolean).join(', ');
          setGpsLocationLabel(place || `${latStr}, ${lonStr}`);
          setGpsLocating(false);
          await runWigleSearch(Number(latStr), Number(lonStr));
          return;
        }
        setWigleError(geo?.error || 'Could not detect your location automatically.');
      } catch (err: any) {
        setWigleError(err?.message || 'Automatic location lookup unavailable.');
      } finally {
        setGpsLocating(false);
      }
    };

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      await fallbackGeoIp();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latStr = pos.coords.latitude.toFixed(5);
        const lonStr = pos.coords.longitude.toFixed(5);
        setGpsLat(latStr);
        setGpsLon(lonStr);
        setGpsLocationLabel(`Current GPS (${latStr}, ${lonStr})`);
        setGpsLocating(false);
        await runWigleSearch(Number(latStr), Number(lonStr));
      },
      async () => {
        await fallbackGeoIp();
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
    );
  };

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Compact Action Strip */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Wireless Discovery
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Manage your active Wi-Fi or save nearby hotspots
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowAddHotspot(true)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#141424] hover:bg-[#1c1c32] border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-400" />
              <span>Add Wi-Fi</span>
            </button>
            <button
              onClick={() => wifiDiscoveryService.scanAvailableNetworks()}
              disabled={wifiState.isScanning}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${wifiState.isScanning ? 'animate-spin' : ''}`} />
              <span>{wifiState.isScanning ? 'Scanning...' : 'Scan'}</span>
            </button>
          </div>
        </div>

        {/* Active Wi-Fi Summary Card */}
        <section className="p-4 sm:p-5 rounded-2xl bg-[#0f0f1b] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Connected Wi-Fi
            </div>
            {isEditingSsid ? (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <input
                  type="text"
                  value={ssidInput}
                  onChange={(e) => setSsidInput(e.target.value)}
                  placeholder="Enter your Wi-Fi name"
                  className="flex-1 min-w-[160px] min-h-[40px] bg-black/50 border border-cyan-500/40 rounded-xl px-3 py-2 text-sm text-white focus:outline-none"
                  autoFocus
                />
                <button
                  onClick={handleSaveSsid}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Save
                </button>
                <button
                  onClick={() => setIsEditingSsid(false)}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 mt-1">
                <span className="text-base sm:text-lg font-bold text-white break-words">
                  {wifiState.connectedNetwork?.ssid || 'Active Internet Connection'}
                </span>
                <button
                  onClick={() => {
                    setSsidInput(wifiState.connectedNetwork?.ssid || '');
                    setIsEditingSsid(true);
                  }}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium hover:underline cursor-pointer shrink-0"
                >
                  Rename
                </button>
              </div>
            )}
            <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
              <span>{wifiState.connectedNetwork?.band || 'Dual-Band Wi-Fi'}</span>
              <span aria-hidden="true">·</span>
              <span>{wifiState.connectedNetwork?.security || 'WPA2/WPA3'}</span>
            </div>
          </div>

          <button
            onClick={() => onOpenTool('lanscan')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#161628] hover:bg-[#1e1e36] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-between sm:justify-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <span>Who&apos;s on Wi-Fi</span>
            <ChevronRight className="w-4 h-4 text-cyan-400" />
          </button>
        </section>

        {/* Nearby / Saved Networks List (Clean Horizontal Rows) */}
        {wifiState.networks.length > 0 ? (
          <section className="space-y-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
              Discovered &amp; Saved Networks ({wifiState.networks.length})
            </div>
            <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
              {wifiState.networks.map((net, idx) => {
                const isCurrent =
                  net.isConnected ||
                  (wifiState.connectedNetwork &&
                    wifiState.connectedNetwork.ssid.toLowerCase() === net.ssid.toLowerCase());

                return (
                  <div
                    key={`${net.ssid}_${idx}`}
                    className={`min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 ${
                      isCurrent ? 'bg-cyan-950/20' : ''
                    }`}
                  >
                    <button
                      onClick={() => !isCurrent && setSwitchNoticeNetwork(net)}
                      className={`flex items-center gap-3.5 min-w-0 flex-1 text-left ${
                        isCurrent ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? 'bg-cyan-500/15 text-cyan-400'
                            : 'bg-[#18182b] text-slate-400'
                        }`}
                      >
                        <Wifi className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-white break-words">
                          {net.ssid}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug">
                          {net.band || '5 GHz'} · {net.security || 'Protected'}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-medium ${
                          isCurrent ? 'text-emerald-400' : 'text-slate-400 font-mono'
                        }`}
                      >
                        {isCurrent ? 'Connected' : `${net.signalQualityPercent || 80}%`}
                      </span>
                      <button
                        onClick={() => handleCopySsid(net.ssid)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                        title="Copy Wi-Fi name"
                      >
                        {copiedSsid === net.ssid ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      {!isCurrent && (
                        <button
                          onClick={() => setSwitchNoticeNetwork(net)}
                          className="min-h-[40px] min-w-[32px] flex items-center justify-center text-slate-500 hover:text-cyan-300 cursor-pointer"
                          aria-label={`Connect info for ${net.ssid}`}
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="p-6 rounded-2xl bg-[#0f0f1b] border border-white/10 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#171728] flex items-center justify-center text-slate-400 mx-auto">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[13px] font-medium text-white">
                No extra Wi-Fi networks saved yet
              </h2>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
                Web browsers restrict raw Wi-Fi scanning. Add a hotspot manually or open Advanced Options below.
              </p>
            </div>
            <div className="pt-1">
              <button
                onClick={() => setShowAddHotspot(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add a Hotspot</span>
              </button>
            </div>
          </section>
        )}

        {/* Collapsible Advanced Wi-Fi Discovery (Hidden by default) */}
        <section className="rounded-2xl bg-[#0e0e19] border border-white/10 overflow-hidden">
          <button
            onClick={() => setShowAdvancedDiscovery((prev) => !prev)}
            className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Sliders className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-slate-200">
                  Advanced Options
                </div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  GPS Wi-Fi map lookup &amp; desktop scanner agent
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                showAdvancedDiscovery ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showAdvancedDiscovery && (
            <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-white/5 space-y-5">
              {/* Sub-panel A: Location-based Wi-Fi Finder */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-purple-400" />
                      <span>Find Mapped Wi-Fi Near My Location</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Uses your device location (or IP region) to search public Wi-Fi maps.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleDetectLocationAndScan}
                      disabled={gpsLocating || wigleSearching}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <MapPin className={`w-3.5 h-3.5 ${gpsLocating ? 'animate-pulse' : ''}`} />
                      <span>{gpsLocating ? 'Finding location...' : 'Find Near Me'}</span>
                    </button>

                    <button
                      onClick={() => setShowManualCoords((v) => !v)}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-300 text-xs cursor-pointer whitespace-nowrap"
                    >
                      {showManualCoords ? 'Hide Coordinates' : 'Coordinates'}
                    </button>
                  </div>
                </div>

                {gpsLocationLabel && (
                  <div className="text-xs text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Location: {gpsLocationLabel}</span>
                  </div>
                )}

                {showManualCoords && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <input
                      type="text"
                      value={gpsLat}
                      onChange={(e) => setGpsLat(e.target.value)}
                      placeholder="Latitude (e.g. 4.9016)"
                      className="min-h-[40px] bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-purple-500/50"
                    />
                    <input
                      type="text"
                      value={gpsLon}
                      onChange={(e) => setGpsLon(e.target.value)}
                      placeholder="Longitude (e.g. -1.7831)"
                      className="min-h-[40px] bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-purple-500/50"
                    />
                    <button
                      onClick={() => runWigleSearch()}
                      disabled={wigleSearching}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${wigleSearching ? 'animate-spin' : ''}`} />
                      <span>{wigleSearching ? 'Searching...' : 'Search Coordinates'}</span>
                    </button>
                  </div>
                )}

                {wigleError && (
                  <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                      <span>{wigleError}</span>
                    </div>
                    {wigleVerificationNeeded && (
                      <a
                        href="https://wigle.net/account"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Verify account on wigle.net</span>
                      </a>
                    )}
                    {wigleRateLimited && (
                      <button
                        onClick={() => onOpenTool('agentdocs')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>Use Unlimited Local Scanner Instead</span>
                      </button>
                    )}
                  </div>
                )}

                {wigleAps.length > 0 && (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pt-1">
                    {wigleAps.map((ap: any, i: number) => (
                      <div
                        key={`${ap.netid || 'wigle'}-${i}`}
                        className="p-2.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white break-words leading-snug">
                            {ap.ssid || '<Hidden Network>'}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono break-all leading-snug">
                            {ap.netid} {ap.vendor ? `· ${ap.vendor}` : ''}
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            wifiDiscoveryService.addDiscoveredNetwork({
                              ssid: ap.ssid || '<Hidden Network>',
                              bssid: (ap.netid || '').toUpperCase(),
                              channel: Number(ap.channel) || 6,
                              band: Number(ap.channel) > 14 ? '5 GHz' : '2.4 GHz',
                              security: (ap.encryption || 'WPA2').toUpperCase(),
                              vendor: ap.vendor || 'Mapped Router',
                              signalDbm: -68,
                              isConnected: false,
                            })
                          }
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/40 text-cyan-300 text-xs font-medium cursor-pointer"
                        >
                          + Save
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sub-panel B: Local Desktop CLI Scanner */}
              <div className="pt-4 border-t border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Desktop / CLI Wi-Fi Scanner Agent</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Download the Windows, macOS, or Linux launcher to stream real nearby Wi-Fi signals to this browser.
                  </p>
                </div>
                <button
                  onClick={() => onOpenTool('agentdocs')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#16162a] hover:bg-[#1f1f3a] border border-cyan-500/30 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Open Agent Downloads &amp; Guide</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add Hotspot Modal */}
      {showAddHotspot && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f0f1c] rounded-3xl border border-white/10 shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Add a Wi-Fi / Hotspot</h2>
              <button
                onClick={() => setShowAddHotspot(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAddHotspot} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1.5">
                  Wi-Fi Name (SSID)
                </label>
                <input
                  type="text"
                  required
                  value={newSsidInput}
                  onChange={(e) => setNewSsidInput(e.target.value)}
                  placeholder="e.g. Home_WiFi or Phone Hotspot"
                  className="w-full min-h-[44px] bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Speed Band</label>
                  <select
                    value={newBandInput}
                    onChange={(e) => setNewBandInput(e.target.value as any)}
                    className="w-full min-h-[44px] bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="2.4 GHz">2.4 GHz (Wide Range)</option>
                    <option value="5 GHz">5 GHz (Faster)</option>
                    <option value="6 GHz">6 GHz (Wi-Fi 6E)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Password Type</label>
                  <select
                    value={newSecurityInput}
                    onChange={(e) => setNewSecurityInput(e.target.value)}
                    className="w-full min-h-[44px] bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="WPA2/WPA3-Personal">WPA2 / WPA3</option>
                    <option value="WPA2-Personal">WPA2</option>
                    <option value="Open (Unsecured)">Open (No Password)</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddHotspot(false)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#18182a] hover:bg-[#222238] text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Wi-Fi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* How to Switch Wi-Fi Modal */}
      {switchNoticeNetwork && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f0f1c] rounded-3xl border border-white/10 shadow-2xl p-6 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Switch Wi-Fi on Your Device</h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Web apps cannot change your Wi-Fi automatically. Copy the name below and select it in your phone or computer&apos;s Wi-Fi settings:
              </p>
            </div>
            <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-sm text-cyan-300 break-all">
                {switchNoticeNetwork.ssid}
              </span>
              <button
                onClick={() => handleCopySsid(switchNoticeNetwork.ssid)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedSsid === switchNoticeNetwork.ssid ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  wifiDiscoveryService.setConfirmedConnectedSsid(switchNoticeNetwork.ssid);
                  setSwitchNoticeNetwork(null);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
              >
                I Connected to It
              </button>
              <button
                onClick={() => setSwitchNoticeNetwork(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#18182a] hover:bg-[#222238] text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
