/**
 * networkValidator.ts
 *
 * Production-ready network target validation utility for public cloud-hosted
 * network automation and diagnostic tools (such as Traceroute on Google Cloud Run).
 *
 * Prevents asymmetric routing and logic mapping errors caused by sending probes
 * to RFC 1918, Loopback, Link-Local, or CGNAT private addresses from public servers.
 *
 * Zero external dependencies — uses native bitwise math and split parsing.
 */

export type TracerouteValidationErrorType = 'INVALID_FORMAT' | 'PRIVATE_IP';

export interface TracerouteValidationResult {
  isValid: boolean;
  errorType?: TracerouteValidationErrorType;
  message?: string;
  ipCategory?:
    | 'RFC1918'
    | 'LOOPBACK'
    | 'LINK_LOCAL'
    | 'CGNAT'
    | 'MULTICAST'
    | 'RESERVED'
    | 'THIS_NETWORK'
    | 'PUBLIC';
  subnet?: string;
  normalizedTarget?: string;
}

/**
 * Parses a dotted-decimal IPv4 string into a 32-bit unsigned integer.
 * Enforces strict canonical octet boundaries (0-255) and prohibits
 * leading zeros to prevent unintended octal interpretation.
 *
 * Returns null if format is not a strictly valid IPv4 string.
 */
export function parseIpv4ToInt(ip: string): number | null {
  const trimmed = ip.trim();
  const octets = trimmed.split('.');

  if (octets.length !== 4) {
    return null;
  }

  let ipInt = 0;

  for (let i = 0; i < 4; i++) {
    const raw = octets[i];

    // Must be purely digits and between 1 and 3 characters
    if (!/^\d+$/.test(raw)) {
      return null;
    }

    // Reject leading zeros (e.g. '01', '007') except for a single '0'
    if (raw.length > 1 && raw.startsWith('0')) {
      return null;
    }

    const val = Number(raw);
    if (val < 0 || val > 255) {
      return null;
    }

    // Shift octet into 32-bit integer position
    // Octet 0 shifted 24 bits, Octet 1 shifted 16 bits, Octet 2 shifted 8 bits, Octet 3 at 0
    ipInt = ((ipInt << 8) | val) >>> 0;
  }

  return ipInt >>> 0;
}

/**
 * Validates whether an input string is a structurally canonical IPv4 address.
 */
export function isValidIpv4(ip: string): boolean {
  return parseIpv4ToInt(ip) !== null;
}

/**
 * Validates whether an input string is a structurally valid Fully Qualified Domain Name (FQDN).
 * Conforms to RFC 1035 and RFC 1123 requirements:
 * - Total length <= 253 characters
 * - Labels separated by dots, each 1-63 characters
 * - Labels cannot begin or end with a hyphen
 * - Top-Level Domain (TLD) must have at least 2 characters and cannot be all-numeric
 * - Disallows protocol schemes (http://) and port numbers (:80)
 */
export function isValidDomain(domain: string): boolean {
  const trimmed = domain.trim();

  // Reject URLs with schemes or ports or paths
  if (
    trimmed.includes('://') ||
    trimmed.includes('/') ||
    trimmed.includes(':') ||
    trimmed.includes(' ') ||
    trimmed.includes('?') ||
    trimmed.includes('#')
  ) {
    return false;
  }

  // Max length per RFC 1035/1123
  if (trimmed.length < 1 || trimmed.length > 253) {
    return false;
  }

  // Disallow leading, trailing, or consecutive dots
  if (trimmed.startsWith('.') || trimmed.endsWith('.') || trimmed.includes('..')) {
    return false;
  }

  const labels = trimmed.split('.');

  // Must have at least 2 labels for public internet FQDNs (e.g., 'example.com')
  // We also accept single-label local hostnames if alphanumeric without hyphens at edges
  if (labels.length < 2) {
    return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(labels[0]);
  }

  const labelRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (label.length === 0 || label.length > 63) {
      return false;
    }
    if (!labelRegex.test(label)) {
      return false;
    }
  }

  // TLD check (last label): must be at least 2 characters and cannot be purely numeric
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return false;
  }

  return true;
}

