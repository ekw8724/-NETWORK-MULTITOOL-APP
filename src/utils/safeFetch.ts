/**
 * Safe fetch wrapper to prevent "unexpected token '<' (<!doctype... is not valid JSON)" errors.
 * Inspects response headers and content before JSON parsing, safely falls back when HTML is received.
 */

export interface SafeFetchResponse<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
  isHtml?: boolean;
}

export async function safeFetchJson<T = any>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeFetchResponse<T>> {
  try {
    const res = await fetch(input, init);
    const contentType = res.headers.get('content-type') || '';
    const rawText = await res.text();

    // Check if the payload is actually HTML (starts with <!DOCTYPE or <html)
    const trimmed = rawText.trim();
    if (trimmed.startsWith('<') || contentType.includes('text/html')) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: 'Received HTML document instead of JSON data',
        isHtml: true,
      };
    }

    if (!trimmed) {
      return {
        ok: res.ok,
        status: res.status,
        data: null,
        error: !res.ok ? `HTTP ${res.status} ${res.statusText}` : undefined,
      };
    }

    try {
      const parsedData = JSON.parse(trimmed) as T;
      return {
        ok: res.ok,
        status: res.status,
        data: parsedData,
        error: !res.ok ? ((parsedData as any)?.error || `HTTP ${res.status}`) : undefined,
      };
    } catch {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: 'Malformed JSON payload received from server',
      };
    }
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.message || 'Network request failed',
    };
  }
}
