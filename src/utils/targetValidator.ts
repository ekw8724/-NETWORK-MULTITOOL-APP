import { isWordProblemText, solveWordProblemLocally } from '../services/wordProblemSolver';

export type TargetType =
  | 'ipv4'
  | 'ipv6'
  | 'domain'
  | 'url'
  | 'cidr'
  | 'host_port'
  | 'word_problem'
  | 'invalid'
  | 'empty';

export type TargetKindAlias =
  | TargetType
  | 'ip'        // accepts ipv4 or ipv6
  | 'host'      // accepts ipv4, ipv6, domain
  | 'hostname'  // alias for domain
  | 'any';      // accepts any valid target

export interface TargetValidationResult {
  isValid: boolean;
  type: TargetType;
  typeLabel: string;
  rawInput: string;
  cleanHost: string;
  port?: number;
  scheme?: string;

  prefix?: number;
  message: string;
  errorDetail?: string;
  normalizedUrl?: string;
  normalized?: string;
}

export type ValidationCriteria =
  | TargetKindAlias
  | TargetKindAlias[]
  | {
      allowedKinds?: TargetKindAlias[];
      required?: boolean;
      customValidator?: (value: string) => Partial<TargetValidationResult> | null | undefined;
    }
  | ((value: string) => TargetValidationResult);

export function getHumanTypeLabel(type: TargetType): string {
  switch (type) {
    case 'ipv4':
      return 'IPv4 address';
    case 'ipv6':
      return 'IPv6 address';
    case 'domain':
      return 'Hostname';
    case 'url':
      return 'URL';
    case 'cidr':
      return 'CIDR subnet';
    case 'host_port':
      return 'Host:Port';
    case 'word_problem':
      return 'Word Problem';
    default:
      return '';
  }
}

/**
 * Validates any network target string strictly offline.
 * Parallels netkit/validate.py:
 * - Trims whitespace
 * - Accepts uppercase/lowercase
 * - Strips single trailing dot
 * - Validates IPv4 (0-255, rejects leading zeros)
 * - Validates IPv6 (including bracketed [::1]:8080)
 * - Validates Hostnames (1-63 char labels, total max 253, no hyphens on edges)
 * - Validates URLs (requires scheme and host)
 * - Validates CIDR (standard /prefix and space-separated "IP Netmask" forms)
 * - Validates Ports (1-65535)
 */
