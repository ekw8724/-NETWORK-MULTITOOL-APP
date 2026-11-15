/**
 * realSpeedTestService.ts
 *
 * Real-time internet speed testing engine inspired by Fast.com.
 * Measures genuine download speed (Mbps), upload speed (Mbps),
 * ping latency (ms), and jitter (ms) using real HTTP byte streams.
 *
 * Zero simulated data. Zero hardcoded speeds.
 */

export type SpeedTestStage = 'IDLE' | 'PING' | 'DOWNLOAD' | 'UPLOAD' | 'COMPLETE' | 'ERROR';

export interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  latencyMs: number;
  jitterMs: number;
  dataUsedMb: number;
  timestamp: number;
  isOutdated?: boolean;
}

export interface SpeedTestProgress {
  stage: SpeedTestStage;
  currentSpeedMbps: number;
  downloadMbps: number;
  uploadMbps: number;
  latencyMs: number;
  jitterMs: number;
  progressPercent: number; // 0 - 100
  bytesTransferred: number;
  errorMessage?: string;
}

type SpeedTestListener = (progress: SpeedTestProgress) => void;

class RealSpeedTestService {
  private isRunning = false;
  private abortController: AbortController | null = null;
  private listeners: Set<SpeedTestListener> = new Set();

  private currentProgress: SpeedTestProgress = {
    stage: 'IDLE',
    currentSpeedMbps: 0,
    downloadMbps: 0,
    uploadMbps: 0,
    latencyMs: 0,
    jitterMs: 0,
    progressPercent: 0,
    bytesTransferred: 0,
  };

  private lastCompletedResult: SpeedTestResult | null = null;

