import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  CheckCircle2,
  Copy,
  Check,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Server,
  Layers,
  FileSpreadsheet,
  FileCode,
  FolderPlus,
  RefreshCw,
  SlidersHorizontal,
  X,
  Trash2,
  Plus,
  Network,
  Activity,
  Globe,
  Binary,
  Share2,
  Building2,
  MapPin,
  AlertCircle,
  Calendar,
  ChevronDown,
  WifiOff,
  Sliders,
} from 'lucide-react';
import {
  analyzeMacAddress,
  parseBatchMacInput,
  MacAnalysisResult,
  MacLookupV2Response,
  mergeMacLookupV2Result,
  DeviceCategory,
} from '../../data/ouiDatabase';
import { ToolId } from '../../types/network';

function resolveCountryName(code?: string): string {
  const clean = (code || '').trim().toUpperCase();
  if (!clean) return 'Unknown';
  if (clean === 'LAA-LOCAL') return 'Locally Administered (Non-IEEE)';
  if (clean === 'GLOBAL') return 'Unassigned / Global Pool';
  if (/^[A-Z]{2}$/.test(clean) && typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
    try {
      const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
      return displayNames.of(clean) || clean;
    } catch {
      return clean;
    }
  }
  return clean;
}

export interface MacInventoryItem {
  id: string;
  mac: string;
  cleanMac: string;
  vendor: string;
  category: DeviceCategory;
  country?: string;
  ip?: string;
  nickname?: string;
  tags: string[];
  notes?: string;
  isVirtual: boolean;
  isLocallyAdministered: boolean;
  addedAt: string;
}

interface MacLookupViewProps {
  onBack?: () => void;
  onNavigateTool?: (toolId: ToolId, target?: string) => void;
  initialMac?: string;
}