export function validateNetworkTarget(input: string): TargetValidationResult {
  if (input === null || input === undefined) {
    return {
      isValid: false,
      type: 'empty',
      typeLabel: '',
      rawInput: '',
      cleanHost: '',
      message: 'Enter a host, IP address, URL, or CIDR',
    };
  }

  let text = input.trim();

  if (!text) {
    return {
      isValid: false,
      type: 'empty',
      typeLabel: '',
      rawInput: '',
      cleanHost: '',
      message: 'Enter a host, IP address, URL, or CIDR',
    };
  }

  // 0. Intelligent Word Problem Detection
  if (isWordProblemText(text)) {
    const solution = solveWordProblemLocally(text);
    if (solution) {
      return {
        isValid: true,
        type: 'word_problem',
        typeLabel: 'Word Problem',
        rawInput: input,
        cleanHost: solution.targetIp,
        prefix: solution.prefix,
        normalized: `${solution.targetIp}/${solution.prefix}`,
        message: `✨ Solved: ${solution.title} (${solution.primaryAnswerLabel}: ${solution.primaryAnswer})`,
      };
    }
  }

  // Strip single trailing dot from domains if not root dot alone
  if (text.endsWith('.') && text.length > 1 && !text.endsWith('..')) {
    text = text.slice(0, -1);
  }


  // 1. CIDR Space-separated Netmask Form: "10.0.0.5 255.255.255.0"
  if (text.includes(' ')) {
    const parts = text.split(/\s+/);
    if (parts.length === 2) {
      const [ipCandidate, maskCandidate] = parts;
      const ipCheck = validateIpv4(ipCandidate);
      const prefix = parseMaskToPrefix(maskCandidate);
      if (ipCheck.valid && prefix !== null) {
        return {
          isValid: true,
          type: 'cidr',
          typeLabel: 'CIDR subnet',
          rawInput: input,
          cleanHost: ipCandidate,
          prefix,
          normalized: `${ipCandidate}/${prefix}`,
          message: `IPv4 CIDR subnet (mask /${prefix})`,
        };
      } else if (ipCheck.valid && prefix === null) {
        return {
          isValid: false,
          type: 'invalid',
          typeLabel: 'Invalid mask',
          rawInput: input,
          cleanHost: ipCandidate,
          message: `"${maskCandidate}" is not a valid subnet mask`,
          errorDetail: 'Expected a valid dotted decimal mask like 255.255.255.0',
        };
      }
    }
  }

  // 2. CIDR Prefix Form: "192.168.1.0/24" or "10.0.0.0/8"
  if (text.includes('/') && !text.includes('://')) {
    const [ipPart, prefixPart] = text.split('/');
    const prefixNum = parseInt(prefixPart, 10);
    const ipCheck = validateIpv4(ipPart);

    if (ipCheck.valid && !isNaN(prefixNum) && prefixNum >= 0 && prefixNum <= 32) {
      return {
        isValid: true,
        type: 'cidr',
        typeLabel: 'CIDR subnet',
        rawInput: input,
        cleanHost: ipPart,
        prefix: prefixNum,
        normalized: `${ipPart}/${prefixNum}`,
        message: `IPv4 CIDR subnet (/${prefixNum})`,
      };
    } else if (ipCheck.valid && (isNaN(prefixNum) || prefixNum < 0 || prefixNum > 32)) {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid CIDR',
        rawInput: input,
        cleanHost: ipPart,
        message: `Invalid CIDR prefix "/${prefixPart}"`,
        errorDetail: 'Prefix must be an integer between 0 and 32 (e.g. /24)',
      };
    } else if (!ipCheck.valid) {
      // Check IPv6 CIDR e.g. 2001:db8::/32
      const v6Check = validateIpv6(ipPart);
      if (v6Check.valid && !isNaN(prefixNum) && prefixNum >= 0 && prefixNum <= 128) {
        return {
          isValid: true,
          type: 'cidr',
          typeLabel: 'IPv6 CIDR subnet',
          rawInput: input,
          cleanHost: ipPart,
          prefix: prefixNum,
          normalized: `${ipPart}/${prefixNum}`,
          message: `IPv6 CIDR subnet (/${prefixNum})`,
        };
      }
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid CIDR',
        rawInput: input,
        cleanHost: ipPart,
        message: `Invalid IP in CIDR specification: ${ipCheck.reason || 'Malformed IP'}`,
        errorDetail: ipCheck.reason,
      };
    }
  }

  // 3. Bracketed IPv6 with Port: e.g. [::1]:8080 or [2001:db8::1]:443
  if (text.startsWith('[') && text.includes(']')) {
    const closeBracket = text.indexOf(']');
    const v6Candidate = text.slice(1, closeBracket);
    const rest = text.slice(closeBracket + 1);

    const v6Check = validateIpv6(v6Candidate);
    if (rest.startsWith(':')) {
      const portStr = rest.slice(1);
      const portCheck = validatePort(portStr);
      if (!portCheck.valid) {
        return {
          isValid: false,
          type: 'invalid',
          typeLabel: 'Invalid port',
          rawInput: input,
          cleanHost: v6Candidate,
          message: portCheck.reason || `Invalid port "${portStr}"`,
          errorDetail: 'Port must be an integer between 1 and 65535',
        };
      }
      if (v6Check.valid) {
        return {
          isValid: true,
          type: 'host_port',
          typeLabel: 'IPv6:Port',
          rawInput: input,
          cleanHost: v6Candidate,
          port: portCheck.port,
          normalized: `[${v6Candidate}]:${portCheck.port}`,
          message: `IPv6 address with port ${portCheck.port}`,
        };
      }
    } else if (rest === '' && v6Check.valid) {
      return {
        isValid: true,
        type: 'ipv6',
        typeLabel: 'IPv6 address',
        rawInput: input,
        cleanHost: v6Candidate,
        normalized: v6Candidate,
        message: 'Valid IPv6 address (bracketed)',
      };
    }
    if (!v6Check.valid) {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid IPv6',
        rawInput: input,
        cleanHost: v6Candidate,
        message: `Invalid IPv6 address: ${v6Check.reason || 'Malformed'}`,
        errorDetail: v6Check.reason,
      };
    }
  }

  // 4. URL format (e.g. https://api.example.com:8443/path or http://192.168.1.1)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text)) {
    try {
      const parsed = new URL(text);
      const host = parsed.hostname;
      const port = parsed.port ? parseInt(parsed.port, 10) : undefined;
      const scheme = parsed.protocol.replace(':', '');

      if (!host) {
        return {
          isValid: false,
          type: 'invalid',
          typeLabel: 'Invalid URL',
          rawInput: input,
          cleanHost: '',
          message: 'URL must contain a host component',
          errorDetail: 'Example: https://google.com or http://192.168.1.1',
        };
      }

      const hostValidation = validateHostnameOrIp(host);
      if (hostValidation.isValid) {
        return {
          isValid: true,
          type: 'url',
          typeLabel: 'URL',
          rawInput: input,
          cleanHost: host,
          port,
          scheme,
          normalizedUrl: parsed.href,
          normalized: parsed.href,
          message: `URL (Host: ${host}${port ? `:${port}` : ''})`,
        };
      } else {
        return {
          isValid: false,
          type: 'invalid',
          typeLabel: 'Invalid URL Host',
          rawInput: input,
          cleanHost: host,
          message: `Invalid URL host "${host}"`,
          errorDetail: hostValidation.errorDetail,
        };
      }
    } catch (e: any) {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid URL',
        rawInput: input,
        cleanHost: text,
        message: 'Malformed URL format',
        errorDetail: e?.message || 'Check scheme and host syntax',
      };
    }
  }

  // 5. Host:Port format (e.g. 192.168.1.1:80, example.com:443)
  if (text.includes(':') && !text.includes('::') && !text.includes('/')) {
    const colonIndex = text.lastIndexOf(':');
    const hostPart = text.substring(0, colonIndex);
    const portPart = text.substring(colonIndex + 1);

    const portCheck = validatePort(portPart);
    if (!portCheck.valid) {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid port',
        rawInput: input,
        cleanHost: hostPart,
        message: portCheck.reason || `Invalid port "${portPart}"`,
        errorDetail: 'Port must be between 1 and 65535',
      };
    }

    const hostCheck = validateHostnameOrIp(hostPart);
    if (hostCheck.isValid) {
      return {
        isValid: true,
        type: 'host_port',
        typeLabel: 'Host:Port',
        rawInput: input,
        cleanHost: hostPart,
        port: portCheck.port,
        normalized: `${hostPart}:${portCheck.port}`,
        message: `${hostCheck.kind === 'ipv4' ? 'IPv4' : 'Hostname'} with port ${portCheck.port}`,
      };
    } else {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid host',
        rawInput: input,
        cleanHost: hostPart,
        message: `Invalid host in "${text}": ${hostCheck.errorDetail}`,
        errorDetail: hostCheck.errorDetail,
      };
    }
  }

  // 6. IPv4 Address check
  const ipv4Check = validateIpv4(text);
  if (ipv4Check.valid) {
    return {
      isValid: true,
      type: 'ipv4',
      typeLabel: 'IPv4 address',
      rawInput: input,
      cleanHost: text,
      normalized: text,
      message: `${text} is a valid IPv4 address`,
    };
  } else if (ipv4Check.attempted) {
    return {
      isValid: false,
      type: 'invalid',
      typeLabel: 'Invalid IPv4',
      rawInput: input,
      cleanHost: text,
      message: `${text} is not a valid IPv4 address`,
      errorDetail: ipv4Check.reason,
    };
  }

  // 7. IPv6 Address check
  if (text.includes(':')) {
    const ipv6Check = validateIpv6(text);
    if (ipv6Check.valid) {
      return {
        isValid: true,
        type: 'ipv6',
        typeLabel: 'IPv6 address',
        rawInput: input,
        cleanHost: text,
        normalized: text.toLowerCase(),
        message: `${text} is a valid IPv6 address`,
      };
    } else {
      return {
        isValid: false,
        type: 'invalid',
        typeLabel: 'Invalid IPv6',
        rawInput: input,
        cleanHost: text,
        message: `${text} is not a valid IPv6 address`,
        errorDetail: ipv6Check.reason,
      };
    }
  }

  // 8. FQDN / Hostname check
  const domainCheck = validateDomainName(text);
  if (domainCheck.valid) {
    return {
      isValid: true,
      type: 'domain',
      typeLabel: 'Hostname',
      rawInput: input,
      cleanHost: text.toLowerCase(),
      normalized: text.toLowerCase(),
      message: `${text} is a valid hostname`,
    };
  }

  // 9. Input failed all checks
  return {
    isValid: false,
    type: 'invalid',
    typeLabel: 'Invalid target',
    rawInput: input,
    cleanHost: text,
    message: `"${text}" is not a valid target`,
    errorDetail: domainCheck.reason || 'Must be a valid IPv4, IPv6, or domain name',
  };
}

