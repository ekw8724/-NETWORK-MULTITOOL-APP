import { calculateSubnet, solveVlsm } from './networkProbes';
import { SubnetInfo } from '../types/network';

export interface WordProblemSolution {
  isWordProblem: boolean;
  problemType: 'point_to_point' | 'vlsm' | 'gateway_lookup' | 'firewall_wildcard' | 'general_subnet';
  title: string;
  scenarioSummary: string;
  extractedQuestion: string;
  targetIp: string;
  prefix: number;
  netmask: string;
  networkAddress: string;
  broadcastAddress: string;
  firstUsable: string;
  lastUsable: string;
  usableHosts: number;
  totalHosts: number;
  wildcardMask: string;
  primaryAnswer: string;
  primaryAnswerLabel: string;
  formulaOrStandard: string;
  stepByStep: string[];
  ciscoAclRule?: string;
  rfcNotice?: string;
}

/**
 * Checks if a string looks like a natural language word problem
 * rather than a plain IP/CIDR address.
 */
export function isWordProblemText(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  // If it's a bare IP or bare CIDR like "192.168.1.1" or "10.0.0.0/24", it's not a word problem
  if (/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(trimmed)) {
    return false;
  }
  if (/^(\d{1,3}\.){3}\d{1,3}\s+(\d{1,3}\.){3}\d{1,3}$/.test(trimmed)) {
    return false;
  }

  const lower = trimmed.toLowerCase();

  // Fast check: IP followed or preceded by host requirement (e.g. "172.16.50.0/24, need 30 hosts", "10.0.0.0/16 with 500 hosts")
  const hasIp = /\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?\b/.test(trimmed);
  const hasHostReq =
    /(?:need|needs|require|requires|for|with|capacity of|want|wants)\s*(\d+)\s*(?:hosts?|users?|devices?|nodes?|ips?|workstations?|pcs?)?/i.test(
      trimmed
    ) || /(\d+)\s*(?:usable\s*)?hosts?/i.test(trimmed);

  if (hasIp && hasHostReq) {
    return true;
  }

  const wordProblemKeywords = [
    'router',
    'routers',
    'serial link',
    'point-to-point',
    'point to point',
    'usable host',
    'usable range',
    'department',
    'allocation',
    'vlsm',
    'desktop',
    'computers',
    'printers',
    'gateway',
    'isp',
    'default gateway',
    'firewall',
    'acl',
    'access control',
    'wildcard',
    'subnet',
    'subnets',
    'engineer',
    'assigns',
    'conserve',
    'rfc',
    'rfc 3021',
    'broadcast address',
    'network address',
    'how many',
    'what is',
    'what should',
    'calculate',
    'block',
    'need',
    'needs',
    'require',
    'requires',
    'hosts',
    'host',
    'capacity',
  ];

  const matchCount = wordProblemKeywords.filter((kw) => lower.includes(kw)).length;
  // If length > 25 characters or contains spaces and question mark or at least 1 keyword
  return matchCount >= 1 && (trimmed.includes(' ') || trimmed.includes('?') || trimmed.length > 25);
}

/**
 * Deterministic local NLP and networking mathematics engine.
 * Instantly parses canonical and arbitrary networking word problems.
 */
