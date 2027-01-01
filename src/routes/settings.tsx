import { createFileRoute } from "@tanstack/react-router";
import { Cable, Download, Sliders, Timer } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { getMidiInputManager, type MidiDeviceInfo } from "@/audio/midiInput";
import { SectionBanner } from "@/components/SectionArt";
import {
  StudioButton,
  StudioSegmented,
  StudioSlider,
  StudioSwitch,
} from "@/components/ui/primitives";
import { TIMING_WINDOWS_MS, type TimingPreset } from "@/domain/grader";
import {
  DRUM_PIECES,
  MIDI_PRESETS,
  type DrumPiece,
  type MidiPresetId,
} from "@/domain/score";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  updateDailyGoal,
  updatePreferences,
  useStickFlowStore,
} from "@/storage/progressStore";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

const LEARNABLE_PIECES: readonly DrumPiece[] = [
  "kick",
  "snare",
  "snare-ghost",
  "snare-rimshot",
  "hihat-closed",
  "hihat-open",
  "hihat-pedal",
  "tom-high",
  "tom-mid",
  "tom-floor",
  "crash",
  "ride",
  "ride-bell",
];

function SettingsPage() {
  const store = useStickFlowStore();
  const prefs = store.preferences;

  const [calibrating, setCalibrating] = useState(false);
  const [calibDeltas, setCalibDeltas] = useState<number[]>([]);
  const calibBeatsRef = useRef<number[]>([]);
  const calibTimerRef = useRef<number | null>(null);

  const calibSuggestedMs =
    calibDeltas.length > 0
      ? ([...calibDeltas].sort((a, b) => a - b)[Math.floor(calibDeltas.length / 2)] ?? 0)
      : null;

  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>(() =>
    getMidiInputManager().getDevices(),
  );
  const [midiStatus, setMidiStatus] = useState<string>("Not connected");
  const [learningPiece, setLearningPiece] = useState<DrumPiece | null>(null);
  const [learningHand, setLearningHand] = useState<"L" | "R" | null>(null);
  const midiMap = { ...MIDI_PRESETS[prefs.midiPreset].map, ...prefs.customMidiMap };
  const handMap = prefs.midiHandMap;

  useEffect(() => {
    const midi = getMidiInputManager();
    return midi.onDevicesChange((list) => setMidiDevices(list));
  }, []);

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

  const registerCalibrationTap = useCallback(() => {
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
  }, [calibrating]);

  useEffect(() => {
    if (!calibrating) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Space" || e.code === "KeyF" || e.code === "KeyJ") {
        e.preventDefault();
        registerCalibrationTap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calibrating, registerCalibrationTap]);

  const connectMidi = async () => {
    try {
      const devices = await getMidiInputManager().connect();
      setMidiDevices(devices);
      setMidiStatus(
        devices.length > 0
          ? `Connected (${devices.length} input${devices.length > 1 ? "s" : ""})`
          : "MIDI ready — plug in USB or Bluetooth e-drums",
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
      updatePreferences({
        customMidiMap: { ...prefs.customMidiMap, [noteNumber]: piece },
      });
      setLearningPiece(null);
      setMidiStatus(`Mapped MIDI note ${noteNumber} → ${DRUM_PIECES[piece].label}`);
    });
  };

  const startLearnHand = (hand: "L" | "R") => {
    setLearningPiece(null);
    setLearningHand(hand);
    getMidiInputManager().startMidiLearn((noteNumber) => {
      getMidiInputManager().setHandMapping(noteNumber, hand);
      updatePreferences({
        midiHandMap: { ...prefs.midiHandMap, [noteNumber]: hand },
      });
      setLearningHand(null);
      setMidiStatus(`Mapped MIDI note ${noteNumber} → ${hand} Hand Sticking`);
    });
  };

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
    <div className="space-y-6">
      <SectionBanner
        tone="settings"
        title="Settings"
        subtitle="Calibrate audio latency, choose your theme and strictness, and map your electronic drum kit."
      />

      <div className="max-w-5xl mx-auto px-4 md:px-10 space-y-6">
        <section className="sf-card p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--sf-text)] flex items-center gap-2">
                <Timer className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
                Audio Latency Calibration
              </h2>
              <p className="text-sm font-medium text-[var(--sf-muted)] mt-0.5">
                Bluetooth headphones add 100–250ms of output delay. Tap along with 8 clicks to
                measure your exact offset.
              </p>
            </div>
            <StudioButton
              variant="primary"
              size="md"
              onClick={calibrating ? stopCalibration : startCalibration}
            >
              {calibrating ? "Stop Calibration" : "Calibrate Now"}
            </StudioButton>
          </div>

          <StudioSlider
            label="Manual Latency Offset"
            value={prefs.latencyOffsetMs}
            min={-250}
            max={400}
            step={5}
            valueLabel={`${prefs.latencyOffsetMs >= 0 ? "+" : ""}${prefs.latencyOffsetMs} ms`}
            onChange={(v) => updatePreferences({ latencyOffsetMs: v })}
          />

          {calibrating || calibSuggestedMs !== null ? (
            <div className="sf-card-subtle p-4 space-y-3 text-center">
              <p className="text-sm font-semibold text-[var(--sf-muted)]">
                {calibrating
                  ? "Tap Space / F / J or click below right on each click (8 beats)..."
                  : `Measured ${calibDeltas.length} taps. Suggested offset: ${calibSuggestedMs ?? 0}ms`}
              </p>
              {calibrating ? (
                <StudioButton variant="primary" onClick={registerCalibrationTap}>
                  Tap on Click ({calibDeltas.length}/8)
                </StudioButton>
              ) : calibSuggestedMs !== null ? (
                <StudioButton
                  variant="primary"
                  size="sm"
                  onClick={() => updatePreferences({ latencyOffsetMs: calibSuggestedMs })}
                >
                  Apply {calibSuggestedMs >= 0 ? "+" : ""}
                  {calibSuggestedMs} ms Offset
                </StudioButton>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="sf-card p-5 md:p-6 space-y-5">
          <h2 className="text-lg font-extrabold text-[var(--sf-text)] flex items-center gap-2">
            <Sliders className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
            Practice Preferences &amp; Appearance
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
                Timing Strictness
              </div>
              <StudioSegmented<TimingPreset>
                ariaLabel="Timing strictness"
                value={prefs.timingPreset}
                onValueChange={(v) => updatePreferences({ timingPreset: v })}
                options={[
                  { value: "strict", label: `Strict ±${TIMING_WINDOWS_MS.strict.perfect}ms` },
                  { value: "normal", label: `Normal ±${TIMING_WINDOWS_MS.normal.perfect}ms` },
                  { value: "lenient", label: `Lenient ±${TIMING_WINDOWS_MS.lenient.perfect}ms` },
                ]}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
                Daily Practice Goal
              </div>
              <StudioSegmented
                ariaLabel="Daily practice goal"
                value={String(store.progress.streak.dailyGoalMinutes)}
                onValueChange={(v) => updateDailyGoal(Number(v) as 5 | 10 | 15 | 30)}
                options={[
                  { value: "5", label: "5 min" },
                  { value: "10", label: "10 min" },
                  { value: "15", label: "15 min" },
                  { value: "30", label: "30 min" },
                ]}
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="display-name-input"
                className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)] block"
              >
                Display Name
              </label>
              <input
                id="display-name-input"
                type="text"
                value={prefs.displayName}
                onChange={(e) => updatePreferences({ displayName: e.target.value })}
                className="w-full max-w-xs rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3.5 py-2 text-sm font-bold text-[var(--sf-text)]"
              />
            </div>

            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
                Theme
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <StudioSegmented
                  ariaLabel="Visual theme"
                  value={prefs.theme}
                  onValueChange={(v) => updatePreferences({ theme: v })}
                  options={[
                    { value: "light", label: "Light Sheet-Music" },
                    { value: "dark", label: "Dark Studio" },
                  ]}
                />
                <StudioSwitch
                  label="Daily Leaderboard"
                  checked={prefs.leaderboardOptIn}
                  onCheckedChange={(v) => {
                    updatePreferences({ leaderboardOptIn: v });
                    void syncGuestAndPullCloud().catch(() => undefined);
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="sf-card p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--sf-text)] flex items-center gap-2">
                <Cable className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
                Electronic Drum Kit (Web MIDI)
              </h2>
              <p className="text-sm font-medium text-[var(--sf-muted)] mt-0.5">{midiStatus}</p>
            </div>
            <StudioButton variant="primary" size="md" onClick={() => void connectMidi()}>
              Connect MIDI Kit
            </StudioButton>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <StudioSegmented<MidiPresetId>
              ariaLabel="MIDI kit preset"
              value={prefs.midiPreset}
              onValueChange={(preset) => {
                updatePreferences({ midiPreset: preset, customMidiMap: {} });
                getMidiInputManager().setPreset(preset);
              }}
              options={[
                { value: "gm", label: "General MIDI" },
                { value: "roland", label: "Roland V-Drums" },
                { value: "yamaha", label: "Yamaha DTX" },
                { value: "alesis", label: "Alesis" },
              ]}
            />
            {midiDevices.length > 0 ? (
              <span className="text-xs font-mono font-bold" style={{ color: "var(--sf-perfect)" }}>
                Active: {midiDevices.map((d) => d.name).join(", ")}
              </span>
            ) : null}
          </div>

          <div className="sf-card-subtle p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="text-sm font-extrabold text-[var(--sf-text)]">
                Dual-Pad Sticking Assignment (L / R Rudiments)
              </div>
              <div className="font-mono text-xs text-[var(--sf-muted)] mt-0.5">
                L notes:{" "}
                {Object.entries(handMap)
                  .filter(([, h]) => h === "L")
                  .map(([n]) => n)
                  .join(", ") || "—"}{" "}
                · R notes:{" "}
                {Object.entries(handMap)
                  .filter(([, h]) => h === "R")
                  .map(([n]) => n)
                  .join(", ") || "—"}
              </div>
            </div>
            <div className="flex gap-2">
              <StudioButton
                size="sm"
                variant={learningHand === "L" ? "primary" : "secondary"}
                onClick={() => startLearnHand("L")}
              >
                {learningHand === "L" ? "Hit Left Pad..." : "Learn Left (L)"}
              </StudioButton>
              <StudioButton
                size="sm"
                variant={learningHand === "R" ? "primary" : "secondary"}
                onClick={() => startLearnHand("R")}
              >
                {learningHand === "R" ? "Hit Right Pad..." : "Learn Right (R)"}
              </StudioButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {LEARNABLE_PIECES.map((piece) => {
              const meta = DRUM_PIECES[piece];
              const mappedNotes = Object.entries(midiMap)
                .filter(([, p]) => p === piece)
                .map(([n]) => n);
              const learning = learningPiece === piece;
              return (
                <div
                  key={piece}
                  className="sf-card-subtle p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-[var(--sf-text)] truncate">{meta.label}</div>
                    <div className="font-mono text-xs text-[var(--sf-muted)]">
                      {mappedNotes.join(", ") || "—"}
                    </div>
                  </div>
                  <StudioButton
                    size="sm"
                    variant={learning ? "primary" : "secondary"}
                    onClick={() => startLearn(piece)}
                  >
                    {learning ? "Hit..." : "Learn"}
                  </StudioButton>
                </div>
              );
            })}
          </div>
        </section>

        <section className="sf-card p-5 md:p-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[var(--sf-text)]">Local Data Export</h2>
            <p className="text-sm font-medium text-[var(--sf-muted)]">
              Download a JSON backup of your progress, streaks, medals, and custom grooves.
            </p>
          </div>
          <StudioButton variant="secondary" size="md" onClick={exportBackup}>
            <Download className="h-4 w-4" /> Export Backup
          </StudioButton>
        </section>
      </div>
    </div>
  );
}
