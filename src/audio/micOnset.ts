export interface MicOnsetConfig {
  threshold: number;
  refractoryMs: number;
}

export class MicOnsetDetector {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private active = false;
  private lastTriggerMs = 0;
  private prevRms = 0;
  private config: MicOnsetConfig = { threshold: 0.12, refractoryMs: 55 };

  setConfig(next: Partial<MicOnsetConfig>): void {
    this.config = { ...this.config, ...next };
  }

  getConfig(): MicOnsetConfig {
    return { ...this.config };
  }

  isActive(): boolean {
    return this.active;
  }

  async start(
    ctx: AudioContext,
    callbacks: {
      onOnset: (audioTimeSec: number, amplitude: number) => void;
      onLevel?: (level: number) => void;
    },
  ): Promise<void> {
    this.stop();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is not supported in this browser.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0;
    this.source.connect(this.analyser);

    const buffer = new Float32Array(this.analyser.fftSize);
    this.active = true;
    this.prevRms = 0;

    const poll = () => {
      if (!this.active || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < buffer.length; i++) {
        const s = buffer[i] ?? 0;
        sumSq += s * s;
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
      }
      const rms = Math.sqrt(sumSq / buffer.length);
      callbacks.onLevel?.(Math.min(1, peak * 1.4));

      const nowMs = performance.now();
      const delta = rms - this.prevRms;
      if (
        peak >= this.config.threshold &&
        delta >= this.config.threshold * 0.35 &&
        nowMs - this.lastTriggerMs >= this.config.refractoryMs
      ) {
        this.lastTriggerMs = nowMs;
        callbacks.onOnset(ctx.currentTime, Math.min(1, peak));
      }
      this.prevRms = rms * 0.65;
      this.rafId = window.requestAnimationFrame(poll);
    };

    this.rafId = window.requestAnimationFrame(poll);
  }

  stop(): void {
    this.active = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source = null;
    this.analyser = null;
    this.stream = null;
  }
}
