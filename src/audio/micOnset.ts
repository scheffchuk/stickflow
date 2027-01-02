import {
  analyzeAudioBlock,
  analyzePeakForOnset,
  createOnsetDetectorState,
  DEFAULT_MIC_REFRACTORY_MS,
  DEFAULT_MIC_THRESHOLD,
  type OnsetDetectorConfig,
  type OnsetDetectorState,
} from "@/domain/onsetDetection";

export type MicOnsetConfig = OnsetDetectorConfig;

const WORKLET_PROCESSOR_NAME = "stickflow-onset-meter";

const WORKLET_SOURCE = `
class StickFlowOnsetMeter extends AudioWorkletProcessor {
  constructor() {
    super();
    this._accPeak = 0;
    this._frames = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;
    let peak = 0;
    for (let i = 0; i < channel.length; i++) {
      const a = Math.abs(channel[i]);
      if (a > peak) peak = a;
    }
    if (peak > this._accPeak) this._accPeak = peak;
    this._frames += 1;
    if (peak >= 0.015 || this._frames >= 4) {
      this.port.postMessage({ peak: this._accPeak, time: currentTime });
      this._accPeak = 0;
      this._frames = 0;
    }
    return true;
  }
}
registerProcessor("${WORKLET_PROCESSOR_NAME}", StickFlowOnsetMeter);
`;

async function requestMicStream(): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported in this browser.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
      throw err;
    }
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

export class MicOnsetDetector {
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;
  private workletUrl: string | null = null;
  private pollTimerId: number | null = null;
  private active = false;
  private state: OnsetDetectorState = createOnsetDetectorState();
  private config: MicOnsetConfig = {
    threshold: DEFAULT_MIC_THRESHOLD,
    refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
  };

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

    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }

    const stream = await requestMicStream();

    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }

    this.stream = stream;
    this.state = createOnsetDetectorState();
    this.active = true;

    const source = ctx.createMediaStreamSource(stream);
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 180;
    highpass.Q.value = 0.7;

    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    silentSink.connect(ctx.destination);

    source.connect(highpass);
    this.source = source;
    this.highpass = highpass;
    this.silentSink = silentSink;

    const workletAttached = await this.tryAttachWorklet(ctx, highpass, silentSink, callbacks);
    if (!workletAttached) {
      this.attachAnalyserFallback(ctx, highpass, silentSink, callbacks);
    }
  }

  private async tryAttachWorklet(
    ctx: AudioContext,
    inputNode: AudioNode,
    silentSink: GainNode,
    callbacks: {
      onOnset: (audioTimeSec: number, amplitude: number) => void;
      onLevel?: (level: number) => void;
    },
  ): Promise<boolean> {
    if (typeof AudioWorkletNode === "undefined" || !ctx.audioWorklet) {
      return false;
    }
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      this.workletUrl = url;
      await ctx.audioWorklet.addModule(url);
      if (!this.active) return true;

      const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME);
      let lastLevelPostMs = 0;
      node.port.onmessage = (event: MessageEvent<{ peak: number; time: number }>) => {
        if (!this.active) return;
        const { peak, time } = event.data;
        const nowMs = time * 1000;
        const result = analyzePeakForOnset(peak, nowMs, this.state, this.config);
        this.state = result.nextState;

        const wallMs = performance.now();
        if (result.triggered || wallMs - lastLevelPostMs >= 32) {
          lastLevelPostMs = wallMs;
          callbacks.onLevel?.(result.level);
        }
        if (result.triggered) {
          callbacks.onOnset(time, result.amplitude);
        }
      };

      inputNode.connect(node);
      node.connect(silentSink);
      this.workletNode = node;
      return true;
    } catch {
      if (this.workletUrl) {
        URL.revokeObjectURL(this.workletUrl);
        this.workletUrl = null;
      }
      return false;
    }
  }

  private attachAnalyserFallback(
    ctx: AudioContext,
    inputNode: AudioNode,
    silentSink: GainNode,
    callbacks: {
      onOnset: (audioTimeSec: number, amplitude: number) => void;
      onLevel?: (level: number) => void;
    },
  ): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    inputNode.connect(analyser);
    analyser.connect(silentSink);
    this.analyser = analyser;

    const fullBuffer = new Float32Array(analyser.fftSize);
    const windowSize = 512;
    let lastLevelPostMs = 0;

    this.pollTimerId = window.setInterval(() => {
      if (!this.active || !this.analyser) return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
        return;
      }
      this.analyser.getFloatTimeDomainData(fullBuffer);
      const recent = fullBuffer.subarray(fullBuffer.length - windowSize);
      const nowMs = ctx.currentTime * 1000;
      const result = analyzeAudioBlock(recent, nowMs, this.state, this.config);
      this.state = result.nextState;
      const wallMs = performance.now();
      if (result.triggered || wallMs - lastLevelPostMs >= 32) {
        lastLevelPostMs = wallMs;
        callbacks.onLevel?.(result.level);
      }
      if (result.triggered) {
        callbacks.onOnset(ctx.currentTime, result.amplitude);
      }
    }, 10);
  }

  stop(): void {
    this.active = false;
    if (this.pollTimerId !== null) {
      window.clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    this.source?.disconnect();
    this.highpass?.disconnect();
    this.analyser?.disconnect();
    this.silentSink?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source = null;
    this.highpass = null;
    this.analyser = null;
    this.silentSink = null;
    this.stream = null;
  }
}