/**
 * Inspects a canonical IPv4 address to determine if it resides in any private,
 * loopback, link-local, carrier-grade NAT, or non-routable address space.
 *
 * Uses native 32-bit unsigned bitwise shift calculations for O(1) performance.
 */
export function isPrivateOrNonRoutableIp(ip: string): {
  isPrivate: boolean;
  category?: TracerouteValidationResult['ipCategory'];
  subnet?: string;
  reason?: string;
} {
  const ipInt = parseIpv4ToInt(ip);
  if (ipInt === null) {
    return { isPrivate: false };
  }

  // -------------------------------------------------------------------------
  // 1. RFC 1918 Private Address Spaces
  // -------------------------------------------------------------------------

  // 10.0.0.0/8 (10.0.0.0 - 10.255.255.255)
  // Shift 24 bits right: extracts top octet. Mask prefix /8 matches decimal 10.
  if ((ipInt >>> 24) === 10) {
    return {
      isPrivate: true,
      category: 'RFC1918',
      subnet: '10.0.0.0/8',
      reason: 'Belongs to RFC 1918 Class A private address space (10.0.0.0/8).',
    };
  }

  // 172.16.0.0/12 (172.16.0.0 - 172.31.255.255)
  // Shift 20 bits right: 32 - 12 = 20 bits.
  // 172.16.0.0 in hex is 0xac100000; 0xac100000 >>> 20 equals 0xac1 (2753).
  if ((ipInt >>> 20) === 0xac1) {
    return {
      isPrivate: true,
      category: 'RFC1918',
      subnet: '172.16.0.0/12',
      reason: 'Belongs to RFC 1918 Class B private address space (172.16.0.0/12).',
    };
  }

  // 192.168.0.0/16 (192.168.0.0 - 192.168.255.255)
  // Shift 16 bits right: 32 - 16 = 16 bits.
  // 192.168.0.0 in hex is 0xc0a80000; 0xc0a80000 >>> 16 equals 0xc0a8 (49320).
  if ((ipInt >>> 16) === 0xc0a8) {
    return {
      isPrivate: true,
      category: 'RFC1918',
      subnet: '192.168.0.0/16',
      reason: 'Belongs to RFC 1918 Class C private address space (192.168.0.0/16).',
    };
  }

  // -------------------------------------------------------------------------
  // 2. Loopback Addresses (RFC 1122)
  // -------------------------------------------------------------------------

  // 127.0.0.0/8 (127.0.0.0 - 127.255.255.255)
  // Shift 24 bits right: matches first octet 127.
  if ((ipInt >>> 24) === 127) {
    return {
      isPrivate: true,
      category: 'LOOPBACK',
      subnet: '127.0.0.0/8',
      reason: 'Belongs to RFC 1122 loopback interface address space (127.0.0.0/8).',
    };
  }

  // -------------------------------------------------------------------------
  // 3. Link-Local / APIPA (RFC 3927)
  // -------------------------------------------------------------------------

  // 169.254.0.0/16 (169.254.0.0 - 169.254.255.255)
  // Shift 16 bits right: 32 - 16 = 16 bits.
  // 169.254.0.0 in hex is 0xa9fe0000; 0xa9fe0000 >>> 16 equals 0xa9fe (43518).
  if ((ipInt >>> 16) === 0xa9fe) {
    return {
      isPrivate: true,
      category: 'LINK_LOCAL',
      subnet: '169.254.0.0/16',
      reason: 'Belongs to RFC 3927 Link-Local / APIPA address space (169.254.0.0/16).',
    };
  }

  // -------------------------------------------------------------------------
  // 4. Carrier-Grade NAT / Shared Address Space (RFC 6598)
  // -------------------------------------------------------------------------

  // 100.64.0.0/10 (100.64.0.0 - 100.127.255.255)
  // Shift 22 bits right: 32 - 10 = 22 bits.
  // 100.64.0.0 in hex is 0x64400000; 0x64400000 >>> 22 equals 0x191 (401).
  if ((ipInt >>> 22) === 0x191) {
    return {
      isPrivate: true,
      category: 'CGNAT',
      subnet: '100.64.0.0/10',
      reason: 'Belongs to RFC 6598 Carrier-Grade NAT (CGNAT) address space (100.64.0.0/10).',
    };
  }

  // -------------------------------------------------------------------------
  // 5. Special Non-Routable Addresses (RFC 1122, RFC 5771, RFC 1112)
  // -------------------------------------------------------------------------

  // 0.0.0.0/8 ("This network")
  if ((ipInt >>> 24) === 0) {
    return {
      isPrivate: true,
      category: 'THIS_NETWORK',
      subnet: '0.0.0.0/8',
      reason: 'Belongs to RFC 1122 non-routable source address space (0.0.0.0/8).',
    };
  }

  // 224.0.0.0/4 (Multicast: 224.0.0.0 - 239.255.255.255)
  // Shift 28 bits right: 32 - 4 = 28 bits. Matches 14 (0xe).
  if ((ipInt >>> 28) === 14) {
    return {
      isPrivate: true,
      category: 'MULTICAST',
      subnet: '224.0.0.0/4',
      reason: 'Belongs to RFC 5771 multicast address space (224.0.0.0/4).',
    };
  }

  // 240.0.0.0/4 (Reserved / Future Use / Broadcast: 240.0.0.0 - 255.255.255.255)
  // Shift 28 bits right: matches 15 (0xf).
  if ((ipInt >>> 28) === 15) {
    return {
      isPrivate: true,
      category: 'RESERVED',
      subnet: '240.0.0.0/4',
      reason: 'Belongs to RFC 1112 reserved experimental / broadcast address space (240.0.0.0/4).',
    };
  }

  return {
    isPrivate: false,
    category: 'PUBLIC',
  };
}