/**
 * Validates against specific tool criteria.
 * Enforces kind restrictions (e.g. ping allows ip/hostname/url, subnet calc allows cidr only).
 */
export function validateWithCriteria(
  input: string,
  criteria?: ValidationCriteria
): TargetValidationResult {
  const baseResult = validateNetworkTarget(input);

  if (baseResult.type === 'empty') {
    return baseResult;
  }

  if (!criteria) {
    return baseResult;
  }

  // Custom validation function
  if (typeof criteria === 'function') {
    return criteria(input);
  }

  // Allowed kinds check
  let allowedKinds: TargetKindAlias[] = [];
  let customValidator: ((val: string) => Partial<TargetValidationResult> | null | undefined) | undefined;

  if (Array.isArray(criteria)) {
    allowedKinds = criteria;
  } else if (typeof criteria === 'string') {
    allowedKinds = [criteria];
  } else if (typeof criteria === 'object') {
    if (criteria.allowedKinds) {
      allowedKinds = criteria.allowedKinds;
    }
    if (criteria.customValidator) {
      customValidator = criteria.customValidator;
    }
  }

  if (customValidator) {
    const customRes = customValidator(input);
    if (customRes) {
      return {
        ...baseResult,
        ...customRes,
      } as TargetValidationResult;
    }
  }

  if (allowedKinds.length === 0 || allowedKinds.includes('any')) {
    return baseResult;
  }

  // Check if baseResult.type matches allowed kinds
  const matches = allowedKinds.some((kind) => {
    if (kind === 'any') return true;
    if (kind === 'ip' && (baseResult.type === 'ipv4' || baseResult.type === 'ipv6')) return true;
    if (kind === 'host' && (baseResult.type === 'ipv4' || baseResult.type === 'ipv6' || baseResult.type === 'domain')) return true;
    if (kind === 'hostname' && baseResult.type === 'domain') return true;
    if (baseResult.type === 'word_problem' && (kind === 'cidr' || kind === 'word_problem')) return true;
    return baseResult.type === kind;
  });


  if (!matches && baseResult.isValid) {
    const readableAllowed = allowedKinds
      .map((k) => {
        if (k === 'domain' || k === 'hostname') return 'hostname';
        if (k === 'cidr') return 'CIDR subnet (e.g. 192.168.1.0/24)';
        if (k === 'ip') return 'IP address';
        if (k === 'host') return 'host or IP';
        return k;
      })
      .join(', ');

    return {
      ...baseResult,
      isValid: false,
      message: `Invalid input type: Expected ${readableAllowed}`,
      errorDetail: `"${input.trim()}" was detected as a ${baseResult.typeLabel}, which is not accepted by this tool.`,
    };
  }

  return baseResult;
}