export const MacLookupView: React.FC<MacLookupViewProps> = ({ onNavigateTool, initialMac }) => {
  const [viewMode, setViewMode] = useState<'single' | 'batch' | 'inventory'>('single');

  const [macInput, setMacInput] = useState<string>(() => {
    if (initialMac && /^[0-9a-fA-F:.\-]{6,20}$/.test(initialMac.trim())) {
      return initialMac.trim();
    }
    return 'FC:B6:98:4A:12:30';
  });
  const [copiedFormat, setCopiedFormat] = useState<string | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNickname, setSaveNickname] = useState('');
  const [saveIp, setSaveIp] = useState('');
  const [saveTagInput, setSaveTagInput] = useState('Core Infrastructure');
  const [saveNotes, setSaveNotes] = useState('');

  // Closed-by-default Progressive Disclosure accordion for Single Lookup advanced details
  const [showAdvancedSingle, setShowAdvancedSingle] = useState(false);
  const [showRawApiV2, setShowRawApiV2] = useState(false);

  const localSingleResult: MacAnalysisResult = useMemo(() => {
    return analyzeMacAddress(macInput);
  }, [macInput]);

  const [liveSingleResult, setLiveSingleResult] = useState<MacAnalysisResult | null>(null);
  const [isSingleQuerying, setIsSingleQuerying] = useState(false);
  const [lookupRetryNonce, setLookupRetryNonce] = useState(0);
  const [apiError, setApiError] = useState<{
    title: string;
    message: string;
    statusCode?: number;
    isRateLimit?: boolean;
    isOffline?: boolean;
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const singleResult: MacAnalysisResult = useMemo(() => {
    if (
      liveSingleResult &&
      liveSingleResult.cleanMac === localSingleResult.cleanMac &&
      localSingleResult.cleanMac.length >= 6
    ) {
      return liveSingleResult;
    }
    return localSingleResult;
  }, [liveSingleResult, localSingleResult]);

  useEffect(() => {
    const trimmed = macInput.trim();
    const clean = localSingleResult.cleanMac;

    if (!trimmed) {
      setValidationError('Enter a MAC address or 6-character OUI prefix to look up.');
      setApiError(null);
      setIsSingleQuerying(false);
      return;
    }

    if (!clean || clean.length < 6) {
      setValidationError(
        `Enter at least 6 hex digits (${clean.length}/6 detected). Example: FC:B6:98:4A:12:30`
      );
      setApiError(null);
      setIsSingleQuerying(false);
      return;
    }

    setValidationError(null);

    if (localSingleResult.isBroadcast || localSingleResult.isMulticast) {
      setApiError(null);
      setIsSingleQuerying(false);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsSingleQuerying(false);
      setApiError({
        title: 'Offline Mode — Showing Embedded IEEE OUI Fallback',
        message: 'Device is offline. Built-in IEEE vendor database is active for common hardware vendors.',
        isOffline: true,
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(new Error('Request timed out after 6.5 seconds')),
      6500
    );

    const timer = setTimeout(async () => {
      setIsSingleQuerying(true);
      setApiError(null);

      try {
        const endpoint = `/api/mac/v2/${encodeURIComponent(clean)}`;
        const resp = await fetch(endpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(`Unexpected non-JSON response (HTTP ${resp.status})`);
        }

        const payload = (await resp.json()) as MacLookupV2Response & {
          cached?: boolean;
          fallback?: boolean;
          upstreamStatus?: number;
          upstreamError?: string;
          error?: string;
          analysis?: MacAnalysisResult;
        };

        if (!resp.ok) {
          const isRateLimit = resp.status === 429;
          setApiError({
            title: isRateLimit
              ? 'Rate Limit Exceeded (HTTP 429)'
              : `API Lookup Failed (HTTP ${resp.status})`,
            message:
              payload?.error ||
              (isRateLimit
                ? 'maclookup.app v2 rate limit reached. Showing local IEEE OUI fallback.'
                : `Server returned HTTP ${resp.status}. Showing local IEEE OUI fallback.`),
            statusCode: resp.status,
            isRateLimit,
          });
          return;
        }

        if (payload.fallback && payload.upstreamError) {
          setApiError({
            title:
              payload.upstreamStatus === 429
                ? 'maclookup.app v2 Rate Limit Reached — Using OUI Fallback'
                : 'Live API Unavailable — Using OUI Fallback',
            message: payload.upstreamError,
            statusCode: payload.upstreamStatus,
            isRateLimit: payload.upstreamStatus === 429,
          });
          if (payload.analysis) {
            setLiveSingleResult(payload.analysis);
          }
          return;
        }

        if (!payload.success) {
          setApiError({
            title: 'maclookup.app v2 Query Error',
            message: payload.error || 'Upstream API reported success: false for this MAC prefix.',
          });
          return;
        }

        const merged = mergeMacLookupV2Result(localSingleResult, payload, Boolean(payload.cached));
        setLiveSingleResult(merged);
      } catch (err: any) {
        if (
          controller.signal.aborted &&
          !String(controller.signal.reason || '').includes('timed out')
        ) {
          return;
        }
        const isTimeout =
          err?.name === 'AbortError' ||
          String(controller.signal.reason || err?.message || '').includes('timed out');
        setApiError({
          title: isTimeout ? 'Request Timed Out — Using OUI Fallback' : 'Offline / API Unreachable',
          message: isTimeout
            ? 'The live request took too long. Showing built-in IEEE OUI database match.'
            : 'Unable to contact maclookup.app v2. Showing built-in IEEE OUI fallback.',
        });
      } finally {
        clearTimeout(timeoutId);
        if (
          !controller.signal.aborted ||
          String(controller.signal.reason || '').includes('timed out')
        ) {
          setIsSingleQuerying(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [macInput, lookupRetryNonce, localSingleResult]);

  const inputFormatBadge = useMemo(() => {
    const raw = macInput.trim();
    if (raw.includes(':')) return 'Colon';
    if (raw.includes('-')) return 'Hyphen';
    if (raw.includes('.')) return 'Cisco Dot';
    if (/^[0-9a-fA-F]{6,12}$/.test(raw)) return 'Raw Hex';
    return 'Input';
  }, [macInput]);

  const sampleMacs = [
    { label: 'CIG Optical CPE', mac: 'FC:B6:98:4A:12:30' },
    { label: 'Apple MacBook', mac: '3C:22:FB:99:A1:04' },
    { label: 'Cisco Switch', mac: '00:00:0C:07:AC:01' },
    { label: 'Ubiquiti UniFi', mac: '74:83:C2:11:22:33' },
    { label: 'Intel NIC', mac: 'A4:C3:F0:44:55:66' },
    { label: 'VMware ESXi', mac: '00:50:56:AB:CD:EF' },
    { label: 'Raspberry Pi', mac: 'E4:5F:01:23:45:67' },
    { label: 'Randomized LAA', mac: 'DA:A1:19:8F:22:10' },
  ];

  // --- BATCH SCANNER STATE ---
  const [batchInputText, setBatchInputText] = useState<string>(
    `FC:B6:98:4A:12:30\n00-50-56-AB-CD-EF\n3C22FB99A104\n0015.5d8a.2b11\nDA:A1:19:8F:22:10\n01:00:5E:00:00:01\nE4:5F:01:99:88:77`
  );
  const [batchResults, setBatchResults] = useState<MacAnalysisResult[]>([]);
  const [batchSearchFilter, setBatchSearchFilter] = useState('');
  const [batchCategoryFilter, setBatchCategoryFilter] = useState<string>('all');
  const [batchSecurityFilter, setBatchSecurityFilter] = useState<
    'all' | 'virtual' | 'randomized' | 'uaa'
  >('all');
  const [isBatchRunning, setIsBatchRunning] = useState(false);

  const handleExecuteBatch = async (textToProcess: string = batchInputText) => {
    const parsedMacs = parseBatchMacInput(textToProcess);
    const localAnalyzed = parsedMacs.map((m) => analyzeMacAddress(m));
    setBatchResults(localAnalyzed);

    if (parsedMacs.length === 0) return;
    setIsBatchRunning(true);
    try {
      const resp = await fetch('/api/mac/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ macs: parsedMacs }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && Array.isArray(data.results)) {
          setBatchResults(data.results);
        }
      }
    } catch {
      // Keep local analysis results on network error
    } finally {
      setIsBatchRunning(false);
    }
  };

  useEffect(() => {
    handleExecuteBatch(batchInputText);
  }, []);

  const filteredBatchResults = useMemo(() => {
    return batchResults.filter((item) => {
      if (batchCategoryFilter !== 'all' && item.category !== batchCategoryFilter) return false;
      if (batchSecurityFilter === 'virtual' && !item.isVirtual) return false;
      if (batchSecurityFilter === 'randomized' && !item.isLocallyAdministered) return false;
      if (batchSecurityFilter === 'uaa' && (item.isLocallyAdministered || item.isVirtual))
        return false;

      if (batchSearchFilter.trim()) {
        const q = batchSearchFilter.toLowerCase();
        const matchMac =
          item.formattedColon.toLowerCase().includes(q) ||
          item.cleanMac.toLowerCase().includes(q);
        const matchVendor =
          item.vendor.toLowerCase().includes(q) ||
          (item.shortName && item.shortName.toLowerCase().includes(q));
        const matchCountry = item.country.toLowerCase().includes(q);
        return matchMac || matchVendor || matchCountry;
      }
      return true;
    });
  }, [batchResults, batchCategoryFilter, batchSecurityFilter, batchSearchFilter]);

  const batchStats = useMemo(() => {
    const total = batchResults.length;
    const virtualCount = batchResults.filter((r) => r.isVirtual).length;
    const randomizedCount = batchResults.filter((r) => r.isLocallyAdministered).length;
    const uaaCount = batchResults.filter((r) => !r.isLocallyAdministered && !r.isVirtual).length;
    const identifiedCount = batchResults.filter(
      (r) => r.vendor !== 'Unregistered / Private IEEE OUI' && !r.isLocallyAdministered
    ).length;
    return { total, virtualCount, randomizedCount, uaaCount, identifiedCount };
  }, [batchResults]);

  // --- ASSET INVENTORY STATE ---
  const [inventory, setInventory] = useState<MacInventoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_hardware_inventory');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [inventorySearch, setInventorySearch] = useState('');

  const saveInventory = (items: MacInventoryItem[]) => {
    setInventory(items);
    try {
      localStorage.setItem('nettoolkit_hardware_inventory', JSON.stringify(items));
    } catch {}
  };

  const handleAddToInventory = (itemToAdd: MacAnalysisResult) => {
    const newItem: MacInventoryItem = {
      id: `inv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      mac: itemToAdd.formattedColon,
      cleanMac: itemToAdd.cleanMac,
      vendor: itemToAdd.vendor,
      category: itemToAdd.category,
      country: itemToAdd.country,
      ip: saveIp.trim() || undefined,
      nickname: saveNickname.trim() || itemToAdd.shortName || itemToAdd.vendor.split(',')[0],
      tags: saveTagInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      notes: saveNotes.trim() || itemToAdd.securitySummary,
      isVirtual: itemToAdd.isVirtual,
      isLocallyAdministered: itemToAdd.isLocallyAdministered,
      addedAt: new Date().toLocaleDateString(),
    };

    const existsIdx = inventory.findIndex((i) => i.cleanMac === newItem.cleanMac);
    const updated =
      existsIdx >= 0
        ? inventory.map((item, idx) => (idx === existsIdx ? newItem : item))
        : [newItem, ...inventory];
    saveInventory(updated);

    setSaveModalOpen(false);
    setSaveNickname('');
    setSaveIp('');
    setSaveNotes('');
  };

  const handleDeleteInventory = (id: string) => {
    saveInventory(inventory.filter((i) => i.id !== id));
  };

  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const showExportToast = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 3000);
  };

  const handleCopyText = (text: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopiedFormat(label);
      setTimeout(() => setCopiedFormat(null), 2000);
    }
  };

  const handleExportCsv = (
    records: MacAnalysisResult[] = viewMode === 'single' ? [singleResult] : batchResults
  ) => {
    if (records.length === 0) return;
    const headers = [
      'MAC_Colon',
      'MAC_Hyphen',
      'MAC_CiscoDot',
      'OUI_Prefix',
      'Manufacturer',
      'Device_Category',
      'Country',
      'Registered_Address',
      'Block_Type',
      'Security_Verdict',
    ];
    const rows = records.map((r) => [
      `"${r.formattedColon}"`,
      `"${r.formattedHyphen}"`,
      `"${r.formattedDot}"`,
      `"${r.ouiPrefix}"`,
      `"${r.vendor.replace(/"/g, '""')}"`,
      `"${r.category}"`,
      `"${r.country}"`,
      `"${(r.address || '').replace(/"/g, '""')}"`,
      `"${r.blockType}"`,
      `"${r.securityVerdict}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nettoolkit_mac_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showExportToast('CSV report downloaded');
  };

  const handleExportJson = (
    records: MacAnalysisResult[] = viewMode === 'single' ? [singleResult] : batchResults
  ) => {
    const reportPayload = {
      generatedAt: new Date().toISOString(),
      auditRecords: records,
    };
    const blob = new Blob([JSON.stringify(reportPayload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nettoolkit_mac_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showExportToast('JSON audit downloaded');
  };

  const handleCopyMarkdownReport = () => {
    const records = viewMode === 'single' ? [singleResult] : batchResults;
    const lines = [
      `# MAC Vendor Report`,
      `| MAC | Vendor | Country | Flag |`,
      `| --- | --- | --- | --- |`,
      ...records
        .slice(0, 50)
        .map(
          (r) =>
            `| \`${r.formattedColon}\` | ${r.vendor} | ${r.country} | ${
              r.isVirtual ? 'Virtual' : r.isLocallyAdministered ? 'LAA' : 'UAA'
            } |`
        ),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    showExportToast('Markdown summary copied');
  };

  const firstByte = useMemo(() => {
    if (!singleResult.cleanMac || singleResult.cleanMac.length < 2) return null;
    const byteVal = parseInt(singleResult.cleanMac.slice(0, 2), 16);
    const binStr = byteVal.toString(2).padStart(8, '0');
    return {
      byteVal,
      hex: singleResult.cleanMac.slice(0, 2),
      binStr,
      bit0_multicast: (byteVal & 0x01) === 0x01,
      bit1_laa: (byteVal & 0x02) === 0x02,
    };
  }, [singleResult.cleanMac]);

  const renderStatusBadge = () => {
    if (isSingleQuerying) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Querying API...</span>
        </span>
      );
    }
    if (singleResult.dataSource === 'maclookup-v2-live') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span>Live API</span>
        </span>
      );
    }
    if (singleResult.dataSource === 'maclookup-v2-cached') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span>Cached API</span>
        </span>
      );
    }
    if (apiError?.isOffline) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
          <WifiOff className="w-3 h-3" />
          <span>Offline Fallback</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
        <AlertTriangle className="w-3 h-3" />
        <span>Built-in OUI</span>
      </span>
    );
  };

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      {/* Toast Notification */}
      {exportNotice && (
        <div className="bg-emerald-950/80 border-b border-emerald-500/30 px-4 py-2 text-xs text-emerald-200 flex items-center justify-between font-mono">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{exportNotice}</span>
          </div>
          <button onClick={() => setExportNotice(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Mode Tabs */}
      <div className="px-4 sm:px-6 pt-3 pb-1 max-w-4xl mx-auto w-full">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0f0f1b] border border-white/10">
          <button
            onClick={() => setViewMode('single')}
            className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'single'
                ? 'bg-cyan-600/25 text-cyan-200 border border-cyan-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>Single</span>
          </button>

          <button
            onClick={() => setViewMode('batch')}
            className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'batch'
                ? 'bg-purple-600/25 text-purple-200 border border-purple-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Batch ({batchResults.length})</span>
          </button>

          <button
            onClick={() => setViewMode('inventory')}
            className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'inventory'
                ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Saved ({inventory.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: SINGLE MAC LOOKUP */}
      {viewMode === 'single' && (
        <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
          {/* Primary Input + Single Action Button */}
          <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                MAC Address or OUI Prefix
              </span>
              {renderStatusBadge()}
            </div>

            <div className="bg-black/40 rounded-xl px-3.5 min-h-[44px] border border-white/10 flex items-center gap-2 focus-within:border-cyan-500/50">
              <input
                type="text"
                value={macInput}
                onChange={(e) => setMacInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !validationError) {
                    setLookupRetryNonce((n) => n + 1);
                  }
                }}
                placeholder="e.g. FC:B6:98:4A:12:30 or 00:50:56"
                className="flex-1 bg-transparent text-white font-mono text-sm outline-none placeholder:text-slate-600 min-w-0"
              />
              {macInput && (
                <button
                  onClick={() => setMacInput('')}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Clear MAC input"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                {inputFormatBadge}
              </span>
            </div>

            <button
              onClick={() => setLookupRetryNonce((n) => n + 1)}
              disabled={isSingleQuerying || Boolean(validationError)}
              className="w-full min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isSingleQuerying ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Looking up Vendor...</span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  <span>Lookup Vendor</span>
                </>
              )}
            </button>
          </section>

          {/* Validation Error */}
          {validationError && (
            <div className="p-3.5 rounded-2xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* API Error / Fallback Retry Banner */}
          {apiError && !validationError && (
            <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/30 text-xs flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {apiError.isOffline ? (
                  <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-amber-200">{apiError.title}</div>
                  <p className="text-[11px] text-amber-100/80 mt-0.5">{apiError.message}</p>
                </div>
              </div>
              <button
                onClick={() => setLookupRetryNonce((n) => n + 1)}
                disabled={isSingleQuerying}
                className="min-h-[36px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-200 font-semibold text-[11px] flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isSingleQuerying ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Not Found Notice */}
          {!validationError && !apiError && singleResult.apiFound === false && (
            <div className="p-3.5 rounded-2xl bg-[#111120] border border-white/10 text-xs text-slate-300 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                No IEEE vendor block registered for{' '}
                <code className="font-mono text-cyan-300">{singleResult.ouiPrefix}</code>.
              </span>
            </div>
          )}

          {/* Security Verdict Callout */}
          {singleResult.isLocallyAdministered ? (
            <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/30 space-y-1">
              <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Randomized / Locally Administered MAC (LAA)</span>
              </div>
              <p className="text-[11px] text-amber-100/85 leading-relaxed">
                Generated temporarily by iOS/Android Private Wi-Fi or OS randomization. Hardware vendor is concealed.
              </p>
            </div>
          ) : singleResult.isVirtual ? (
            <div className="p-3.5 rounded-2xl bg-purple-950/30 border border-purple-500/30 space-y-1">
              <div className="flex items-center gap-2 text-purple-300 font-semibold text-xs">
                <Server className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Virtual Interface ({singleResult.virtualPlatform || 'Hypervisor NIC'})</span>
              </div>
              <p className="text-[11px] text-purple-100/85 leading-relaxed">
                Assigned to a virtual machine or container bridge rather than physical hardware.
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-emerald-950/25 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs text-emerald-200">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-medium">Burned-in IEEE Hardware (UAA)</span>
              </div>
              <span className="text-[11px] font-mono text-emerald-400 shrink-0">Verified</span>
            </div>
          )}

          {/* Core Vendor Details, Company Address & Country Code Card */}
          <section className="bg-[#0f0f1b] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-4">
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Vendor &amp; Category · {singleResult.category}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Building2 className="w-5 h-5 text-cyan-400 shrink-0" />
                  <h2 className="text-lg sm:text-xl font-bold text-white break-words">
                    {singleResult.vendor}
                  </h2>
                </div>
                <button
                  onClick={() => handleCopyText(singleResult.vendor, 'Vendor Name')}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer shrink-0"
                  title="Copy Vendor Name"
                >
                  {copiedFormat === 'Vendor Name' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Clean Key-Value Rows: Company Address, Country Code, Block Metadata */}
            <div className="divide-y divide-white/5 border-t border-white/5">
              <div className="py-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      Company Address
                    </div>
                    <div className="text-xs text-slate-200 leading-relaxed break-words mt-0.5">
                      {singleResult.address || 'No physical street address listed in IEEE registry'}
                    </div>
                  </div>
                </div>
                {singleResult.address && (
                  <button
                    onClick={() => handleCopyText(singleResult.address, 'Company Address')}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-300 cursor-pointer shrink-0"
                    title="Copy Address"
                  >
                    {copiedFormat === 'Company Address' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      Country Code
                    </div>
                    <div className="text-xs text-slate-200 font-medium mt-0.5">
                      <span className="font-mono font-bold text-cyan-300 mr-2">
                        {singleResult.country || 'N/A'}
                      </span>
                      <span>{resolveCountryName(singleResult.country)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="py-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    OUI Prefix
                  </div>
                  <div className="font-mono font-bold text-cyan-300 mt-0.5">
                    {singleResult.ouiPrefix || singleResult.ouiHex || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Block Type
                  </div>
                  <div className="font-mono font-semibold text-slate-200 mt-0.5 break-words">
                    {singleResult.blockType}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setSaveModalOpen(true)}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Save Device</span>
              </button>
              {onNavigateTool && (
                <button
                  onClick={() => onNavigateTool('lanscan')}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#161628] hover:bg-[#1e1e36] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Network className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Scan Wi-Fi Devices</span>
                </button>
              )}
            </div>
          </section>

          {/* Closed-by-default Advanced Options Accordion */}
          <section className="rounded-2xl bg-[#0e0e19] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedSingle((prev) => !prev)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Sliders className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-slate-200">Advanced Options</div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Sample MACs, HEX formats, bit flags, raw API JSON &amp; exports
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                  showAdvancedSingle ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showAdvancedSingle && (
              <div className="px-4 pb-5 pt-3 border-t border-white/5 space-y-5">
                {/* Sample Presets */}
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Sample Hardware Presets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sampleMacs.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => setMacInput(s.mac)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                          macInput.toUpperCase().replace(/[^a-f0-9]/gi, '') ===
                          s.mac.replace(/[^a-f0-9]/gi, '')
                            ? 'bg-cyan-600/30 text-cyan-200 border-cyan-500/40 font-medium'
                            : 'bg-[#151524] hover:bg-[#1e1e34] border-white/10 text-slate-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Block Range & Assignment Date */}
                {(singleResult.addressRange || singleResult.assignmentDate) && (
                  <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] font-mono text-slate-300 space-y-1">
                    {singleResult.addressRange && (
                      <div>
                        Block: {singleResult.addressRange.start} – {singleResult.addressRange.end} (
                        {singleResult.addressRange.totalAddresses.toLocaleString()} addrs)
                      </div>
                    )}
                    {singleResult.assignmentDate && (
                      <div className="flex items-center gap-1.5 text-slate-400">
                        <Calendar className="w-3 h-3 text-purple-400" />
                        <span>Updated: {singleResult.assignmentDate}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Normalized Notations */}
                <div className="space-y-2">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Formatted Encodings (Tap to Copy)
                  </div>
                  <div className="rounded-xl bg-[#090912] border border-white/10 divide-y divide-white/5">
                    {[
                      { label: 'Colon (IEEE)', value: singleResult.formattedColon },
                      { label: 'Hyphen (Windows)', value: singleResult.formattedHyphen },
                      { label: 'Cisco Dot', value: singleResult.formattedDot },
                      { label: 'Raw Hex', value: singleResult.cleanMac },
                      { label: 'Integer', value: singleResult.formattedInteger },
                    ].map((fmt) => (
                      <button
                        key={fmt.label}
                        type="button"
                        onClick={() => handleCopyText(fmt.value, fmt.label)}
                        className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-white/[0.03] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] text-slate-400">{fmt.label}</div>
                          <div className="text-xs font-mono font-semibold text-slate-200 break-all leading-snug">
                            {fmt.value}
                          </div>
                        </div>
                        {copiedFormat === fmt.label ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* First Octet Bit Breakdown */}
                {firstByte && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1.5">
                        <Binary className="w-3.5 h-3.5 text-cyan-400" />
                        <span>First Octet Bits</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        0x{firstByte.hex} = 0b{firstByte.binStr}
                      </span>
                    </div>
                    <div className="grid grid-cols-8 gap-1 font-mono text-center">
                      {firstByte.binStr.split('').map((bit, idx) => {
                        const bitNum = 7 - idx;
                        const isUlBit = bitNum === 1;
                        const isIgBit = bitNum === 0;
                        return (
                          <div
                            key={idx}
                            className={`p-1.5 rounded-lg border ${
                              isUlBit
                                ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                                : isIgBit
                                ? 'bg-cyan-950/40 border-cyan-500/40 text-cyan-300'
                                : 'bg-[#080811] border-white/5 text-slate-400'
                            }`}
                          >
                            <div className="text-xs font-bold">{bit}</div>
                            <div className="text-[9px] text-slate-500">b{bitNum}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Raw API v2 JSON Toggle */}
                {singleResult.apiV2Raw && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowRawApiV2((prev) => !prev)}
                      className="text-xs font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileCode className="w-3.5 h-3.5" />
                      <span>{showRawApiV2 ? 'Hide' : 'Inspect'} Raw maclookup.app v2 JSON</span>
                    </button>
                    {showRawApiV2 && (
                      <pre className="mt-2 p-3 rounded-xl bg-[#07070d] border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto select-text">
                        {JSON.stringify(singleResult.apiV2Raw, null, 2)}
                      </pre>
                    )}
                  </div>
                )}

                {/* Export & Quick Links */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => handleExportCsv()}
                    className="min-h-[40px] rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJson()}
                    className="min-h-[40px] rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileCode className="w-3.5 h-3.5 text-cyan-400" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyMarkdownReport}
                    className="min-h-[40px] rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-purple-400" />
                    <span>Copy MD</span>
                  </button>
                </div>

                {onNavigateTool && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigateTool('inventory')}
                      className="min-h-[40px] px-3 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-emerald-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>NIST Asset Register</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTool('ping', '192.168.1.1')}
                      className="min-h-[40px] px-3 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-purple-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Ping Gateway</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: BATCH AUDIT */}
      {viewMode === 'batch' && (
        <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
          <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Paste MAC Addresses or ARP Logs
              </span>
              <button
                onClick={() =>
                  setBatchInputText(
                    `FC:B6:98:4A:12:30\n00:00:0C:07:AC:01\n00:50:56:AB:CD:EF\n3C-22-FB-99-A1-04\nDA:A1:19:8F:22:10\nE4:5F:01:23:45:67`
                  )
                }
                className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
              >
                Load Samples
              </button>
            </div>

            <textarea
              value={batchInputText}
              onChange={(e) => setBatchInputText(e.target.value)}
              placeholder="Paste MAC addresses or ARP table output..."
              rows={4}
              className="w-full bg-black/40 text-slate-200 font-mono text-xs p-3 rounded-xl border border-white/10 outline-none resize-none"
            />

            <button
              onClick={() => handleExecuteBatch(batchInputText)}
              disabled={isBatchRunning}
              className="w-full min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBatchRunning ? 'animate-spin' : ''}`} />
              <span>Analyze Batch ({batchStats.total})</span>
            </button>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[#0f0f1b] px-3 min-h-[40px] rounded-xl border border-white/10 flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-500 mr-2 shrink-0" />
              <input
                type="text"
                value={batchSearchFilter}
                onChange={(e) => setBatchSearchFilter(e.target.value)}
                placeholder="Filter vendor, MAC..."
                className="bg-transparent text-xs text-white outline-none w-full"
              />
            </div>

            <select
              value={batchSecurityFilter}
              onChange={(e) => setBatchSecurityFilter(e.target.value as any)}
              className="min-h-[40px] bg-[#0f0f1b] text-slate-300 text-xs px-2.5 rounded-xl border border-white/10 outline-none"
            >
              <option value="all">All Flags</option>
              <option value="virtual">Virtual NICs</option>
              <option value="randomized">LAA Random</option>
              <option value="uaa">UAA Hardware</option>
            </select>

            <select
              value={batchCategoryFilter}
              onChange={(e) => setBatchCategoryFilter(e.target.value)}
              className="min-h-[40px] bg-[#0f0f1b] text-slate-300 text-xs px-2.5 rounded-xl border border-white/10 outline-none"
            >
              <option value="all">All Categories</option>
              <option value="Network Infrastructure">Network Infra</option>
              <option value="Client / Workstation">Workstations</option>
              <option value="Virtual Interface / Hypervisor">Virtual</option>
              <option value="IoT / Embedded">IoT / Embedded</option>
            </select>
          </div>

          {/* Responsive List Rows */}
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            {filteredBatchResults.length === 0 ? (
              <div className="py-10 text-center text-slate-500 text-xs">
                No MAC addresses match the current filters.
              </div>
            ) : (
              filteredBatchResults.map((r, idx) => (
                <div
                  key={`${r.cleanMac}-${idx}`}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-white break-words leading-snug">{r.vendor}</div>
                    <div className="text-[11px] font-mono text-slate-400 break-all leading-snug">
                      {r.formattedColon} · {r.country} ·{' '}
                      {r.isLocallyAdministered
                        ? 'LAA'
                        : r.isVirtual
                        ? 'Virtual'
                        : 'IEEE Hardware'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => {
                        setMacInput(r.formattedColon);
                        setViewMode('single');
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#18182e] hover:bg-cyan-600/30 text-cyan-300 text-[11px] font-medium cursor-pointer"
                    >
                      Inspect
                    </button>
                    <button
                      onClick={() => {
                        handleAddToInventory(r);
                        showExportToast(`Saved ${r.formattedColon}`);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#18182e] hover:bg-emerald-600/30 text-emerald-300 text-[11px] font-medium cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SAVED INVENTORY */}
      {viewMode === 'inventory' && (
        <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-[#0f0f1b] px-3 min-h-[42px] rounded-xl border border-white/10 flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 mr-2 shrink-0" />
              <input
                type="text"
                value={inventorySearch}
                onChange={(e) => setInventorySearch(e.target.value)}
                placeholder="Search saved devices..."
                className="bg-transparent text-xs text-white outline-none w-full"
              />
            </div>

            <button
              onClick={() => {
                setViewMode('single');
                setSaveModalOpen(true);
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            {inventory.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                <FolderPlus className="w-8 h-8 text-slate-600 stroke-[1.5]" />
                <span>No saved devices yet. Lookup a MAC address to save it.</span>
              </div>
            ) : (
              inventory
                .filter((item) => {
                  if (!inventorySearch.trim()) return true;
                  const q = inventorySearch.toLowerCase();
                  return (
                    (item.nickname && item.nickname.toLowerCase().includes(q)) ||
                    item.mac.toLowerCase().includes(q) ||
                    item.vendor.toLowerCase().includes(q)
                  );
                })
                .map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-white break-words leading-snug">
                        {item.nickname || item.vendor}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 break-all leading-snug">
                        {item.mac} · {item.vendor}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setMacInput(item.mac);
                          setViewMode('single');
                        }}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-300 cursor-pointer"
                        title="Inspect MAC"
                      >
                        <Search className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteInventory(item.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* Save Device Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121222] border border-white/10 w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-cyan-400" />
                <h3 className="font-bold text-white text-sm">Save Device to Inventory</h3>
              </div>
              <button
                onClick={() => setSaveModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1 font-mono text-[11px]">MAC Address</label>
                <input
                  type="text"
                  value={singleResult.formattedColon}
                  disabled
                  className="w-full min-h-[40px] bg-[#0a0a14] border border-white/5 rounded-xl px-3 text-cyan-300 font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1 font-mono text-[11px]">
                  Device Name / Nickname
                </label>
                <input
                  type="text"
                  value={saveNickname}
                  onChange={(e) => setSaveNickname(e.target.value)}
                  placeholder="e.g. Core Switch, Office Laptop"
                  className="w-full min-h-[40px] bg-[#0a0a14] border border-white/10 rounded-xl px-3 text-white outline-none focus:border-cyan-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1 font-mono text-[11px]">
                    IP (Optional)
                  </label>
                  <input
                    type="text"
                    value={saveIp}
                    onChange={(e) => setSaveIp(e.target.value)}
                    placeholder="192.168.1.50"
                    className="w-full min-h-[40px] bg-[#0a0a14] border border-white/10 rounded-xl px-3 text-white font-mono outline-none focus:border-cyan-500/50"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1 font-mono text-[11px]">Tags</label>
                  <input
                    type="text"
                    value={saveTagInput}
                    onChange={(e) => setSaveTagInput(e.target.value)}
                    placeholder="Core, Lab"
                    className="w-full min-h-[40px] bg-[#0a0a14] border border-white/10 rounded-xl px-3 text-white outline-none focus:border-cyan-500/50"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
              <button
                onClick={() => setSaveModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs cursor-pointer"
              >
                Cancel
              </button>

              <button
                onClick={() => handleAddToInventory(singleResult)}
                className="min-h-[40px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs cursor-pointer"
              >
                Save Device
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
