import React, { useState, useEffect } from 'react';
import {
  Copy,
  Check,
  Split,
  Shield,
  Network,
  Server,
  Sparkles,
  Terminal,
  BookOpen,
  HelpCircle,
  Brain,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { calculateSubnet, solveVlsm } from '../../services/networkProbes';
import {
  isWordProblemText,
  solveWordProblemLocally,
  solveWordProblemWithAi,
  WordProblemSolution,
} from '../../services/wordProblemSolver';
import { ValidatedInput } from '../ValidatedInput';

interface SubnetCalcViewProps {
  onBack: () => void;
}

interface SubnetResearchResult {
  headline: string;
  summary: string;
  designRecommendations: string[];
  routingAndAclNotes: string[];
  securityConsiderations: string[];
  ciscoConfigSnippet: string;
}

export const SubnetCalcView: React.FC<SubnetCalcViewProps> = ({ onBack: _onBack }) => {
  const [inputValue, setInputValue] = useState('192.168.1.0/24');
  const [ip, setIp] = useState('192.168.1.0');
  const [prefix, setPrefix] = useState(24);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Intelligent word problem & theorem state
  const [wordProblemSolution, setWordProblemSolution] = useState<WordProblemSolution | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [showFullPromptBox, setShowFullPromptBox] = useState(false);
  const [showStepByStep, setShowStepByStep] = useState(true);

  // AI Deep Research state
  const [researchQuestion, setResearchQuestion] = useState('');
  const [isDeepResearchLoading, setIsDeepResearchLoading] = useState(false);
  const [deepResearchResult, setDeepResearchResult] = useState<SubnetResearchResult | null>(null);
  const [deepResearchError, setDeepResearchError] = useState<string | null>(null);
  const [deepResearchCidr, setDeepResearchCidr] = useState<string | null>(null);

  // Compute live subnet metrics based on current IP & prefix
  const info = calculateSubnet(ip, prefix);

  // Evaluate input text: if it's natural language theorem or word problem, parse and load outcomes
  useEffect(() => {
    if (!inputValue) return;
    if (isWordProblemText(inputValue)) {
      const solution = solveWordProblemLocally(inputValue);
      if (solution) {
        setWordProblemSolution(solution);
        setIp(solution.targetIp);
        setPrefix(solution.prefix);
      }
    } else {
      // Normal IP or CIDR typed: clear active word problem card
      setWordProblemSolution(null);
    }
  }, [inputValue]);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleApplyAiAnalysis = async () => {
    if (!inputValue) return;
    setIsAiLoading(true);
    try {
      const aiSolution = await solveWordProblemWithAi(inputValue);
      if (aiSolution) {
        setWordProblemSolution(aiSolution);
        setIp(aiSolution.targetIp);
        setPrefix(aiSolution.prefix);
      }
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleRunDeepResearch = async () => {
    setIsDeepResearchLoading(true);
    setDeepResearchError(null);
    try {
      const res = await fetch('/api/ai/subnet-research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          cidr: info.cidr,
          ip: info.ip,
          prefix,
          netmask: info.netmask,
          networkIp: info.networkIp,
          broadcastIp: info.broadcastIp,
          firstUsable: info.firstUsable,
          lastUsable: info.lastUsable,
          usableHosts: info.usableHosts,
          totalHosts: info.totalHosts,
          wildcard: info.wildcard,
          ipClass: info.ipClass,
          isPrivate: info.isPrivate,
          question: researchQuestion.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.research) {
        setDeepResearchError(
          data?.error || `Deep research request failed (HTTP ${res.status}).`
        );
        return;
      }

      setDeepResearchResult(data.research as SubnetResearchResult);
      setDeepResearchCidr(info.cidr);
    } catch (err: any) {
      setDeepResearchError(
        err?.message || 'Unable to reach /api/ai/subnet-research.'
      );
    } finally {
      setIsDeepResearchLoading(false);
    }
  };

  // Subnet splitter helper (split current network into next subnets)
  const nextPrefix = Math.min(30, prefix + 1);
  const sub1 = calculateSubnet(info.networkIp, nextPrefix);
  const sub2 = calculateSubnet(
    calculateSubnet(info.broadcastIp, nextPrefix).networkIp,
    nextPrefix
  );

  return (
    <div className="flex-1 flex flex-col bg-[#0d0d17] text-slate-100 select-none overflow-hidden">
      {/* Sub-toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#121222] border-b border-white/5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="text-[11px] text-slate-400 font-mono break-all leading-snug">
            {info.cidr} · {info.netmask}
          </div>
          {wordProblemSolution && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 shrink-0">
              <Brain className="w-3 h-3 text-emerald-400" />
              <span>Solved</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {inputValue !== '192.168.1.0/24' && (
            <button
              onClick={() => {
                setInputValue('192.168.1.0/24');
                setIp('192.168.1.0');
                setPrefix(24);
                setWordProblemSolution(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#18182e] hover:bg-[#20203a] border border-white/5 text-[11px] font-medium text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors"
              title="Reset Calculator"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* CALCULATOR VIEW WITH INTELLIGENT THEOREM & QUESTION ACCEPTOR */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Inputs Section */}
        <div className="p-3 pb-2 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-300">
              <Brain className="w-3.5 h-3.5 text-cyan-400" />
              <span>Target IP, CIDR, or Theorem / Question:</span>
            </div>
            <button
              onClick={() => setShowFullPromptBox(!showFullPromptBox)}
              className="text-[10px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
            >
              <span>{showFullPromptBox ? 'Single Line Input' : 'Multi-Line Prompt'}</span>
              {showFullPromptBox ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          {showFullPromptBox ? (
            <div className="space-y-1.5">
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                rows={3}
                placeholder="Type or paste any networking theorem question, word problem, or host requirement (e.g., '172.16.50.0/24, need 30 hosts', 'Wildcard mask for /26', 'Gateway for 192.168.1.50/28')..."
                className="w-full bg-[#121222] border border-cyan-500/30 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
              />
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-400">Intelligently detects host counts, masks, subnets, and theorems</span>
                <button
                  onClick={handleApplyAiAnalysis}
                  disabled={isAiLoading}
                  className="px-2 py-0.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 rounded font-medium flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                >
                  {isAiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  <span>Deep AI Reasoning</span>
                </button>
              </div>
            </div>
          ) : (
            <ValidatedInput
              value={inputValue}
              onChange={(val) => {
                setInputValue(val);
              }}
              onValidationChange={(res) => {
                if (res.isValid) {
                  if (res.cleanHost) setIp(res.cleanHost);
                  if (res.prefix !== undefined) setPrefix(res.prefix);
                }
              }}
              criteria={['cidr', 'ipv4', 'word_problem']}
              placeholder="Type IP, CIDR (/24), or any networking theorem / question..."
              hint="Accepts standard CIDR notation or arbitrary networking word problems"
              storageKey="subnet_calc"
            />
          )}
        </div>

          {/* Subnet Details & Active Word Problem Outcomes */}
          <div className="flex-1 overflow-y-auto px-3 py-1 space-y-2">
            {/* 🧠 DYNAMIC WORD PROBLEM OUTCOME CARD (Appears when natural language query is detected) */}
            {wordProblemSolution && (
              <div className="bg-gradient-to-r from-amber-500/15 via-[#18182e] to-purple-500/10 p-3.5 rounded-2xl border border-amber-500/30 shadow-lg space-y-2.5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold">
                      <Brain className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>{wordProblemSolution.title}</span>
                      </div>
                      <p className="text-[10px] text-amber-300/90 font-mono">
                        Auto-Populated Calculator: {wordProblemSolution.targetIp}/{wordProblemSolution.prefix} ({wordProblemSolution.netmask})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={handleApplyAiAnalysis}
                      disabled={isAiLoading}
                      className="px-2 py-1 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 text-[10px] rounded-lg font-medium flex items-center gap-1 transition-colors"
                    >
                      {isAiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>{isAiLoading ? 'Analyzing...' : 'AI Explain'}</span>
                    </button>
                    <button
                      onClick={() => {
                        setInputValue('192.168.1.0/24');
                        setIp('192.168.1.0');
                        setPrefix(24);
                        setWordProblemSolution(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white"
                      title="Clear Query & Reset to /24"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Query Summary & Auto-Population Confirmation Banner */}
                <div className="flex items-center justify-between text-[10px] bg-[#10101c]/90 px-2.5 py-1.5 rounded-lg border border-white/5 font-mono">
                  <span className="text-slate-300 truncate max-w-[70%]">
                    Query: "{inputValue}"
                  </span>
                  <span className="text-emerald-400 font-semibold flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span>Auto-Populated</span>
                  </span>
                </div>

                {/* Primary Direct Answer Callout */}
                <div className="bg-[#121221] p-2.5 rounded-xl border border-emerald-500/30 space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-emerald-400 font-bold uppercase tracking-wider">
                      {wordProblemSolution.primaryAnswerLabel}:
                    </span>
                    <button
                      onClick={() => copyToClipboard(wordProblemSolution.primaryAnswer, 'ans')}
                      className="text-slate-400 hover:text-white flex items-center gap-1"
                    >
                      {copiedKey === 'ans' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === 'ans' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="text-xs font-mono font-bold text-white text-emerald-300 select-all">
                    {wordProblemSolution.primaryAnswer}
                  </div>
                  <div className="text-[10px] text-slate-400 pt-0.5">
                    {wordProblemSolution.formulaOrStandard}
                  </div>
                </div>

                {/* Step-by-Step Derivation */}
                <div className="space-y-1 pt-1 border-t border-white/5">
                  <button
                    onClick={() => setShowStepByStep(!showStepByStep)}
                    className="flex items-center justify-between w-full text-[10px] font-semibold text-slate-400 hover:text-slate-200"
                  >
                    <span>Step-by-Step Mathematical Derivation ({wordProblemSolution.stepByStep.length} steps):</span>
                    {showStepByStep ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>

                  {showStepByStep && (
                    <div className="space-y-1 text-[11px] font-mono text-slate-300 bg-[#10101c] p-2.5 rounded-xl border border-white/5">
                      {wordProblemSolution.stepByStep.map((step, sIdx) => (
                        <div key={sIdx} className="leading-relaxed">
                          {step}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CIDR Slider (Syncs with problem prefix) */}
            <div className="bg-[#141424] p-3 rounded-xl border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400">Prefix / Netmask:</span>
                <span className="text-cyan-300 font-bold">
                  /{prefix} ({info.netmask})
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="32"
                value={prefix}
                onChange={(e) => setPrefix(parseInt(e.target.value, 10))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-600 font-mono">
                <span>/0</span>
                <span>/8</span>
                <span>/16</span>
                <span>/24</span>
                <span>/27 (VLSM)</span>
                <span>/31 (RFC3021)</span>
                <span>/32</span>
              </div>
            </div>

            {/* RFC 3021 Alert Banner if /31 */}
            {info.isPointToPoint && (
              <div className="bg-gradient-to-r from-amber-500/20 to-amber-600/10 p-2.5 rounded-xl border border-amber-500/30 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Network className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <span className="font-bold text-amber-300">RFC 3021 Point-to-Point Link</span>
                    <p className="text-[10px] text-slate-300">
                      Allows exactly 2 usable hosts with no broadcast/network ID overhead.
                    </p>
                  </div>
                </div>
                <span className="font-mono text-emerald-400 font-bold text-xs bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  2 Hosts
                </span>
              </div>
            )}

            {/* ISP Gateway reverse lookup callout if a non-network host is entered */}
            {info.ip !== info.networkIp && prefix <= 30 && (
              <div className="bg-[#141a2e] p-2.5 rounded-xl border border-emerald-500/30 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-bold text-emerald-300">ISP Default Gateway (Last Usable Host)</span>
                    <p className="text-[10px] text-slate-300">
                      Host <code className="text-white font-mono">{info.ip}</code> belongs to network <code className="text-white font-mono">{info.networkIp}/{prefix}</code>
                    </p>
                  </div>
                </div>
                <span className="font-mono text-emerald-300 font-bold text-xs bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  {info.ispGatewayIp}
                </span>
              </div>
            )}

            {/* Subnet Details Grid */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#121221] p-2.5 rounded-xl border border-white/5">
                <div className="text-[10px] text-slate-500 font-medium">Network Address</div>
                <div className="font-mono font-bold text-white mt-0.5 break-all">{info.networkIp}</div>
              </div>
              <div className="bg-[#121221] p-2.5 rounded-xl border border-white/5">
                <div className="text-[10px] text-slate-500 font-medium">Broadcast Address</div>
                <div className="font-mono font-bold text-white mt-0.5 break-all">{info.broadcastIp}</div>
              </div>
            </div>

            <div className="bg-[#121221] p-3 rounded-xl border border-white/5 space-y-2">
              <div className="flex items-center justify-between border-b border-white/5 pb-2 text-xs">
                <span className="text-slate-400">Usable Host Range:</span>
                <span className="font-mono font-semibold text-cyan-300">
                  {info.firstUsable} — {info.lastUsable}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-white/5 pb-2 text-xs">
                <span className="text-slate-400">Usable Hosts:</span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {info.usableHosts.toLocaleString()}
                  {info.isPointToPoint && <span className="text-[10px] text-amber-300 font-normal ml-1.5">(RFC 3021)</span>}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-white/5 pb-2 text-xs">
                <span className="text-slate-400">Total Addresses:</span>
                <span className="font-mono font-semibold text-slate-200 tabular-nums">
                  {info.totalHosts.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-white/5 pb-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-purple-400" />
                  <span className="text-slate-400">Wildcard Mask (ACL):</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-purple-300 font-bold">
                  <span>{info.wildcard}</span>
                  <button
                    onClick={() => copyToClipboard(info.wildcard, 'wildcard')}
                    className="p-1 hover:text-white transition-colors"
                  >
                    {copiedKey === 'wildcard' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-500" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Class & Type:</span>
                <span className="font-mono text-purple-300">
                  {info.ipClass} · {info.isPrivate ? 'Private RFC1918' : 'Public IP'}
                </span>
              </div>
            </div>

            {/* AI Deep Research Panel (Always Rendered Directly Below Subnet Breakdown Table) */}
            <section
              aria-label="AI Deep Research"
              className="bg-gradient-to-br from-[#141428] via-[#121222] to-[#1a132c] p-3.5 rounded-2xl border border-purple-500/30 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-500/30 text-purple-300 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-white leading-snug">
                      AI Deep Research
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug break-words">
                      Architectural breakdown, routing/ACL rules &amp; Cisco deployment guidance for{' '}
                      <span className="font-mono text-cyan-300">{info.cidr}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunDeepResearch}
                  disabled={isDeepResearchLoading}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {isDeepResearchLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Researching...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Deep Research</span>
                    </>
                  )}
                </button>
              </div>

              <input
                type="text"
                value={researchQuestion}
                onChange={(e) => setResearchQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isDeepResearchLoading) {
                    handleRunDeepResearch();
                  }
                }}
                placeholder="Optional focus (e.g., VLAN sizing for 40 phones, OSPF summary, DMZ firewall ACL)..."
                className="w-full min-h-[40px] bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-400/60"
              />

              {deepResearchError && (
                <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-snug break-words">{deepResearchError}</span>
                </div>
              )}

              {deepResearchResult && (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-purple-200 leading-snug">
                      {deepResearchResult.headline}
                    </div>
                    {deepResearchCidr && (
                      <span className="px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/30 text-[10px] font-mono text-purple-200">
                        {deepResearchCidr}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed break-words">
                    {deepResearchResult.summary}
                  </p>

                  {deepResearchResult.designRecommendations?.length > 0 && (
                    <div className="bg-black/30 p-3 rounded-xl border border-white/5 space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-cyan-300">
                        Architecture &amp; Capacity Notes
                      </div>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4 leading-snug">
                        {deepResearchResult.designRecommendations.map((item, idx) => (
                          <li key={idx} className="break-words">{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {deepResearchResult.routingAndAclNotes?.length > 0 && (
                    <div className="bg-black/30 p-3 rounded-xl border border-white/5 space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-emerald-300">
                        Routing &amp; Wildcard ACL Guidance
                      </div>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4 leading-snug">
                        {deepResearchResult.routingAndAclNotes.map((item, idx) => (
                          <li key={idx} className="break-words">{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {deepResearchResult.securityConsiderations?.length > 0 && (
                    <div className="bg-black/30 p-3 rounded-xl border border-white/5 space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-amber-300">
                        Security &amp; Operational Pitfalls
                      </div>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4 leading-snug">
                        {deepResearchResult.securityConsiderations.map((item, idx) => (
                          <li key={idx} className="break-words">{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {deepResearchResult.ciscoConfigSnippet && (
                    <div className="bg-[#090912] p-3 rounded-xl border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="uppercase tracking-wider font-semibold">
                          Cisco IOS Deployment Snippet
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(deepResearchResult.ciscoConfigSnippet, 'deep_cisco')
                          }
                          className="flex items-center gap-1 text-slate-300 hover:text-cyan-300 cursor-pointer"
                        >
                          {copiedKey === 'deep_cisco' ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedKey === 'deep_cisco' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <pre className="text-[11px] font-mono text-cyan-300 whitespace-pre-wrap break-all leading-relaxed select-all">
                        {deepResearchResult.ciscoConfigSnippet}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Cisco ACL Syntax Helper */}
            <div className="bg-[#10101c] p-2.5 rounded-xl border border-white/5 font-mono text-[11px] space-y-1">
              <div className="flex items-center justify-between text-slate-500 text-[10px] font-sans">
                <div className="flex items-center gap-1">
                  <Terminal className="w-3 h-3 text-cyan-400" />
                  <span>Cisco ACL Wildcard Rule Template</span>
                </div>
                <button
                  onClick={() => copyToClipboard(`access-list 101 deny ip ${info.networkIp} ${info.wildcard} any`, 'cisco_acl')}
                  className="hover:text-cyan-300 text-[10px] flex items-center gap-1 text-slate-400"
                >
                  {copiedKey === 'cisco_acl' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'cisco_acl' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="text-cyan-300 break-all select-all">
                access-list 101 deny ip {info.networkIp} {info.wildcard} any
              </div>
            </div>

            {/* Binary Bitwise Breakdown */}
            <div className="bg-[#10101c] p-3 rounded-xl border border-white/5 font-mono text-[11px] space-y-1">
              <div className="text-slate-500 text-[10px] font-sans">Binary Netmask</div>
              <div className="text-cyan-400 break-all">{info.binaryMask}</div>
              <div className="text-slate-500 text-[10px] font-sans pt-1">Binary IP</div>
              <div className="text-slate-300 break-all">{info.binaryIp}</div>
            </div>

            {/* Subnet Splitting Assistant */}
            {prefix <= 30 && (
              <div className="bg-[#121221] p-3 rounded-xl border border-white/5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <Split className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Divide Subnet (/{prefix} &rarr; /{nextPrefix})</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">Bit borrowing +1 bit</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <button
                    onClick={() => setPrefix(nextPrefix)}
                    className="p-2 rounded-lg bg-[#18182b] hover:bg-[#20203a] border border-white/5 text-left text-slate-200 transition-colors"
                  >
                    <div className="text-cyan-300 font-bold">{sub1.cidr}</div>
                    <div className="text-[10px] text-slate-500">{sub1.usableHosts} usable hosts</div>
                  </button>
                  <button
                    onClick={() => {
                      setIp(sub2.networkIp);
                      setPrefix(nextPrefix);
                    }}
                    className="p-2 rounded-lg bg-[#18182b] hover:bg-[#20203a] border border-white/5 text-left text-slate-200 transition-colors"
                  >
                    <div className="text-purple-300 font-bold">{sub2.cidr}</div>
                    <div className="text-[10px] text-slate-500">{sub2.usableHosts} usable hosts</div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
    </div>
  );
};