/**
 * Validates integer port 1-65535
 */
function validatePort(portStr: string): { valid: boolean; port?: number; reason?: string } {
  if (!portStr) {
    return { valid: false, reason: 'Port number cannot be empty' };
  }
  if (!/^\d+$/.test(portStr)) {
    return { valid: false, reason: `Port "${portStr}" contains non-digit characters` };
  }
  const val = parseInt(portStr, 10);
  if (val < 1 || val > 65535) {
    return { valid: false, reason: `Port ${val} out of range (must be 1–65535)` };
  }
  return { valid: true, port: val };
}

/**
 * Validates either Hostname or IP
 */
function validateHostnameOrIp(str: string): { isValid: boolean; kind?: 'ipv4' | 'ipv6' | 'domain'; errorDetail?: string } {
  const ip = validateIpv4(str);
  if (ip.valid) return { isValid: true, kind: 'ipv4' };
  const v6 = validateIpv6(str);
  if (v6.valid) return { isValid: true, kind: 'ipv6' };
  const domain = validateDomainName(str);
  if (domain.valid) return { isValid: true, kind: 'domain' };
  return { isValid: false, errorDetail: domain.reason || ip.reason };
}

/**
 * Validates IPv4 (4 octets, 0-255 each, rejects leading zeros unless '0')
 */