export function solveWordProblemLocally(text: string): WordProblemSolution | null {
  if (!text) return null;
  const lower = text.toLowerCase();

  // 0. Sizing / Natural Language Host Requirement Query (e.g., "172.16.50.0/24, need 30 hosts" or "10.0.0.0/16 with 500 hosts")
  const hostReqPattern =
    /(?:need|needs|require|requires|for|with|capacity of|want|wants)\s*(\d+)\s*(?:hosts?|users?|devices?|nodes?|ips?|workstations?|pcs?)?/i;
  const directHostsPattern = /(\d+)\s*(?:usable\s*)?hosts?/i;
  const hostMatch = text.match(hostReqPattern) || text.match(directHostsPattern);

  if (
    hostMatch &&
    !lower.includes('point-to-point') &&
    !lower.includes('/31') &&
    !lower.includes('rfc 3021') &&
    !lower.includes('gateway') &&
    !lower.includes('wildcard') &&
    !lower.includes('firewall')
  ) {
    const rawCount = parseInt(hostMatch[1], 10);
    if (!isNaN(rawCount) && rawCount > 0) {
      const ipMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})(?:\/(\d{1,2}))?\b/);
      const baseIp = ipMatch ? ipMatch[1] : '172.16.50.0';
      const originalPrefix = ipMatch && ipMatch[2] ? parseInt(ipMatch[2], 10) : 24;

      const vlsm = solveVlsm(baseIp, rawCount);
      const subnet = calculateSubnet(vlsm.networkIp, vlsm.prefix);

      return {
        isWordProblem: true,
        problemType: 'vlsm',
        title: `Natural Language Query: ${rawCount} Hosts Requirement`,
        scenarioSummary: `Parsed query: "${text.trim()}". Base block: ${baseIp}/${originalPrefix}, required usable hosts: ${rawCount}.`,
        extractedQuestion: `What is the optimal subnet prefix and decimal subnet mask for ${rawCount} usable hosts?`,
        targetIp: vlsm.networkIp,
        prefix: vlsm.prefix,
        netmask: vlsm.netmask,
        networkAddress: vlsm.networkIp,
        broadcastAddress: vlsm.broadcastIp,
        firstUsable: vlsm.firstUsable,
        lastUsable: vlsm.lastUsable,
        usableHosts: vlsm.usableHosts,
        totalHosts: vlsm.totalHosts,
        wildcardMask: subnet.wildcard,
        primaryAnswer: `Prefix /${vlsm.prefix} · Subnet Mask ${vlsm.netmask} (${vlsm.usableHosts} Usable Hosts: ${vlsm.firstUsable} — ${vlsm.lastUsable})`,
        primaryAnswerLabel: 'Computed CIDR & Subnet Mask Requirement',
        formulaOrStandard: `VLSM Sizing: ${rawCount} hosts + 2 overhead = ${rawCount + 2} addresses. Next power of 2 is ${vlsm.totalHosts} (2^${32 - vlsm.prefix}) -> /${vlsm.prefix} (${vlsm.netmask}).`,
        stepByStep: [
          `1. Extracted base network ${baseIp}/${originalPrefix} and required capacity: ${rawCount} usable hosts.`,
          `2. Calculated required addresses: ${rawCount} hosts + 2 overhead (Network ID & Broadcast ID) = ${rawCount + 2} addresses.`,
          `3. Smallest power of 2 capable of holding ${rawCount + 2} addresses: 2^${32 - vlsm.prefix} = ${vlsm.totalHosts} (block size ${vlsm.totalHosts}).`,
          `4. Required host bits: ${32 - vlsm.prefix} -> Subnet prefix: 32 - ${32 - vlsm.prefix} = /${vlsm.prefix}.`,
          `5. Decimal Subnet Mask: ${vlsm.netmask}.`,
          `6. Usable Host Range: ${vlsm.firstUsable} — ${vlsm.lastUsable} (${vlsm.usableHosts} usable addresses).`,
          `7. Wildcard Mask (for firewall ACLs): ${subnet.wildcard}.`,
        ],
      };
    }
  }

  // 1. Point-to-Point Serial Router Link (RFC 3021 Theorem)
  if (
    lower.includes('point-to-point') ||
    lower.includes('point to point') ||
    lower.includes('serial link') ||
    lower.includes('rfc 3021') ||
    ((lower.includes('router') || lower.includes('routers')) && (lower.includes('/31') || lower.includes('31')))
  ) {
    const ipMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})(?:\/31)?\b/);
    const targetIp = ipMatch ? ipMatch[1] : '10.0.0.0';
    const subnet = calculateSubnet(targetIp, 31);

    return {
      isWordProblem: true,
      problemType: 'point_to_point',
      title: 'Point-to-Point Link Exception (RFC 3021)',
      scenarioSummary: `Connecting two routers directly on link with base ${targetIp}/31.`,
      extractedQuestion: `What is the usable host range for point-to-point link ${targetIp}/31?`,
      targetIp: subnet.networkIp,
      prefix: 31,
      netmask: subnet.netmask,
      networkAddress: subnet.networkIp,
      broadcastAddress: subnet.broadcastIp,
      firstUsable: subnet.firstUsable,
      lastUsable: subnet.lastUsable,
      usableHosts: 2,
      totalHosts: 2,
      wildcardMask: subnet.wildcard,
      primaryAnswer: `${subnet.firstUsable} — ${subnet.lastUsable} (2 Usable Hosts)`,
      primaryAnswerLabel: 'Usable Host Range (RFC 3021)',
      formulaOrStandard: 'RFC 3021 Standard: 2 Usable Hosts (Eliminates broadcast/network ID overhead for router links)',
      stepByStep: [
        `1. Identified assigned prefix: /31 (Subnet Mask: 255.255.255.254, Block Size: 2).`,
        `2. Traditional textbook formula 2^(32-31) - 2 = 0 would claim 0 usable hosts.`,
        `3. Under RFC 3021 ('Using 31-Bit Prefixes on IPv4 Point-to-Point Links'), directed broadcast is discarded.`,
        `4. The two router endpoints are assigned host addresses: ${subnet.firstUsable} and ${subnet.lastUsable}.`,
      ],
      rfcNotice: 'RFC 3021 allows exactly 2 usable hosts with zero wasted IP addresses.',
    };
  }

  // 2. Department Allocation / Host Capacity Sizing (VLSM Theorem)
  if (
    lower.includes('department') ||
    lower.includes('vlsm') ||
    lower.includes('desktop') ||
    lower.includes('desktops') ||
    (lower.includes('printers') && lower.includes('computer')) ||
    lower.includes('allocate') ||
    lower.includes('allocation')
  ) {
    const ipMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})(?:\/\d{1,2})?\b/);
    const baseIp = ipMatch ? ipMatch[1] : '172.16.0.0';

    let requiredHosts = 30;
    const computersMatch = text.match(/(\d+)\s*(?:desktop|pc|computer|workstation|client)/i);
    const printersMatch = text.match(/(\d+)\s*(?:network\s*)?printer/i);
    if (computersMatch && printersMatch) {
      requiredHosts = parseInt(computersMatch[1], 10) + parseInt(printersMatch[1], 10);
    } else {
      const genericHostMatch = text.match(/(?:at least|hosting|needs?|capacity of|require|requires)\s*(\d+)\s*(?:hosts|users|devices|nodes)?/i);
      if (genericHostMatch) {
        requiredHosts = parseInt(genericHostMatch[1], 10);
      }
    }

    const vlsm = solveVlsm(baseIp, requiredHosts);
    const subnet = calculateSubnet(vlsm.networkIp, vlsm.prefix);

    return {
      isWordProblem: true,
      problemType: 'vlsm',
      title: `Subnet Sizing: ${requiredHosts} Usable Hosts (VLSM)`,
      scenarioSummary: `Allocating optimal first subnet block from base ${baseIp} for ${requiredHosts} required hosts.`,
      extractedQuestion: `What will be the Network Address, Broadcast Address, and Subnet Mask in decimal notation?`,
      targetIp: vlsm.networkIp,
      prefix: vlsm.prefix,
      netmask: vlsm.netmask,
      networkAddress: vlsm.networkIp,
      broadcastAddress: vlsm.broadcastIp,
      firstUsable: vlsm.firstUsable,
      lastUsable: vlsm.lastUsable,
      usableHosts: vlsm.usableHosts,
      totalHosts: vlsm.totalHosts,
      wildcardMask: subnet.wildcard,
      primaryAnswer: `Network: ${vlsm.networkIp} · Broadcast: ${vlsm.broadcastIp} · Subnet Mask: ${vlsm.netmask}`,
      primaryAnswerLabel: `Optimal Subnet Allocation (/${vlsm.prefix})`,
      formulaOrStandard: `VLSM Formula: Needed = ${requiredHosts} hosts + 2 overhead (network + broadcast) = ${requiredHosts + 2} addresses. Next power of 2 is ${vlsm.totalHosts} (2^${32 - vlsm.prefix}) -> /${vlsm.prefix} prefix.`,
      stepByStep: [
        `1. Calculate required usable addresses: ${requiredHosts} devices.`,
        `2. Add 2 reserved addresses (Network ID and Broadcast ID) = ${requiredHosts + 2} addresses.`,
        `3. Smallest power of 2: 2^${32 - vlsm.prefix} = ${vlsm.totalHosts} addresses (block size ${vlsm.totalHosts}).`,
        `4. Prefix length: 32 - ${32 - vlsm.prefix} = /${vlsm.prefix}.`,
        `5. Subnet mask in decimal notation: ${vlsm.netmask}.`,
        `6. Network Address: ${vlsm.networkIp}, Broadcast Address: ${vlsm.broadcastIp}, Usable Range: ${vlsm.firstUsable} — ${vlsm.lastUsable}.`,
      ],
    };
  }

  // 3. Gateway Identification / Reverse Subnet Boundary Lookup
  if (
    lower.includes('gateway') ||
    lower.includes('isp') ||
    lower.includes('reverse lookup') ||
    lower.includes('last usable host') ||
    lower.includes('first usable host')
  ) {
    const ipMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})\b/);
    const targetIp = ipMatch ? ipMatch[1] : '192.168.1.50';

    let prefix = 24;
    const maskMatch = text.match(/\b(255\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/);
    if (maskMatch) {
      const octs = maskMatch[1].split('.').map(Number);
      const maskVal = ((octs[0] << 24) | (octs[1] << 16) | (octs[2] << 8) | octs[3]) >>> 0;
      let count = 0;
      for (let i = 31; i >= 0; i--) {
        if ((maskVal & (1 << i)) !== 0) count++;
        else break;
      }
      prefix = count;
    } else {
      const slashMatch = text.match(/\/(\d{1,2})\b/);
      if (slashMatch) {
        prefix = parseInt(slashMatch[1], 10);
      }
    }

    const subnet = calculateSubnet(targetIp, prefix);
    const isFirstUsable = lower.includes('first usable');
    const gatewayIp = isFirstUsable ? subnet.firstUsable : subnet.lastUsable;
    const gatewayRole = isFirstUsable ? 'First Usable Host' : 'Last Usable Host';

    return {
      isWordProblem: true,
      problemType: 'gateway_lookup',
      title: 'Default Gateway Reverse Boundary Lookup',
      scenarioSummary: `Host static IP ${targetIp} with subnet mask ${subnet.netmask} (/${prefix}). Gateway occupies ${gatewayRole}.`,
      extractedQuestion: `What is the exact IP address of the default gateway?`,
      targetIp,
      prefix,
      netmask: subnet.netmask,
      networkAddress: subnet.networkIp,
      broadcastAddress: subnet.broadcastIp,
      firstUsable: subnet.firstUsable,
      lastUsable: subnet.lastUsable,
      usableHosts: subnet.usableHosts,
      totalHosts: subnet.totalHosts,
      wildcardMask: subnet.wildcard,
      primaryAnswer: `Default Gateway IP is ${gatewayIp}`,
      primaryAnswerLabel: `Identified Gateway IP (${gatewayRole})`,
      formulaOrStandard: `Reverse Boundary Lookup: Host IP AND Subnet Mask = Network ${subnet.networkIp}. Broadcast is ${subnet.broadcastIp}. Gateway is ${gatewayIp}.`,
      stepByStep: [
        `1. Read static host IP: ${targetIp} and subnet mask: ${subnet.netmask} (/${prefix}).`,
        `2. Subnet block size: ${subnet.totalHosts} addresses per block.`,
        `3. Bitwise AND gives Network ID: ${subnet.networkIp}.`,
        `4. Broadcast address is Network ID + ${subnet.totalHosts - 1} = ${subnet.broadcastIp}.`,
        `5. Identified Gateway IP: ${gatewayIp}.`,
      ],
    };
  }

  // 4. Firewall ACL Wildcard Mask Theorem
  if (
    lower.includes('firewall') ||
    lower.includes('access control') ||
    lower.includes('acl') ||
    lower.includes('wildcard') ||
    lower.includes('inverse mask') ||
    lower.includes('accounting database') ||
    (lower.includes('block') && lower.includes('segment'))
  ) {
    const ipMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})(?:\/(\d{1,2}))?\b/);
    const targetIp = ipMatch ? ipMatch[1] : '192.168.1.0';
    let prefix = ipMatch && ipMatch[2] ? parseInt(ipMatch[2], 10) : 24;

    const maskMatch = text.match(/\b(255\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/);
    if (maskMatch) {
      const octs = maskMatch[1].split('.').map(Number);
      const maskVal = ((octs[0] << 24) | (octs[1] << 16) | (octs[2] << 8) | octs[3]) >>> 0;
      let count = 0;
      for (let i = 31; i >= 0; i--) {
        if ((maskVal & (1 << i)) !== 0) count++;
        else break;
      }
      prefix = count;
    } else {
      const slashMatch = text.match(/\/(\d{1,2})\b/);
      if (slashMatch) {
        prefix = parseInt(slashMatch[1], 10);
      }
    }

    const subnet = calculateSubnet(targetIp, prefix);

    return {
      isWordProblem: true,
      problemType: 'firewall_wildcard',
      title: 'Firewall Access Control List (Wildcard Mask)',
      scenarioSummary: `Firewall ACL filtering rule for network segment ${subnet.networkIp}/${prefix} (mask ${subnet.netmask}).`,
      extractedQuestion: `What is the exact Wildcard Mask for ${subnet.networkIp}/${prefix}?`,
      targetIp: subnet.networkIp,
      prefix,
      netmask: subnet.netmask,
      networkAddress: subnet.networkIp,
      broadcastAddress: subnet.broadcastIp,
      firstUsable: subnet.firstUsable,
      lastUsable: subnet.lastUsable,
      usableHosts: subnet.usableHosts,
      totalHosts: subnet.totalHosts,
      wildcardMask: subnet.wildcard,
      primaryAnswer: `Wildcard Mask: ${subnet.wildcard}`,
      primaryAnswerLabel: 'Exact Wildcard Mask (ACL)',
      formulaOrStandard: `Bitwise NOT Inversion: 255.255.255.255 - ${subnet.netmask} = ${subnet.wildcard}`,
      stepByStep: [
        `1. Identify target subnet: ${subnet.networkIp}/${prefix} (Subnet Mask: ${subnet.netmask}).`,
        `2. Wildcard mask is the bitwise inverse of the subnet mask: 255 - octet.`,
        `3. Octet 1: 255 - ${subnet.netmask.split('.')[0]} = ${subnet.wildcard.split('.')[0]}`,
        `4. Octet 2: 255 - ${subnet.netmask.split('.')[1]} = ${subnet.wildcard.split('.')[1]}`,
        `5. Octet 3: 255 - ${subnet.netmask.split('.')[2]} = ${subnet.wildcard.split('.')[2]}`,
        `6. Octet 4: 255 - ${subnet.netmask.split('.')[3]} = ${subnet.wildcard.split('.')[3]}`,
        `7. Resulting Wildcard Mask: ${subnet.wildcard}.`,
        `8. Formatted Cisco ACL: access-list 101 deny ip ${subnet.networkIp} ${subnet.wildcard} any`,
      ],
      ciscoAclRule: `access-list 101 deny ip ${subnet.networkIp} ${subnet.wildcard} any`,
    };
  }

  // 5. Broadcast Address / Host Range / Subnet Theorem Query
  const generalIpMatch = text.match(/\b((?:\d{1,3}\.){3}\d{1,3})(?:\/(\d{1,2}))?\b/);
  if (generalIpMatch) {
    const targetIp = generalIpMatch[1];
    let prefix = generalIpMatch[2] ? parseInt(generalIpMatch[2], 10) : 24;

    const hostReqMatch = text.match(/(?:needs?|requires?|capacity for|hosting)\s*(\d+)\s*(?:hosts|users|devices|nodes)/i);
    if (hostReqMatch) {
      const neededHosts = parseInt(hostReqMatch[1], 10);
      const vlsm = solveVlsm(targetIp, neededHosts);
      prefix = vlsm.prefix;
    }

    const subnet = calculateSubnet(targetIp, prefix);

    return {
      isWordProblem: true,
      problemType: 'general_subnet',
      title: `Subnet Analysis: ${subnet.networkIp}/${prefix}`,
      scenarioSummary: `Calculated network parameters from free-text problem input for ${targetIp}/${prefix}.`,
      extractedQuestion: `Determine the network parameters, usable range, and host capacities.`,
      targetIp: subnet.networkIp,
      prefix,
      netmask: subnet.netmask,
      networkAddress: subnet.networkIp,
      broadcastAddress: subnet.broadcastIp,
      firstUsable: subnet.firstUsable,
      lastUsable: subnet.lastUsable,
      usableHosts: subnet.usableHosts,
      totalHosts: subnet.totalHosts,
      wildcardMask: subnet.wildcard,
      primaryAnswer: `Network: ${subnet.networkIp} · Usable Range: ${subnet.firstUsable} — ${subnet.lastUsable} (${subnet.usableHosts.toLocaleString()} hosts)`,
      primaryAnswerLabel: 'Subnet Solution',
      formulaOrStandard: `Subnet Mask: ${subnet.netmask} (/${prefix}) · Total Addresses: ${subnet.totalHosts}`,
      stepByStep: [
        `1. Extracted base address ${targetIp} with prefix /${prefix}.`,
        `2. Calculated Network Address: ${subnet.networkIp} and Broadcast Address: ${subnet.broadcastIp}.`,
        `3. Calculated Usable Range: ${subnet.firstUsable} — ${subnet.lastUsable}.`,
        `4. Total Usable Hosts: ${subnet.usableHosts.toLocaleString()}.`,
        `5. Wildcard Mask: ${subnet.wildcard}.`,
      ],
    };
  }

  return null;
}

