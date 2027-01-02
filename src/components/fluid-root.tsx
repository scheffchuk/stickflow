import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FluidProvider } from "@/lib/fluid-provider";
import { fluidIcons } from "@/lib/icons-fluid";

export function FluidRoot({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <FluidProvider shape="rounded" size="default" icons={fluidIcons}>
        <TooltipProvider>{children}</TooltipProvider>
      </FluidProvider>
    </ThemeProvider>
  );
}
