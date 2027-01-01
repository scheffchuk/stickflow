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
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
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
      "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] font-semibold hover:brightness-110 shadow-sm",
    secondary:
      "bg-[var(--sf-surface-2)] text-[var(--sf-text)] border border-[var(--sf-border)] hover:border-[var(--sf-accent)]/60",
    ghost:
      "bg-transparent text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]",
    danger: "bg-red-600/90 text-white hover:bg-red-500",
  };
  const sizeClasses: Record<StudioButtonSize, string> = {
    sm: "px-2.5 py-1.5 text-xs rounded-lg gap-1.5",
    md: "px-3.5 py-2 text-sm rounded-lg gap-2",
    lg: "px-5 py-2.5 text-sm rounded-xl gap-2",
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
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors",
          checked
            ? "bg-[var(--sf-accent)] border-[var(--sf-accent)]"
            : "bg-[var(--sf-surface-2)] border-[var(--sf-border)]",
        )}
      >
        <SwitchThumb
          className={cn(
            "block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </Switch>
      <span className="text-xs font-medium text-[var(--sf-muted)]">{label}</span>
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
        <span className="text-[var(--sf-muted)] font-medium">{label}</span>
        <span className="font-mono font-semibold text-[var(--sf-text)]">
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
        className="relative flex w-full touch-none select-none items-center py-1.5"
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
            className="absolute -translate-x-1/2 block h-4 w-4 rounded-full bg-white border-2 border-[var(--sf-accent)] shadow cursor-grab"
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
      <ProgressTrack className="h-2 w-full overflow-hidden rounded-full bg-[var(--sf-surface-2)] border border-[var(--sf-border)]">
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
      className="inline-flex items-center rounded-lg bg-[var(--sf-surface-2)] p-1 border border-[var(--sf-border)] gap-1"
    >
      {options.map((opt) => (
        <SegmentedControlItem
          key={opt.value}
          value={opt.value}
          className={cn(
            "px-2.5 py-1 text-xs font-medium rounded-md transition cursor-pointer select-none",
            value === opt.value
              ? "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] font-semibold shadow-sm"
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
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs" />
      <DialogViewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <DialogContent className="sf-card w-full max-w-lg p-6 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-lg font-bold text-[var(--sf-text)]">{title}</DialogTitle>
              {description ? (
                <DialogDescription className="text-xs text-[var(--sf-muted)] mt-1">
                  {description}
                </DialogDescription>
              ) : null}
            </div>
            <DialogClose
              render={
                <button
                  type="button"
                  aria-label="Close dialog"
                  className="rounded-lg px-2 py-1 text-xs text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] cursor-pointer"
                />
              }
            >
              ✕
            </DialogClose>
          </div>
          {children}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export { Tabs as StudioTabs, TabsList as StudioTabsList, TabsPanel as StudioTabsPanel, TabsTab as StudioTabsTab };
