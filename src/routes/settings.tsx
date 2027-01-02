import { createFileRoute } from "@tanstack/react-router";
import { Download, Info, Volume2 } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { getDrumAudioEngine, type SampleLoadState } from "@/audio/drumEngine";
import { getMidiInputManager, type MidiDeviceInfo } from "@/audio/midiInput";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import type { SoundKitPreset } from "@/domain/drumAudio";
import { TIMING_WINDOWS_MS, type TimingPreset } from "@/domain/grader";
import type { MidiMonitorEvent } from "@/domain/midiHygiene";
import {
  DRUM_PIECES,
  MIDI_PRESETS,
  type DrumPiece,
  type MidiPresetId,
} from "@/domain/score";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import {
  updateDailyGoal,
  updatePreferences,
  useStickFlowStore,
  type ThemePreference,
  type UserPreferences,
} from "@/storage/progressStore";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

const LEARNABLE_PIECES: readonly DrumPiece[] = [
  "kick",
  "snare",
  "hihat-closed",
  "ride",
  "snare-ghost",
  "snare-rimshot",
  "hihat-open",
  "hihat-pedal",
  "tom-high",
  "tom-mid",
  "tom-floor",
  "crash",
  "ride-bell",
];

const INITIAL_PADS_SHOWN = 4;

const TIMING_OPTIONS: readonly { value: TimingPreset; label: string }[] = [
  { value: "strict", label: "Strict" },
  { value: "normal", label: "Normal" },
  { value: "lenient", label: "Lenient" },
];

const GOAL_OPTIONS = [5, 10, 15, 30] as const;

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const MIDI_PRESET_OPTIONS: readonly { value: MidiPresetId; label: string }[] = [
  { value: "gm", label: "General MIDI" },
  { value: "roland", label: "Roland" },
  { value: "yamaha", label: "Yamaha" },
  { value: "alesis", label: "Alesis" },
];

const SOUND_KIT_OPTIONS: readonly { value: SoundKitPreset; label: string }[] = [
  { value: "acoustic-studio", label: "Acoustic Studio" },
  { value: "tight-studio", label: "Tight Studio" },
  { value: "synth", label: "Synth" },
];

function formatPercent(v: number): string {
  return `${Math.round(v)}%`;
}

function SoundMixerSection({ prefs }: { prefs: UserPreferences }) {
  const shape = useShape();
  const [sampleState, setSampleState] = useState<SampleLoadState>(() =>
    getDrumAudioEngine().getSampleLoadState(),
  );

  useEffect(() => getDrumAudioEngine().onSampleLoadStateChange(setSampleState), []);

  const previewKit = () => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    void engine.playKitPreview();
  };

  const sampleBadge =
    prefs.soundKit === "synth"
      ? { label: "Synthesized", color: "gray" as const }
      : sampleState === "ready"
        ? { label: "Multi-velocity samples", color: "emerald" as const }
        : sampleState === "loading"
          ? { label: "Loading samples...", color: "amber" as const }
          : sampleState === "fallback"
            ? { label: "Synth fallback", color: "amber" as const }
            : { label: "DRSKit studio samples", color: "gray" as const };

  return (
    <section className="flex flex-col gap-5 border-t border-border/60 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Sound & mixer
          </h2>
          <Badge color={sampleBadge.color} variant="ghost" size="compact">
            {sampleBadge.label}
          </Badge>
        </div>
        <Button variant="secondary" leadingIcon={Volume2} onClick={previewKit}>
          Test kit
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <span className={cn(typeClass("caption"), "text-muted-foreground")}>Drum kit</span>
        <Tabs
          selectedIndex={Math.max(
            0,
            SOUND_KIT_OPTIONS.findIndex((k) => k.value === prefs.soundKit),
          )}
          onSelect={(idx) => {
            const nextKit = SOUND_KIT_OPTIONS[idx]?.value ?? "acoustic-studio";
            updatePreferences({ soundKit: nextKit });
            getDrumAudioEngine().ensureContext();
          }}
          aria-label="Drum kit sound"
        >
          {SOUND_KIT_OPTIONS.map((opt, idx) => (
            <TabsItem key={opt.value} index={idx} label={opt.label} />
          ))}
        </Tabs>
      </div>

      <div className={cn("grid grid-cols-1 gap-4 bg-hover p-4 md:grid-cols-2", shape.container)}>
        <Slider
          label="Your hits"
          value={Math.round(prefs.userHitsVolume * 100)}
          min={0}
          max={100}
          step={5}
          formatValue={formatPercent}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ userHitsVolume: next / 100 });
          }}
        />
        <Slider
          label="Guide track"
          value={Math.round(prefs.guideVolume * 100)}
          min={0}
          max={100}
          step={5}
          formatValue={formatPercent}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ guideVolume: next / 100 });
          }}
        />
        <Slider
          label="Metronome"
          value={Math.round(prefs.metronomeVolume * 100)}
          min={0}
          max={100}
          step={5}
          formatValue={formatPercent}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ metronomeVolume: next / 100 });
          }}
        />
        <Slider
          label="Room ambience"
          value={Math.round(prefs.roomAmbience * 100)}
          min={0}
          max={100}
          step={5}
          formatValue={formatPercent}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ roomAmbience: next / 100 });
          }}
        />
      </div>
    </section>
  );
}