/**
 * PRIMARY REUSABLE VALIDATION FUNCTION
 *
 * Validates traceroute input strings against two critical rules:
 * 1. FORMAT VALIDATION: Must be a canonically valid IPv4 address or FQDN.
 * 2. PRIVATE IP CHECK: IPv4 addresses must not belong to RFC 1918, Loopback,
 *    Link-Local (APIPA), CGNAT, or non-routable spaces.
 *
 * Prevents logic errors and wasted public Cloud Run traceroute execution.
 */
export function validateTracerouteInput(input: string): {
  isValid: boolean;
  errorType?: TracerouteValidationErrorType;
  message?: string;
  ipCategory?: TracerouteValidationResult['ipCategory'];
  subnet?: string;
} {
  const trimmed = (input || '').trim();

  // Empty input check
  if (!trimmed) {
    return {
      isValid: false,
      errorType: 'INVALID_FORMAT',
      message: 'Target host or IP address cannot be empty.',
    };
  }

  // 1. Check if input is an IPv4 candidate (contains dots and first character is digit)
  const isIpv4Format = isValidIpv4(trimmed);

  if (isIpv4Format) {
    const check = isPrivateOrNonRoutableIp(trimmed);

    if (check.isPrivate) {
      return {
        isValid: false,
        errorType: 'PRIVATE_IP',
        message: `Cannot trace non-routable target '${trimmed}'. ${check.reason} Public cloud traceroute requires an internet-routable address.`,
        ipCategory: check.category,
        subnet: check.subnet,
      };
    }

    return {
      isValid: true,
      ipCategory: 'PUBLIC',
    };
  }

  // 2. Check if input is a valid domain name (FQDN)
  const isDomainFormat = isValidDomain(trimmed);

  if (isDomainFormat) {
    // If domain ends with known local/internal TLDs (e.g. .local, .internal, .localhost)
    const lower = trimmed.toLowerCase();
    if (
      lower.endsWith('.local') ||
      lower.endsWith('.internal') ||
      lower.endsWith('.localhost') ||
      lower === 'localhost'
    ) {
      return {
        isValid: false,
        errorType: 'PRIVATE_IP',
        message: `Domain '${trimmed}' is a local non-routable internal hostname. Public traceroute cannot resolve internal LAN domains.`,
        ipCategory: 'LOOPBACK',
      };
    }

    return {
      isValid: true,
      ipCategory: 'PUBLIC',
    };
  }

  // 3. Fallback: Invalid format
  return {
    isValid: false,
    errorType: 'INVALID_FORMAT',
    message: `'${trimmed}' is not a valid IPv4 address (e.g. 1.1.1.1) or fully qualified domain name (e.g. example.com).`,
  };
}
