"use client";

import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import type { ReactNode } from "react";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { surfaceClasses } from "@/lib/surface-classes";
import { SurfaceProvider, useSurface } from "@/lib/surface-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";

interface ConfirmAlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  actions: ReactNode;
}

export function ConfirmAlertDialog({
  open,
  onOpenChange,
  title,
  description,
  actions,
}: ConfirmAlertDialogProps) {
  const shape = useShape();
  const substrate = useSurface();
  const dialogLevel = Math.min(substrate + 4, 8);

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Backdrop className="fixed inset-0 z-[var(--z-overlay,40)] bg-black/40 dark:bg-black/80" />
        <AlertDialogPrimitive.Popup
          className={cn(
            "fixed left-1/2 top-1/2 z-[var(--z-overlay,40)] flex w-[min(400px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 border border-border p-5 outline-none",
            surfaceClasses(dialogLevel),
            shape.container,
          )}
        >
          <SurfaceProvider value={dialogLevel}>
            <div className="flex flex-col gap-1.5">
              <AlertDialogPrimitive.Title
                className={cn(typeClass("title"), "text-balance text-foreground")}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {title}
              </AlertDialogPrimitive.Title>
              <AlertDialogPrimitive.Description
                className={cn(typeClass("body"), "text-pretty text-muted-foreground")}
              >
                {description}
              </AlertDialogPrimitive.Description>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {actions}
            </div>
          </SurfaceProvider>
        </AlertDialogPrimitive.Popup>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
