"use client";

import {
  forwardRef,
  useCallback,
  useMemo,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import type { SizeVariant } from "@/lib/size-context";
import { cn } from "@/lib/utils";

type SliderValue = number | [number, number];
type ValuePosition = "left" | "right" | "top" | "bottom" | "tooltip";

interface SliderEngineProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "onChange" | "defaultValue"> {
  value: SliderValue;
  onChange: (value: SliderValue) => void;
  min?: number;
  max?: number;
  step?: number;
  steps?: number[];
  showSteps?: boolean;
  showValue?: boolean;
  valuePosition?: ValuePosition;
  formatValue?: (v: number) => string;
  label?: string;
  labelExtra?: ReactNode;
  disabled?: boolean;
  trackClassName?: string;
  trackStyle?: CSSProperties;
  fillClassName?: string;
  fillStyle?: CSSProperties;
  hideFill?: boolean;
  thumbColor?: string;
  thumbBorderColor?: string;
}

interface SliderProps extends SliderEngineProps {
  variant?: "pips" | "scrubber";
  size?: SizeVariant;
}

interface SliderComfortableProps
  extends Omit<
    HTMLAttributes<HTMLDivElement>,
    "onChange" | "defaultValue" | "onDrag" | "onDragStart" | "onDragEnd" | "onDragOver" | "onAnimationStart"
  > {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  variant?: "pips" | "scrubber";
  label?: string;
  labelExtra?: ReactNode;
  formatValue?: (v: number) => string;
  disabled?: boolean;
}

function nearestStepIndex(value: number, steps: readonly number[]): number {
  let best = 0;
  let bestDist = Math.abs((steps[0] ?? 0) - value);
  for (let i = 1; i < steps.length; i++) {
    const dist = Math.abs((steps[i] ?? 0) - value);
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

const Slider = forwardRef<HTMLDivElement, SliderProps>(
  (
    {
      value,
      onChange,
      min: minProp = 0,
      max: maxProp = 100,
      step: stepProp = 1,
      steps,
      showValue = true,
      formatValue = String,
      label,
      labelExtra,
      disabled = false,
      trackClassName,
      trackStyle,
      fillClassName,
      fillStyle,
      hideFill = false,
      thumbColor,
      thumbBorderColor,
      className,
      "aria-label": ariaLabelProp,
      showSteps: _showSteps,
      valuePosition: _valuePosition,
      variant: _variant,
      size: _size,
      ...rest
    },
    ref,
  ) => {
    const shape = useShape();
    const sharp = shape.variant === "sharp";
    const isRange = Array.isArray(value);

    const stepsKey = steps ? steps.join(",") : "";
    const stepValues = useMemo(() => {
      if (!stepsKey) return null;
      const parsed = Array.from(new Set(stepsKey.split(",").map(Number)))
        .filter((n) => Number.isFinite(n))
        .sort((a, b) => a - b);
      return parsed.length > 1 ? parsed : null;
    }, [stepsKey]);

    const min = stepValues ? (stepValues[0] ?? minProp) : minProp;
    const rawMax = stepValues ? (stepValues[stepValues.length - 1] ?? maxProp) : maxProp;
    const safeStep = Number.isFinite(stepProp) && stepProp > 0 ? stepProp : 1;
    const max = rawMax > min ? rawMax : min + safeStep;

    const rawValues = isRange ? value : [value];
    const clampedValues = rawValues.map((v) =>
      Math.max(min, Math.min(max, Number.isFinite(v) ? v : min)),
    );

    const primitiveValue: number | number[] = stepValues
      ? isRange
        ? clampedValues.map((v) => nearestStepIndex(v, stepValues))
        : nearestStepIndex(clampedValues[0] ?? min, stepValues)
      : isRange
        ? clampedValues
        : (clampedValues[0] ?? min);

    const handleValueChange = useCallback(
      (next: number | readonly number[]) => {
        if (isRange) {
          const arr = Array.isArray(next) ? next : [next, next];
          const mapped: [number, number] = stepValues
            ? [
                stepValues[Math.round(arr[0] ?? 0)] ?? min,
                stepValues[Math.round(arr[1] ?? stepValues.length - 1)] ?? max,
              ]
            : [arr[0] ?? min, arr[1] ?? max];
          onChange(mapped);
          return;
        }
        const single = Array.isArray(next) ? (next[0] ?? min) : next;
        const mapped = stepValues ? (stepValues[Math.round(single)] ?? min) : single;
        onChange(mapped);
      },
      [isRange, max, min, onChange, stepValues],
    );

    const accessibleName = ariaLabelProp ?? label;
    const getThumbAriaLabel = useCallback(
      (index: number) => {
        if (!isRange) return accessibleName ?? "Slider";
        if (!accessibleName) return index === 0 ? "Minimum" : "Maximum";
        return index === 0 ? `${accessibleName} minimum` : `${accessibleName} maximum`;
      },
      [accessibleName, isRange],
    );

    const getThumbAriaValueText = useCallback(
      (_formatted: string, rawVal: number) => {
        const actual = stepValues ? (stepValues[Math.round(rawVal)] ?? min) : rawVal;
        return formatValue(actual);
      },
      [formatValue, min, stepValues],
    );

    const formattedDisplay = isRange
      ? `${formatValue(clampedValues[0] ?? min)} – ${formatValue(clampedValues[1] ?? max)}`
      : formatValue(clampedValues[0] ?? min);

    const showHeader = Boolean(label || labelExtra || showValue);

    return (
      <div
        ref={ref}
        className={cn(
          "flex w-full flex-col gap-1",
          disabled && "pointer-events-none opacity-50",
          className,
        )}
        {...rest}
      >
        {showHeader ? (
          <div className="flex min-h-5 items-center justify-between gap-2">
            {label || labelExtra ? (
              <div className="inline-flex min-w-0 items-center gap-1">
                {label ? (
                  <span className="truncate text-[length:var(--fs-caption,12px)] leading-[var(--lh-caption,16px)] text-muted-foreground">
                    {label}
                  </span>
                ) : null}
                {labelExtra}
              </div>
            ) : null}
            {showValue ? (
              <span
                className="ml-auto shrink-0 text-[length:var(--fs-body,13px)] leading-[var(--lh-body,20px)] tabular-nums text-foreground"
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {formattedDisplay}
              </span>
            ) : null}
          </div>
        ) : null}

        <SliderPrimitive.Root
          value={primitiveValue}
          onValueChange={handleValueChange}
          min={stepValues ? 0 : min}
          max={stepValues ? stepValues.length - 1 : max}
          step={stepValues ? 1 : safeStep}
          disabled={disabled}
          thumbAlignment="edge"
          className="w-full"
        >
          <SliderPrimitive.Control className="relative flex w-full cursor-pointer items-center py-2.5 touch-none select-none data-[disabled]:cursor-not-allowed">
            <SliderPrimitive.Track
              className={cn(
                "relative h-1.5 w-full grow bg-foreground/12 dark:bg-foreground/16",
                sharp ? "rounded-none" : "rounded-full",
                trackClassName,
              )}
              style={trackStyle}
            >
              {!hideFill ? (
                <SliderPrimitive.Indicator
                  className={cn(
                    "bg-[var(--fluid-accent)]",
                    sharp ? "rounded-none" : "rounded-full",
                    fillClassName,
                  )}
                  style={fillStyle}
                />
              ) : null}
              {(isRange ? [0, 1] : [0]).map((index) => (
                <SliderPrimitive.Thumb
                  key={index}
                  index={index}
                  getAriaLabel={getThumbAriaLabel}
                  getAriaValueText={getThumbAriaValueText}
                  className={cn(
                    "block size-5 cursor-grab border-2 border-[var(--fluid-accent)] bg-white shadow-sm transition-transform duration-100 hover:scale-105 active:cursor-grabbing data-[dragging]:scale-110 motion-reduce:transition-none dark:bg-neutral-100",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus-ring,var(--fluid-accent))]",
                    sharp ? "rounded-none" : "rounded-full",
                  )}
                  style={{
                    backgroundColor: thumbColor,
                    borderColor: thumbBorderColor,
                  }}
                />
              ))}
            </SliderPrimitive.Track>
          </SliderPrimitive.Control>
        </SliderPrimitive.Root>
      </div>
    );
  },
);

Slider.displayName = "Slider";

const SliderComfortable = forwardRef<HTMLDivElement, SliderComfortableProps>(
  ({ onChange, ...props }, ref) => (
    <Slider
      ref={ref}
      {...props}
      onChange={(next) => {
        if (typeof next === "number") onChange(next);
      }}
    />
  ),
);

SliderComfortable.displayName = "SliderComfortable";

export { Slider, SliderComfortable };
export type { SliderProps, SliderValue, ValuePosition, SliderComfortableProps };
