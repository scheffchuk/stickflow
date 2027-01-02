import {
  analyzeAudioBlock,
  analyzePeakForOnset,
  createOnsetDetectorState,
  DEFAULT_MIC_REFRACTORY_MS,
  DEFAULT_MIC_THRESHOLD,
  resolveOnsetAudioTime,
  type OnsetDetectorConfig,
  type OnsetDetectorState,
} from "@/domain/onsetDetection";

export type MicOnsetConfig = OnsetDetectorConfig;

const WORKLET_PROCESSOR_NAME = "stickflow-onset-meter";
const WORKLET_STALL_TIMEOUT_MS = 700;

const registeredWorkletContexts = new WeakSet<AudioContext>();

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
    let peak = 0;
    for (let ch = 0; ch < input.length; ch++) {
      const channel = input[ch];
      if (!channel) continue;
      for (let i = 0; i < channel.length; i++) {
        const a = Math.abs(channel[i]);
        if (a > peak) peak = a;
      }
    }
    if (peak > this._accPeak) this._accPeak = peak;
    this._frames += 1;
    if (peak >= 0.003 || this._frames >= 2) {
      this.port.postMessage({ peak: this._accPeak, time: currentTime });
      this._accPeak = 0;
      this._frames = 0;
    }
    return true;
  }
}
registerProcessor("${WORKLET_PROCESSOR_NAME}", StickFlowOnsetMeter);
`;

function setBrowserAudioSession(type: "play-and-record" | "auto"): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (!nav.audioSession) return;
  try {
    nav.audioSession.type = type;
  } catch {
    // Ignore unsupported audioSession.type values
  }
}

async function ensureContextRunning(ctx: AudioContext): Promise<void> {
  if (ctx.state !== "running") {
    await ctx.resume().catch(() => undefined);
  }
}

async function requestMicStream(): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported in this browser.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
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
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;
  private pollTimerId: number | null = null;
  private workletWatchdogId: number | null = null;
  private stateChangeHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private trackEndedCleanups: (() => void)[] = [];
  private startGeneration = 0;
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
      onEnded?: () => void;
    },
  ): Promise<void> {
    this.stop();
    const generation = ++this.startGeneration;

    await ensureContextRunning(ctx);
    const stream = await requestMicStream();

    if (generation !== this.startGeneration) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    setBrowserAudioSession("play-and-record");
    await ensureContextRunning(ctx);

    if (generation !== this.startGeneration) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.ctx = ctx;
    this.stream = stream;
    this.state = createOnsetDetectorState();
    this.active = true;

    const handleResume = () => {
      if (this.active && ctx.state !== "running") {
        void ctx.resume().catch(() => undefined);
      }
    };
    this.stateChangeHandler = handleResume;
    ctx.addEventListener("statechange", handleResume);

    if (typeof document !== "undefined") {
      const handleVisibility = () => {
        if (document.visibilityState === "visible") handleResume();
      };
      this.visibilityHandler = handleVisibility;
      document.addEventListener("visibilitychange", handleVisibility);
    }

    for (const track of stream.getAudioTracks()) {
      const handleEnded = () => {
        if (!this.active) return;
        this.stop();
        callbacks.onEnded?.();
      };
      track.addEventListener("ended", handleEnded);
      this.trackEndedCleanups.push(() => track.removeEventListener("ended", handleEnded));
    }

    const source = ctx.createMediaStreamSource(stream);
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 80;
    highpass.Q.value = 0.7;

    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    silentSink.connect(ctx.destination);

    source.connect(highpass);
    this.source = source;
    this.highpass = highpass;
    this.silentSink = silentSink;

    const workletAttached = await this.tryAttachWorklet(
      ctx,
      highpass,
      silentSink,
      generation,
      callbacks,
    );
    if (!workletAttached && this.active && generation === this.startGeneration) {
      this.attachAnalyserFallback(ctx, highpass, silentSink, callbacks);
    }
  }

  private async ensureWorkletModuleLoaded(ctx: AudioContext): Promise<void> {
    if (registeredWorkletContexts.has(ctx)) return;
    const blob = new Blob([WORKLET_SOURCE], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    try {
      await ctx.audioWorklet.addModule(url);
      registeredWorkletContexts.add(ctx);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private async tryAttachWorklet(
    ctx: AudioContext,
    inputNode: AudioNode,
    silentSink: GainNode,
    generation: number,
    callbacks: {
      onOnset: (audioTimeSec: number, amplitude: number) => void;
      onLevel?: (level: number) => void;
    },
  ): Promise<boolean> {
    if (typeof AudioWorkletNode === "undefined" || !ctx.audioWorklet) {
      return false;
    }
    try {
      await this.ensureWorkletModuleLoaded(ctx);
      if (!this.active || generation !== this.startGeneration) return true;

      const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME);
      let lastLevelPostMs = 0;
      let receivedLiveAudio = false;

      node.port.onmessage = (event: MessageEvent<{ peak: number; time: number }>) => {
        if (!this.active) return;
        const { peak, time } = event.data;
        if (peak > 0) {
          receivedLiveAudio = true;
          if (this.workletWatchdogId !== null) {
            window.clearTimeout(this.workletWatchdogId);
            this.workletWatchdogId = null;
          }
        }
        const audioTimeSec = resolveOnsetAudioTime(time, ctx.currentTime);
        const nowMs = audioTimeSec * 1000;
        const result = analyzePeakForOnset(peak, nowMs, this.state, this.config);
        this.state = result.nextState;

        const wallMs = performance.now();
        if (result.triggered || wallMs - lastLevelPostMs >= 32) {
          lastLevelPostMs = wallMs;
          callbacks.onLevel?.(result.level);
        }
        if (result.triggered) {
          callbacks.onOnset(audioTimeSec, result.amplitude);
        }
      };

      inputNode.connect(node);
      node.connect(silentSink);
      this.workletNode = node;

      this.workletWatchdogId = window.setTimeout(() => {
        this.workletWatchdogId = null;
        if (!this.active || receivedLiveAudio || this.analyser) return;
        if (this.workletNode) {
          this.workletNode.port.onmessage = null;
          this.workletNode.disconnect();
          this.workletNode = null;
        }
        this.attachAnalyserFallback(ctx, inputNode, silentSink, callbacks);
      }, WORKLET_STALL_TIMEOUT_MS);

      return true;
    } catch {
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
    const windowSize = 1024;
    let lastLevelPostMs = 0;

    this.pollTimerId = window.setInterval(() => {
      if (!this.active || !this.analyser) return;
      if (ctx.state !== "running") {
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
    this.startGeneration += 1;
    const wasActive = this.active || this.stream !== null;
    this.active = false;
    if (this.workletWatchdogId !== null) {
      window.clearTimeout(this.workletWatchdogId);
      this.workletWatchdogId = null;
    }
    if (this.pollTimerId !== null) {
      window.clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    if (this.ctx && this.stateChangeHandler) {
      this.ctx.removeEventListener("statechange", this.stateChangeHandler);
    }
    this.stateChangeHandler = null;
    if (typeof document !== "undefined" && this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
    }
    this.visibilityHandler = null;
    for (const cleanup of this.trackEndedCleanups) cleanup();
    this.trackEndedCleanups = [];
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    this.source?.disconnect();
    this.highpass?.disconnect();
    this.analyser?.disconnect();
    this.silentSink?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx = null;
    this.source = null;
    this.highpass = null;
    this.analyser = null;
    this.silentSink = null;
    this.stream = null;
    if (wasActive) {
      setBrowserAudioSession("auto");
    }
  }
}