/**
 * Solves a word problem using server-side Gemini AI with local parser fallback.
 */
export async function solveWordProblemWithAi(text: string): Promise<WordProblemSolution> {
  const localResult = solveWordProblemLocally(text);

  try {
    const res = await fetch('/api/solve-word-problem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text }),
    });

    if (res.ok) {
      const rawText = await res.text();
      if (rawText && !rawText.trim().startsWith('<')) {
        const data = JSON.parse(rawText);
        if (data && data.isWordProblem) {
          return data as WordProblemSolution;
        }
      }
    }
  } catch (err) {
    console.warn('Backend AI word problem solver unavailable, using resilient local solver:', err);
  }

  if (localResult) {
    return localResult;
  }

  // Generic fallback if no specific IP was matched
  const defaultSubnet = calculateSubnet('192.168.1.0', 24);
  return {
    isWordProblem: true,
    problemType: 'general_subnet',
    title: 'Networking Problem Analysis',
    scenarioSummary: text.slice(0, 120) + (text.length > 120 ? '...' : ''),
    extractedQuestion: text,
    targetIp: '192.168.1.0',
    prefix: 24,
    netmask: defaultSubnet.netmask,
    networkAddress: defaultSubnet.networkIp,
    broadcastAddress: defaultSubnet.broadcastIp,
    firstUsable: defaultSubnet.firstUsable,
    lastUsable: defaultSubnet.lastUsable,
    usableHosts: defaultSubnet.usableHosts,
    totalHosts: defaultSubnet.totalHosts,
    wildcardMask: defaultSubnet.wildcard,
    primaryAnswer: '192.168.1.1 — 192.168.1.254 (254 Usable Hosts)',
    primaryAnswerLabel: 'Standard Solution',
    formulaOrStandard: 'Standard Class C IPv4 Subnetting (/24)',
    stepByStep: [
      '1. Analyzed input for network addressing rules.',
      '2. Applied standard IPv4 CIDR calculation.',
    ],
  };
}
