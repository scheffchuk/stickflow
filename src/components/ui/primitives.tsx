import { Button, type ButtonProps } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@ui-sdk/react/progress";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { X } from "lucide-react";
import type * as React from "react";

function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

type StudioButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type StudioButtonSize = "sm" | "md" | "lg";

export interface StudioButtonProps extends Omit<ButtonProps, "className"> {
  variant?: StudioButtonVariant;
  size?: StudioButtonSize;
  className?: string;
}

export function StudioButton({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: StudioButtonProps) {
  const variantClasses: Record<StudioButtonVariant, string> = {
    primary:
      "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] font-extrabold hover:bg-[var(--sf-accent-hover)] shadow-sm active:scale-[0.98]",
    secondary:
      "bg-[var(--sf-surface-2)] text-[var(--sf-text)] font-bold hover:bg-[var(--sf-surface-hover)] border border-[var(--sf-border)] active:scale-[0.98]",
    ghost:
      "bg-transparent text-[var(--sf-muted)] font-bold hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]",
    danger:
      "bg-[var(--sf-miss)] text-white font-bold hover:brightness-110 active:scale-[0.98]",
  };
  const sizeClasses: Record<StudioButtonSize, string> = {
    sm: "px-3 py-1.5 text-xs rounded-xl gap-1.5",
    md: "px-4 py-2 text-sm rounded-xl gap-2",
    lg: "px-6 py-3 text-base rounded-2xl gap-2.5",
  };

  return (
    <Button
      {...props}
      className={cn(
        "inline-flex items-center justify-center transition cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-accent)] data-[disabled]:opacity-45 data-[disabled]:cursor-not-allowed",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
    />
  );
}

export function StudioSwitch({
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-sm text-[var(--sf-text)]">
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next)}
        aria-label={label}
        className={cn(
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors",
          checked
            ? "bg-[var(--sf-accent)] border-[var(--sf-accent)]"
            : "bg-[var(--sf-surface-2)] border-[var(--sf-border)]",
        )}
      >
        <SwitchThumb
          className={cn(
            "block h-4 w-4 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-5" : "translate-x-0.5",
          )}
        />
      </Switch>
      <span className="text-sm font-semibold text-[var(--sf-text)]">{label}</span>
    </label>
  );
}

export function StudioSlider({
  value,
  min,
  max,
  step = 1,
  label,
  valueLabel,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  valueLabel?: string;
  onChange: (next: number) => void;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1, max - min)) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--sf-muted)] font-bold">{label}</span>
        <span className="font-mono font-bold text-[var(--sf-text)]">
          {valueLabel ?? value}
        </span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        onValueChange={(next) => {
          if (typeof next === "number") onChange(next);
        }}
        className="relative flex w-full touch-none select-none items-center py-2"
      >
        <SliderControl className="relative flex w-full items-center">
          <SliderTrack className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--sf-surface-2)] border border-[var(--sf-border)]">
            <SliderIndicator
              style={{ width: `${pct}%` }}
              className="absolute left-0 top-0 h-full bg-[var(--sf-accent)]"
            />
          </SliderTrack>
          <SliderThumb
            style={{ left: `${pct}%` }}
            className="absolute -translate-x-1/2 block h-4.5 w-4.5 rounded-full bg-white border-2 border-[var(--sf-accent)] shadow cursor-grab"
          />
        </SliderControl>
      </Slider>
    </div>
  );
}

export function StudioProgress({
  value,
  max = 100,
  label,
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <Progress
      value={value}
      max={max}
      aria-label={label ?? "Progress"}
      className={cn("w-full", className)}
    >
      <ProgressTrack className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--sf-surface-2)]">
        <ProgressIndicator
          style={{ width: `${pct}%` }}
          className="h-full rounded-full bg-[var(--sf-accent)] transition-[width] duration-300"
        />
      </ProgressTrack>
    </Progress>
  );
}

export function StudioSegmented<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
}: {
  value: T;
  onValueChange: (next: T) => void;
  options: readonly { value: T; label: string }[];
  ariaLabel: string;
}) {
  return (
    <SegmentedControl
      value={value}
      aria-label={ariaLabel}
      onValueChange={(next) => {
        if (next) onValueChange(next);
      }}
      className="inline-flex flex-wrap items-center rounded-xl bg-[var(--sf-surface-2)] p-1 border border-[var(--sf-border-subtle)] gap-1"
    >
      {options.map((opt) => (
        <SegmentedControlItem
          key={opt.value}
          value={opt.value}
          className={cn(
            "px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer select-none",
            value === opt.value
              ? "bg-[var(--sf-surface)] text-[var(--sf-text)] shadow-sm"
              : "text-[var(--sf-muted)] hover:text-[var(--sf-text)]",
          )}
        >
          {opt.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export function StudioDialog({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  trigger?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogTrigger render={<span className="inline-flex" />}>{trigger}</DialogTrigger> : null}
      <DialogBackdrop className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px]" />
      <DialogViewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <DialogContent
          className="sf-card w-full max-w-lg max-h-[88dvh] overflow-y-auto p-6 space-y-5"
          style={{ boxShadow: "var(--sf-shadow-float)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-xl font-extrabold text-[var(--sf-text)]">
                {title}
              </DialogTitle>
              {description ? (
                <DialogDescription className="text-sm text-[var(--sf-muted)] mt-1">
                  {description}
                </DialogDescription>
              ) : null}
            </div>
            <DialogClose
              render={
                <button
                  type="button"
                  aria-label="Close dialog"
                  className="rounded-xl p-1.5 text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] cursor-pointer transition"
                />
              }
            >
              <X className="h-4 w-4" />
            </DialogClose>
          </div>
          {children}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}