function validateIpv4(ip: string): { valid: boolean; attempted: boolean; reason?: string } {
  const parts = ip.split('.');
  const attempted = parts.length > 1 && parts.some((p) => /^\d+$/.test(p));

  if (parts.length !== 4) {
    return {
      valid: false,
      attempted,
      reason: parts.length < 4 ? `Incomplete IPv4 address (${parts.length}/4 octets)` : 'Too many octets (expected 4)',
    };
  }

  for (let i = 0; i < 4; i++) {
    const octet = parts[i];
    if (octet === '') {
      return { valid: false, attempted: true, reason: `Octet ${i + 1} is empty` };
    }
    if (!/^\d+$/.test(octet)) {
      return { valid: false, attempted: true, reason: `Octet ${i + 1} "${octet}" contains non-digit characters` };
    }
    const num = parseInt(octet, 10);
    if (num < 0 || num > 255) {
      return { valid: false, attempted: true, reason: `Octet ${i + 1} (${num}) out of range (must be 0–255)` };
    }
    if (octet.length > 1 && octet.startsWith('0')) {
      return { valid: false, attempted: true, reason: `Octet ${i + 1} ("${octet}") has prohibited leading zero` };
    }
  }

  return { valid: true, attempted: true };
}

/**
 * Validates standard IPv6 address formats
 */
function validateIpv6(ip: string): { valid: boolean; reason?: string } {
  const regex =
    /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;

  if (regex.test(ip)) {
    return { valid: true };
  }
  return { valid: false, reason: 'Invalid hex groups or colon distribution in IPv6' };
}

/**
 * Validates domain names according to RFC 1035 / RFC 1123
 */
function validateDomainName(domain: string): { valid: boolean; reason?: string } {
  if (!domain) {
    return { valid: false, reason: 'Hostname cannot be empty' };
  }

  if (domain.length > 253) {
    return { valid: false, reason: `Hostname length (${domain.length}) exceeds maximum of 253 characters` };
  }

  if (domain === 'localhost' || domain === 'gateway' || domain === 'router') {
    return { valid: true };
  }

  if (domain.includes('..') || domain.startsWith('.') || domain.endsWith('.')) {
    return { valid: false, reason: 'Hostname contains consecutive or trailing dots' };
  }

  const labels = domain.split('.');
  if (labels.length < 2) {
    return { valid: false, reason: 'Missing top-level domain (e.g. .com, .org, or .local)' };
  }

  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (label.length === 0) {
      return { valid: false, reason: 'Consecutive or trailing dots are not allowed' };
    }
    if (label.length > 63) {
      return { valid: false, reason: `Label "${label}" exceeds 63 characters` };
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(label)) {
      return { valid: false, reason: `Label "${label}" contains illegal characters (only a-z, 0-9, and hyphens permitted)` };
    }
    if (label.startsWith('-') || label.endsWith('-')) {
      return { valid: false, reason: `Hostname label "${label}" cannot begin or end with a hyphen` };
    }
  }

  const tld = labels[labels.length - 1];
  if (/^\d+$/.test(tld)) {
    return { valid: false, reason: `Top-level domain "${tld}" cannot be purely numeric` };
  }

  return { valid: true };
}

/**
 * Converts dotted decimal netmask to prefix integer (e.g. 255.255.255.0 -> 24)
 */
function parseMaskToPrefix(mask: string): number | null {
  const parts = mask.split('.');
  if (parts.length !== 4) return null;

  let binaryStr = '';
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = parseInt(part, 10);
    if (n < 0 || n > 255) return null;
    binaryStr += n.toString(2).padStart(8, '0');
  }

  // Mask must be contiguous 1s followed by contiguous 0s
  const match = binaryStr.match(/^1*0*$/);
  if (!match) return null;

  const prefix = binaryStr.indexOf('0');
  return prefix === -1 ? 32 : prefix;
}
