import type * as React from "react";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";

export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-6 md:px-8 md:py-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  titleExtra,
  actions,
  className,
}: {
  title: string;
  titleExtra?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const heading = (
    <h1
      className={cn(typeClass("display"), "text-balance text-foreground")}
      style={{ fontVariationSettings: fontWeights.bold }}
    >
      {title}
    </h1>
  );

  return (
    <header className={cn("flex flex-wrap items-center justify-between gap-4", className)}>
      {titleExtra ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-sm:w-full">
          {heading}
          {titleExtra}
        </div>
      ) : (
        heading
      )}
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