function formatLatency(ms: number): string {
  return `${ms >= 0 ? "+" : ""}${ms} ms`;
}

function LatencyCalibrationSection({ latencyOffsetMs }: { latencyOffsetMs: number }) {
  const shape = useShape();
  const [calibrating, setCalibrating] = useState(false);
  const [calibDeltas, setCalibDeltas] = useState<number[]>([]);
  const calibBeatsRef = useRef<number[]>([]);
  const calibTimerRef = useRef<number | null>(null);

  const calibSuggestedMs =
    calibDeltas.length > 0
      ? ([...calibDeltas].sort((a, b) => a - b)[Math.floor(calibDeltas.length / 2)] ?? 0)
      : null;

  const stopCalibration = useCallback(() => {
    getDrumAudioEngine().stop();
    if (calibTimerRef.current !== null) {
      window.clearTimeout(calibTimerRef.current);
      calibTimerRef.current = null;
    }
    setCalibrating(false);
  }, []);

  useEffect(() => () => stopCalibration(), [stopCalibration]);

  const startCalibration = () => {
    stopCalibration();
    const engine = getDrumAudioEngine();
    const ctx = engine.ensureContext();
    const startSec = ctx.currentTime + 0.15;
    const interval = 0.6;
    const beatTimes = Array.from({ length: 8 }, (_, i) => startSec + i * interval);
    calibBeatsRef.current = beatTimes;
    setCalibDeltas([]);
    setCalibrating(true);
    beatTimes.forEach((t, i) => engine.triggerClick(i % 4 === 0, t));
    calibTimerRef.current = window.setTimeout(() => {
      setCalibrating(false);
    }, 8 * interval * 1000 + 350);
  };

  const registerCalibrationTap = () => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    engine.triggerPiece("snare", { velocity: 88 });
    if (!calibrating) return;
    const now = engine.nowSec();
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const bt of calibBeatsRef.current) {
      const d = (now - bt) * 1000;
      if (Math.abs(d) < Math.abs(bestDelta)) bestDelta = d;
    }
    if (Math.abs(bestDelta) <= 350) {
      setCalibDeltas((prev) => [...prev, Math.round(bestDelta)]);
    }
  };

  const handleCalibrationKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat) return;
    if (e.code === "Space" || e.code === "KeyF" || e.code === "KeyJ") {
      e.preventDefault();
      registerCalibrationTap();
    }
  });

  useEffect(() => {
    if (!calibrating) return;
    const onKey = (e: KeyboardEvent) => handleCalibrationKey(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calibrating]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Audio latency
          </h2>
          <Tooltip
            content="Bluetooth headphones add 100 to 250 ms of delay. Tap along with 8 clicks to measure your exact offset."
            side="top"
          >
            <Button variant="ghost" size="icon-compact" aria-label="About audio latency">
              <Info />
            </Button>
          </Tooltip>
        </div>
        <Button variant="primary" onClick={calibrating ? stopCalibration : startCalibration}>
          {calibrating ? "Stop calibration" : "Calibrate latency"}
        </Button>
      </div>

      <Slider
        label="Latency offset"
        value={latencyOffsetMs}
        min={-250}
        max={400}
        step={5}
        formatValue={formatLatency}
        onChange={(next) => {
          if (typeof next === "number") updatePreferences({ latencyOffsetMs: next });
        }}
      />

      {calibrating || calibSuggestedMs !== null ? (
        <div
          className={cn(
            "flex flex-col items-center gap-3 bg-hover p-4 text-center",
            shape.container,
          )}
        >
          <p className={cn(typeClass("body"), "text-pretty tabular-nums text-muted-foreground")}>
            {calibrating ? (
              <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
                Tap on each click with <Kbd>Space</Kbd> <Kbd>F</Kbd> <Kbd>J</Kbd>
              </span>
            ) : (
              `Measured ${calibDeltas.length} taps. Suggested offset: ${formatLatency(calibSuggestedMs ?? 0)}`
            )}
          </p>
          {calibrating ? (
            <Button variant="secondary" onClick={registerCalibrationTap}>
              <span className="tabular-nums">Tap on click ({calibDeltas.length}/8)</span>
            </Button>
          ) : calibSuggestedMs !== null ? (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => updatePreferences({ latencyOffsetMs: calibSuggestedMs })}
            >
              <span className="tabular-nums">Apply {formatLatency(calibSuggestedMs)}</span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PreferencesSection({
  prefs,
  dailyGoalMinutes,
}: {
  prefs: UserPreferences;
  dailyGoalMinutes: number;
}) {
  return (
    <section className="flex flex-col gap-5 border-t border-border/60 pt-8">
      <h2
        className={cn(typeClass("title"), "text-balance text-foreground")}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        Preferences
      </h2>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="flex min-h-6 items-center gap-2">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Default snare input
            </span>
            <Badge color="emerald" variant="ghost" size="compact">
              Mic recommended
            </Badge>
          </div>
          <Tabs
            selectedIndex={prefs.preferredInputMode === "mic" ? 0 : 1}
            onSelect={(idx) =>
              updatePreferences({ preferredInputMode: idx === 0 ? "mic" : "touch" })
            }
            aria-label="Default snare input"
          >
            <TabsItem index={0} label="Microphone" />
            <TabsItem index={1} label="Touch / Keys" />
          </Tabs>
          <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
            Microphone detection is recommended for practicing on a real pad or acoustic snare.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex min-h-6 items-center gap-1.5">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Timing strictness
            </span>
            <Tooltip
              content={`Strict ±${TIMING_WINDOWS_MS.strict.perfect}ms, Normal ±${TIMING_WINDOWS_MS.normal.perfect}ms, Lenient ±${TIMING_WINDOWS_MS.lenient.perfect}ms`}
              side="top"
            >
              <Button variant="ghost" size="icon-compact" aria-label="Timing window sizes">
                <Info />
              </Button>
            </Tooltip>
          </div>
          <Tabs
            selectedIndex={Math.max(
              0,
              TIMING_OPTIONS.findIndex((t) => t.value === prefs.timingPreset),
            )}
            onSelect={(idx) =>
              updatePreferences({ timingPreset: TIMING_OPTIONS[idx]?.value ?? "normal" })
            }
            aria-label="Timing strictness"
          >
            {TIMING_OPTIONS.map((opt, idx) => (
              <TabsItem key={opt.value} index={idx} label={opt.label} />
            ))}
          </Tabs>
        </div>

        <div className="flex flex-col gap-2">
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>Daily goal</span>
          <Tabs
            selectedIndex={Math.max(
              0,
              GOAL_OPTIONS.indexOf(dailyGoalMinutes as (typeof GOAL_OPTIONS)[number]),
            )}
            onSelect={(idx) => updateDailyGoal(GOAL_OPTIONS[idx] ?? 10)}
            aria-label="Daily practice goal"
          >
            {GOAL_OPTIONS.map((m, idx) => (
              <TabsItem key={m} index={idx} label={`${m} min`} />
            ))}
          </Tabs>
        </div>

        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="display-name-input">Display name</FieldLabel>
            <Input
              id="display-name-input"
              type="text"
              autoComplete="name"
              value={prefs.displayName}
              onChange={(e) => updatePreferences({ displayName: e.target.value })}
            />
          </Field>
          <Switch
            label="Post scores to daily leaderboard"
            checked={prefs.leaderboardOptIn}
            onToggle={() => {
              updatePreferences({ leaderboardOptIn: !prefs.leaderboardOptIn });
              void syncGuestAndPullCloud().catch(() => undefined);
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>Theme</span>
            <Kbd>D</Kbd>
          </div>
          <Tabs
            selectedIndex={Math.max(
              0,
              THEME_OPTIONS.findIndex((t) => t.value === prefs.theme),
            )}
            onSelect={(idx) =>
              updatePreferences({ theme: THEME_OPTIONS[idx]?.value ?? "system" })
            }
            aria-label="Theme"
          >
            {THEME_OPTIONS.map((opt, idx) => (
              <TabsItem key={opt.value} index={idx} label={opt.label} />
            ))}
          </Tabs>
        </div>
      </div>
    </section>
  );
}

function formatMonitorStatus(status: MidiMonitorEvent["status"]): {
  label: string;
  color: "emerald" | "amber" | "red" | "gray";
} {
  switch (status) {
    case "accepted":
      return { label: "Hit", color: "emerald" };
    case "suppressed-retrigger":
      return { label: "Bounce", color: "red" };
    case "suppressed-velocity":
      return { label: "Too soft", color: "amber" };
    case "cc-update":
      return { label: "CC4", color: "gray" };
  }
}

function MidiHygieneAndMonitorPanel({ prefs }: { prefs: UserPreferences }) {
  const shape = useShape();
  const [monitorEvents, setMonitorEvents] = useState<readonly MidiMonitorEvent[]>(() =>
    getMidiInputManager().getRecentMonitorEvents(),
  );
  const [hiHatCc, setHiHatCc] = useState<number | null>(() =>
    getMidiInputManager().getHiHatCcValue(),
  );

  useEffect(() => {
    const midi = getMidiInputManager();
    return midi.onMonitorEvent((event, ccVal) => {
      setHiHatCc(ccVal);
      setMonitorEvents((prev) => [event, ...prev].slice(0, 8));
    });
  }, []);

  const hiHatPedalState =
    hiHatCc === null
      ? "Waiting for CC4"
      : hiHatCc >= prefs.midiHiHatClosedThreshold
        ? `Closed (${hiHatCc})`
        : `Open (${hiHatCc})`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className={cn("flex flex-col gap-4 bg-hover p-4", shape.container)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={cn(typeClass("subtitle"), "text-foreground")}>
            Trigger hygiene & hi-hat pedal
          </span>
          <Badge color={hiHatCc === null ? "gray" : "emerald"} variant="ghost" size="compact">
            <span className="tabular-nums">{hiHatPedalState}</span>
          </Badge>
        </div>

        <Slider
          label="Retrigger mask"
          value={prefs.midiRetriggerMaskMs}
          min={0}
          max={80}
          step={5}
          formatValue={(v) => (v === 0 ? "Off" : `${v} ms`)}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ midiRetriggerMaskMs: next });
          }}
        />

        <Slider
          label="Minimum velocity"
          value={prefs.midiMinVelocity}
          min={1}
          max={64}
          step={1}
          formatValue={(v) => String(v)}
          onChange={(next) => {
            if (typeof next === "number") updatePreferences({ midiMinVelocity: next });
          }}
        />

        <Switch
          label="Resolve open/closed hi-hat via CC4 pedal"
          checked={prefs.midiHiHatCcEnabled}
          onToggle={() =>
            updatePreferences({ midiHiHatCcEnabled: !prefs.midiHiHatCcEnabled })
          }
        />

        {prefs.midiHiHatCcEnabled ? (
          <Slider
            label="Hi-hat closed threshold"
            value={prefs.midiHiHatClosedThreshold}
            min={10}
            max={120}
            step={2}
            formatValue={(v) => `CC ${v}`}
            onChange={(next) => {
              if (typeof next === "number") {
                updatePreferences({ midiHiHatClosedThreshold: next });
              }
            }}
          />
        ) : null}
      </div>

      <div className={cn("flex flex-col gap-3 bg-hover p-4", shape.container)}>
        <div className="flex items-center justify-between gap-2">
          <span className={cn(typeClass("subtitle"), "text-foreground")}>
            Live MIDI monitor
          </span>
          {monitorEvents.length > 0 ? (
            <Button
              size="compact"
              variant="ghost"
              onClick={() => {
                getMidiInputManager().clearMonitorEvents();
                setMonitorEvents([]);
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>

        {monitorEvents.length === 0 ? (
          <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
            Strike any pad or press your hi-hat pedal to inspect raw MIDI notes, velocity, CC4
            values, and bounce suppression.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {monitorEvents.map((ev) => {
              const badge = formatMonitorStatus(ev.status);
              const pieceLabel = ev.resolvedPiece ? DRUM_PIECES[ev.resolvedPiece].label : "—";
              return (
                <div
                  key={ev.id}
                  className={cn(
                    "flex items-center justify-between gap-2 bg-surface-3 px-2.5 py-1.5",
                    shape.bg,
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <code className={cn(typeClass("micro"), "shrink-0 font-mono text-foreground")}>
                      {ev.kind === "cc4" ? `CC4 ${ev.ccValue}` : `N${ev.noteNumber} v${ev.velocity}`}
                    </code>
                    <span className={cn(typeClass("caption"), "truncate text-muted-foreground")}>
                      {pieceLabel}
                    </span>
                    {ev.status === "suppressed-retrigger" && ev.deltaFromLastMs !== undefined ? (
                      <span className={cn(typeClass("micro"), "shrink-0 tabular-nums text-muted-foreground")}>
                        {ev.deltaFromLastMs}ms
                      </span>
                    ) : null}
                  </div>
                  <Badge color={badge.color} variant="ghost" size="compact">
                    {badge.label}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function MidiConfigSection({ prefs }: { prefs: UserPreferences }) {
  const shape = useShape();
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>(() =>
    getMidiInputManager().getDevices(),
  );
  const [midiOutputs, setMidiOutputs] = useState<MidiDeviceInfo[]>(() =>
    getMidiInputManager().getOutputDevices(),
  );
  const [midiStatus, setMidiStatus] = useState<string | null>(null);
  const [learningPiece, setLearningPiece] = useState<DrumPiece | null>(null);
  const [learningHand, setLearningHand] = useState<"L" | "R" | null>(null);
  const [showAllPads, setShowAllPads] = useState(false);

  const midiMap = { ...MIDI_PRESETS[prefs.midiPreset].map, ...prefs.customMidiMap };
  const handMap = prefs.midiHandMap;

  useEffect(() => {
    const midi = getMidiInputManager();
    const unsubIn = midi.onDevicesChange((list) => setMidiDevices(list));
    const unsubOut = midi.onOutputsChange((list) => setMidiOutputs(list));
    return () => {
      unsubIn();
      unsubOut();
    };
  }, []);

  const connectMidi = async () => {
    try {
      const devices = await getMidiInputManager().connect();
      setMidiDevices(devices);
      setMidiOutputs(getMidiInputManager().getOutputDevices());
      setMidiStatus(
        devices.length > 0
          ? devices.map((d) => d.name).join(", ")
          : "Ready — connect USB or Bluetooth drums",
      );
    } catch (err) {
      setMidiStatus(err instanceof Error ? err.message : "MIDI unavailable");
    }
  };

  const startLearn = (piece: DrumPiece) => {
    setLearningHand(null);
    setLearningPiece(piece);
    getMidiInputManager().startMidiLearn((noteNumber) => {
      getMidiInputManager().setCustomMapping(noteNumber, piece);
      updatePreferences({ customMidiMap: { ...prefs.customMidiMap, [noteNumber]: piece } });
      setLearningPiece(null);
      setMidiStatus(`Mapped note ${noteNumber} to ${DRUM_PIECES[piece].label}`);
    });
  };

  const startLearnHand = (hand: "L" | "R") => {
    setLearningPiece(null);
    setLearningHand(hand);
    getMidiInputManager().startMidiLearn((noteNumber) => {
      getMidiInputManager().setHandMapping(noteNumber, hand);
      updatePreferences({ midiHandMap: { ...prefs.midiHandMap, [noteNumber]: hand } });
      setLearningHand(null);
      setMidiStatus(`Mapped note ${noteNumber} to ${hand === "L" ? "Left" : "Right"} hand`);
    });
  };

  const handNotes = (hand: "L" | "R") =>
    Object.entries(handMap)
      .filter(([, h]) => h === hand)
      .map(([n]) => n)
      .join(", ") || "—";

  const visiblePieces = showAllPads
    ? LEARNABLE_PIECES
    : LEARNABLE_PIECES.slice(0, INITIAL_PADS_SHOWN);
  const hiddenPadsCount = LEARNABLE_PIECES.length - visiblePieces.length;

  return (
    <section className="flex flex-col gap-5 border-t border-border/60 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            MIDI drum kit
          </h2>
          {midiDevices.length > 0 ? (
            <span className={cn(typeClass("caption"), "text-foreground")}>
              {midiDevices.map((d) => d.name).join(", ")}
            </span>
          ) : midiStatus ? (
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>{midiStatus}</span>
          ) : null}
        </div>
        <Button variant="secondary" onClick={() => void connectMidi()}>
          Connect MIDI kit
        </Button>
      </div>

      <Tabs
        selectedIndex={Math.max(
          0,
          MIDI_PRESET_OPTIONS.findIndex((p) => p.value === prefs.midiPreset),
        )}
        onSelect={(idx) => {
          const preset = MIDI_PRESET_OPTIONS[idx]?.value ?? "gm";
          updatePreferences({ midiPreset: preset, customMidiMap: {} });
          getMidiInputManager().setPreset(preset);
        }}
        aria-label="MIDI preset"
      >
        {MIDI_PRESET_OPTIONS.map((opt, idx) => (
          <TabsItem key={opt.value} index={idx} label={opt.label} />
        ))}
      </Tabs>

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 bg-hover p-4",
          shape.container,
        )}
      >
        <div className="flex flex-col gap-1">
          <span className={cn(typeClass("subtitle"), "text-foreground")}>
            Dual-pad sticking
          </span>
          <div className={cn(typeClass("caption"), "flex items-center gap-4 text-muted-foreground")}>
            <span>
              Left <code className="font-mono text-foreground">{handNotes("L")}</code>
            </span>
            <span>
              Right <code className="font-mono text-foreground">{handNotes("R")}</code>
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            size="compact"
            variant="secondary"
            active={learningHand === "L"}
            onClick={() => startLearnHand("L")}
          >
            {learningHand === "L" ? "Hit left pad..." : "Map left pad"}
          </Button>
          <Button
            size="compact"
            variant="secondary"
            active={learningHand === "R"}
            onClick={() => startLearnHand("R")}
          >
            {learningHand === "R" ? "Hit right pad..." : "Map right pad"}
          </Button>
        </div>
      </div>

      <div className={cn("flex flex-col gap-3 bg-hover p-4", shape.container)}>
        <Switch
          label="Mute local kit sound on MIDI input"
          checked={prefs.muteMidiLocalHits}
          onToggle={() => updatePreferences({ muteMidiLocalHits: !prefs.muteMidiLocalHits })}
        />
        <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
          Silence StickFlow&apos;s built-in drum kit when monitoring your e-drum module or DAW
          directly. Metronome and guide playback stay audible.
        </p>

        {midiOutputs.length > 0 ? (
          <div className="flex flex-col gap-2 border-t border-border/50 pt-3">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Guide playback MIDI output (Channel 10)
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                size="compact"
                variant="secondary"
                active={prefs.midiOutputId === null}
                onClick={() => updatePreferences({ midiOutputId: null })}
              >
                Browser audio only
              </Button>
              {midiOutputs.map((out) => (
                <Button
                  key={out.id}
                  size="compact"
                  variant="secondary"
                  active={prefs.midiOutputId === out.id}
                  onClick={() => updatePreferences({ midiOutputId: out.id })}
                >
                  {out.name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <MidiHygieneAndMonitorPanel prefs={prefs} />

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {visiblePieces.map((piece) => {
            const meta = DRUM_PIECES[piece];
            const mappedNotes = Object.entries(midiMap)
              .filter(([, p]) => p === piece)
              .map(([n]) => n);
            const learning = learningPiece === piece;
            return (
              <div
                key={piece}
                className={cn(
                  "flex items-center justify-between gap-2 bg-hover p-3",
                  shape.container,
                )}
              >
                <div className="min-w-0">
                  <div className={cn(typeClass("caption"), "truncate text-foreground")}>
                    {meta.label}
                  </div>
                  <div className={cn(typeClass("micro"), "font-mono text-muted-foreground")}>
                    {mappedNotes.join(", ") || "—"}
                  </div>
                </div>
                <Button
                  size="compact"
                  variant="tertiary"
                  active={learning}
                  onClick={() => startLearn(piece)}
                >
                  {learning ? "Hit..." : "Map"}
                </Button>
              </div>
            );
          })}
        </div>

        {hiddenPadsCount > 0 ? (
          <div>
            <Button variant="ghost" size="compact" onClick={() => setShowAllPads(true)}>
              <span className="tabular-nums">Show more pads ({hiddenPadsCount})</span>
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SettingsPage() {
  const store = useStickFlowStore();

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stickflow-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageContainer>
      <PageHeader title="Settings" />

      <LatencyCalibrationSection latencyOffsetMs={store.preferences.latencyOffsetMs} />
      <SoundMixerSection prefs={store.preferences} />
      <PreferencesSection
        prefs={store.preferences}
        dailyGoalMinutes={store.progress.streak.dailyGoalMinutes}
      />
      <MidiConfigSection prefs={store.preferences} />

      <section className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-8">
        <div className="flex items-center gap-2">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Backup
          </h2>
          <Tooltip
            content="Downloads a JSON file with your progress, streaks, medals, and saved grooves."
            side="top"
          >
            <Button variant="ghost" size="icon-compact" aria-label="About backup">
              <Info />
            </Button>
          </Tooltip>
        </div>
        <Button variant="secondary" leadingIcon={Download} onClick={exportBackup}>
          Download backup
        </Button>
      </section>
    </PageContainer>
  );
}