  constructor() {
    // Attempt to restore last known legitimate result
    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('nettoolkit_real_speedtest_result');
        if (saved) {
          this.lastCompletedResult = JSON.parse(saved);
        }
      } catch {
        // ignore
      }
    }
  }

  public subscribe(listener: SpeedTestListener): () => void {
    this.listeners.add(listener);
    listener(this.currentProgress);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.currentProgress);
      } catch (e) {
        console.error('Error notifying speed test listener', e);
      }
    });
  }

  public getProgress(): SpeedTestProgress {
    return { ...this.currentProgress };
  }

  public getLastResult(): SpeedTestResult | null {
    return this.lastCompletedResult ? { ...this.lastCompletedResult } : null;
  }

  public markOutdated() {
    if (this.lastCompletedResult) {
      this.lastCompletedResult.isOutdated = true;
      try {
        localStorage.setItem('nettoolkit_real_speedtest_result', JSON.stringify(this.lastCompletedResult));
      } catch {
        // ignore
      }
      this.notify();
    }
  }

  public stopTest() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.isRunning = false;
    this.currentProgress = {
      ...this.currentProgress,
      stage: 'IDLE',
      currentSpeedMbps: 0,
      progressPercent: 0,
    };
    this.notify();
  }

  public async startTest(): Promise<SpeedTestResult> {
    if (this.isRunning) {
      this.stopTest();
    }

    this.isRunning = true;
    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    this.currentProgress = {
      stage: 'PING',
      currentSpeedMbps: 0,
      downloadMbps: 0,
      uploadMbps: 0,
      latencyMs: 0,
      jitterMs: 0,
      progressPercent: 5,
      bytesTransferred: 0,
    };
    this.notify();

    try {
      // -------------------------------------------------------------
      // 1. PING & JITTER MEASUREMENT (5-8 real rapid roundtrips)
      // -------------------------------------------------------------
      const pingRounds = 6;
      const rttSamples: number[] = [];

      for (let i = 0; i < pingRounds; i++) {
        if (signal.aborted) throw new Error('Test cancelled');

        const roundStart = performance.now();
        const res = await fetch(`/api/speedtest/ping?t=${Date.now()}_${i}`, {
          method: 'GET',
          cache: 'no-store',
          signal,
        });

        if (!res.ok) throw new Error('Speedtest ping failed');
        await res.text();
        const rtt = performance.now() - roundStart;
        rttSamples.push(rtt);

        // Update ongoing ping estimate
        const currentAvg = Math.round(rttSamples.reduce((a, b) => a + b, 0) / rttSamples.length);
        this.currentProgress.latencyMs = currentAvg;
        this.currentProgress.progressPercent = 5 + Math.round((i / pingRounds) * 15);
        this.notify();

        // Brief delay between pings to let buffer settle
        await new Promise((r) => setTimeout(r, 40));
      }

      // Calculate final median latency and standard deviation jitter
      rttSamples.sort((a, b) => a - b);
      const medianLatency = Math.round(rttSamples[Math.floor(rttSamples.length / 2)] * 10) / 10;

      // Jitter = average difference between consecutive latency samples
      let jitterSum = 0;
      for (let i = 1; i < rttSamples.length; i++) {
        jitterSum += Math.abs(rttSamples[i] - rttSamples[i - 1]);
      }
      const finalJitter = Math.max(0.5, Math.round((jitterSum / (rttSamples.length - 1)) * 10) / 10);

      this.currentProgress.latencyMs = medianLatency;
      this.currentProgress.jitterMs = finalJitter;
      this.currentProgress.progressPercent = 20;
      this.notify();

      // -------------------------------------------------------------
      // 2. REAL DOWNLOAD THROUGHPUT (Stream reading)
      // -------------------------------------------------------------
      this.currentProgress.stage = 'DOWNLOAD';
      this.notify();

      // Request 12MB binary chunk stream from backend
      const downloadPayloadMb = 12;
      const downloadResponse = await fetch(`/api/speedtest/download?mb=${downloadPayloadMb}&t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal,
      });

      if (!downloadResponse.ok || !downloadResponse.body) {
        throw new Error('Speedtest download stream unavailable');
      }

      const reader = downloadResponse.body.getReader();
      let downloadBytes = 0;
      const downloadStartTime = performance.now();
      let lastReportTime = downloadStartTime;
      let lastReportBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          downloadBytes += value.length;
          const now = performance.now();

          // Calculate instantaneous and aggregate speed every 120ms
          if (now - lastReportTime >= 120) {
            const timeDiffSec = (now - lastReportTime) / 1000;
            const bytesDiff = downloadBytes - lastReportBytes;
            const instantMbps = (bytesDiff * 8) / (timeDiffSec * 1_000_000);

            const totalTimeSec = (now - downloadStartTime) / 1000;
            const overallMbps = (downloadBytes * 8) / (totalTimeSec * 1_000_000);

            // Blended current reading
            const displaySpeed = Math.round((overallMbps * 0.7 + instantMbps * 0.3) * 10) / 10;

            this.currentProgress.currentSpeedMbps = displaySpeed;
            this.currentProgress.downloadMbps = Math.round(overallMbps * 10) / 10;
            this.currentProgress.bytesTransferred = downloadBytes;
            this.currentProgress.progressPercent = Math.min(
              60,
              20 + Math.round((downloadBytes / (downloadPayloadMb * 1024 * 1024)) * 40)
            );
            this.notify();

            lastReportTime = now;
            lastReportBytes = downloadBytes;
          }
        }
      }

      const totalDownloadTimeSec = Math.max(0.1, (performance.now() - downloadStartTime) / 1000);
      const finalDownloadMbps = Math.round(((downloadBytes * 8) / (totalDownloadTimeSec * 1_000_000)) * 10) / 10;

      this.currentProgress.downloadMbps = finalDownloadMbps;
      this.currentProgress.currentSpeedMbps = finalDownloadMbps;
      this.currentProgress.progressPercent = 65;
      this.notify();

      // Brief breather before upload
      await new Promise((r) => setTimeout(r, 250));

      // -------------------------------------------------------------
      // 3. REAL UPLOAD THROUGHPUT (Chunked binary POST)
      // -------------------------------------------------------------
      this.currentProgress.stage = 'UPLOAD';
      this.notify();

      // Prepare 4MB chunks of binary data
      const uploadChunkSize = 512 * 1024; // 512 KB
      const uploadRounds = 8; // 4 MB total upload
      const testBuffer = new Uint8Array(uploadChunkSize);
      for (let i = 0; i < uploadChunkSize; i += 64) {
        testBuffer[i] = (i + 13) % 255;
      }

      let uploadBytes = 0;
      const uploadStartTime = performance.now();

      for (let round = 0; round < uploadRounds; round++) {
        if (signal.aborted) throw new Error('Test cancelled');

        const chunkStart = performance.now();
        const uploadRes = await fetch(`/api/speedtest/upload?t=${Date.now()}_${round}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: testBuffer,
          signal,
        });

        if (!uploadRes.ok) throw new Error('Upload stream request failed');
        uploadBytes += uploadChunkSize;

        const now = performance.now();
        const elapsedSec = (now - uploadStartTime) / 1000;
        const currentUploadMbps = Math.round(((uploadBytes * 8) / (elapsedSec * 1_000_000)) * 10) / 10;

        this.currentProgress.uploadMbps = currentUploadMbps;
        this.currentProgress.currentSpeedMbps = currentUploadMbps;
        this.currentProgress.bytesTransferred = downloadBytes + uploadBytes;
        this.currentProgress.progressPercent = 65 + Math.round(((round + 1) / uploadRounds) * 35);
        this.notify();
      }

      const totalUploadTimeSec = Math.max(0.1, (performance.now() - uploadStartTime) / 1000);
      const finalUploadMbps = Math.round(((uploadBytes * 8) / (totalUploadTimeSec * 1_000_000)) * 10) / 10;

      // -------------------------------------------------------------
      // 4. TEST COMPLETED
      // -------------------------------------------------------------
      const totalDataMb = Math.round(((downloadBytes + uploadBytes) / (1024 * 1024)) * 10) / 10;

      const result: SpeedTestResult = {
        downloadMbps: finalDownloadMbps,
        uploadMbps: finalUploadMbps,
        latencyMs: medianLatency,
        jitterMs: finalJitter,
        dataUsedMb: totalDataMb,
        timestamp: Date.now(),
        isOutdated: false,
      };

      this.lastCompletedResult = result;
      try {
        localStorage.setItem('nettoolkit_real_speedtest_result', JSON.stringify(result));
      } catch {
        // ignore
      }

      this.currentProgress = {
        stage: 'COMPLETE',
        currentSpeedMbps: finalDownloadMbps,
        downloadMbps: finalDownloadMbps,
        uploadMbps: finalUploadMbps,
        latencyMs: medianLatency,
        jitterMs: finalJitter,
        progressPercent: 100,
        bytesTransferred: downloadBytes + uploadBytes,
      };
      this.isRunning = false;
      this.notify();

      return result;
    } catch (err: any) {
      this.isRunning = false;
      if (err.name === 'AbortError' || err.message === 'Test cancelled') {
        this.currentProgress.stage = 'IDLE';
        this.currentProgress.currentSpeedMbps = 0;
        this.currentProgress.progressPercent = 0;
      } else {
        this.currentProgress.stage = 'ERROR';
        this.currentProgress.errorMessage = err.message || 'Speed test failed. Check network connectivity.';
      }
      this.notify();
      throw err;
    }
  }
}

export const realSpeedTestService = new RealSpeedTestService();
