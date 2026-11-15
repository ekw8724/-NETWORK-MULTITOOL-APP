/**
 * connectivityService.ts
 *
 * Real-time network and internet reachability monitoring engine.
 * Automatically distinguishes between:
 *  - 'ONLINE': Internet is genuinely reachable (verified via live network roundtrip)
 *  - 'CONNECTED_NO_INTERNET': Connected to local network / Wi-Fi, but internet cannot be reached (e.g. captive portal, DNS outage, WAN failure)
 *  - 'OFFLINE': Network interface is completely down (navigator.onLine is false)
 *  - 'CHECKING': In the process of verifying reachability
 */

export type ConnectivityStatus = 'ONLINE' | 'CONNECTED_NO_INTERNET' | 'OFFLINE' | 'CHECKING';

export interface ConnectivityDetails {
  status: ConnectivityStatus;
  isOnline: boolean;
  hasInternet: boolean;
  latencyMs: number | null;
  lastChecked: number;
  effectiveType?: string; // '4g', '3g', 'wifi', etc.
  downlinkMbps?: number;
  rttMs?: number;
  saveData?: boolean;
}

type ConnectivityListener = (details: ConnectivityDetails) => void;

class ConnectivityService {
  private currentDetails: ConnectivityDetails = {
    status: typeof navigator !== 'undefined' && navigator.onLine ? 'CHECKING' : 'OFFLINE',
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
    hasInternet: false,
    latencyMs: null,
    lastChecked: Date.now(),
  };

  private listeners: Set<ConnectivityListener> = new Set();
  private checkIntervalTimer: any = null;
  private isChecking = false;
  private abortController: AbortController | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.init();
    }
  }

  private init() {
    // 1. Listen for browser OS-level link events
    window.addEventListener('online', this.handleOnlineEvent);
    window.addEventListener('offline', this.handleOfflineEvent);

    // 2. Listen for Network Information API change events (if supported by browser/Android)
    const nav = navigator as any;
    if (nav.connection) {
      nav.connection.addEventListener('change', this.handleConnectionChange);
      this.readConnectionApi();
    }

    // 3. Listen for window focus to immediately re-verify connectivity after sleep/wake
    window.addEventListener('focus', () => {
      this.verifyInternetAccess();
    });

    // 4. Initial check
    this.verifyInternetAccess();

    // 5. Periodic background heartbeat check every 15 seconds
    this.checkIntervalTimer = setInterval(() => {
      this.verifyInternetAccess();
    }, 15000);
  }

  private handleOnlineEvent = () => {
    this.updateStatus('CHECKING', true, this.currentDetails.hasInternet);
    this.verifyInternetAccess();
  };

  private handleOfflineEvent = () => {
    if (this.abortController) {
      this.abortController.abort();
    }
    this.updateStatus('OFFLINE', false, false, null);
  };

  private handleConnectionChange = () => {
    this.readConnectionApi();
    this.verifyInternetAccess();
  };

  private readConnectionApi() {
    const nav = navigator as any;
    if (nav.connection) {
      this.currentDetails.effectiveType = nav.connection.effectiveType;
      this.currentDetails.downlinkMbps = nav.connection.downlink;
      this.currentDetails.rttMs = nav.connection.rtt;
      this.currentDetails.saveData = nav.connection.saveData;
    }
  }

  /**
   * Performs an actual network verification request to determine true internet access.
   * Does NOT rely solely on navigator.onLine.
   */
  public async verifyInternetAccess(): Promise<ConnectivityDetails> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.updateStatus('OFFLINE', false, false, null);
      return this.currentDetails;
    }

    if (this.isChecking) {
      return this.currentDetails;
    }

    this.isChecking = true;
    if (this.abortController) {
      this.abortController.abort();
    }
    this.abortController = new AbortController();

    const startTime = performance.now();

    try {
      // Primary check: Cloud Run backend /api/connectivity endpoint
      const response = await fetch(`/api/connectivity?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        },
        signal: this.abortController.signal,
      });

      const roundTripMs = Math.round(performance.now() - startTime);

      if (response.ok) {
        this.readConnectionApi();
        this.updateStatus('ONLINE', true, true, roundTripMs);
      } else {
        // Connected to host server or local captive portal, but non-200 status
        this.updateStatus('CONNECTED_NO_INTERNET', true, false, roundTripMs);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        this.isChecking = false;
        return this.currentDetails;
      }

      // If local request failed, attempt a fast secondary probe (e.g. standard CDN favicon/ping)
      try {
        const fallbackStart = performance.now();
        const fallback = await fetch(`https://dns.google/resolve?name=example.com&type=A&t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: AbortSignal.timeout(2500),
        });
        const fallbackMs = Math.round(performance.now() - fallbackStart);

        if (fallback.ok) {
          this.readConnectionApi();
          this.updateStatus('ONLINE', true, true, fallbackMs);
        } else {
          this.updateStatus('CONNECTED_NO_INTERNET', true, false, null);
        }
      } catch {
        // Device is connected locally or has broken gateway
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          this.updateStatus('CONNECTED_NO_INTERNET', true, false, null);
        } else {
          this.updateStatus('OFFLINE', false, false, null);
        }
      }
    } finally {
      this.isChecking = false;
    }

    return this.currentDetails;
  }

  private updateStatus(
    status: ConnectivityStatus,
    isOnline: boolean,
    hasInternet: boolean,
    latencyMs: number | null = this.currentDetails.latencyMs
  ) {
    this.currentDetails = {
      ...this.currentDetails,
      status,
      isOnline,
      hasInternet,
      latencyMs: latencyMs !== undefined ? latencyMs : this.currentDetails.latencyMs,
      lastChecked: Date.now(),
    };
    this.notify();
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.currentDetails);
      } catch (e) {
        console.error('Error in connectivity listener', e);
      }
    });
  }

  public getDetails(): ConnectivityDetails {
    return { ...this.currentDetails };
  }

  public subscribe(listener: ConnectivityListener): () => void {
    this.listeners.add(listener);
    // Immediately emit current state
    listener(this.currentDetails);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public destroy() {
    if (this.checkIntervalTimer) {
      clearInterval(this.checkIntervalTimer);
      this.checkIntervalTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnlineEvent);
      window.removeEventListener('offline', this.handleOfflineEvent);
      const nav = navigator as any;
      if (nav.connection) {
        nav.connection.removeEventListener('change', this.handleConnectionChange);
      }
    }
    this.listeners.clear();
  }
}

export const connectivityService = new ConnectivityService();
