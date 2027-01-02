import { useShape } from "@/lib/shape-context";
import { cn } from "@/lib/utils";

export function ProgressBar({
  value,
  max = 100,
  label,
  className,
}: {
  value: number;
  max?: number;
  label: string;
  className?: string;
}) {
  const shape = useShape();
  const clamped = Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clamped / max : 0;

  return (
    <div className={cn("relative h-2 w-full overflow-hidden bg-hover", shape.bg, className)}>
      <progress aria-label={label} value={Math.round(clamped)} max={max} className="sr-only" />
      <div
        aria-hidden="true"
        className={cn(
          "h-full w-full origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none",
          shape.bg,
        )}
        style={{
          backgroundColor: "var(--fluid-accent)",
          transform: `scaleX(${ratio})`,
        }}
      />
    </div>
  );
}
