import type { ReactDoctorConfig } from "react-doctor/api";

export default {
  ignore: {
    files: [
      ".nitro/**",
      ".output/**",
      ".vercel/**",
      "convex/**",
      "fluid-guardrails/**",
      "src/routeTree.gen.ts",
      "src/components/ui/{badge,banner,button,card,dialog,dropdown,dropdown-search,dropdown-sub,field,input,kbd,menu-item,number-field,scroll-area,sidebar,sidebar-core,sidebar-menu,slider,switch,table,tabs,tooltip}.tsx",
      "src/components/fluid-hover-highlight.tsx",
      "src/components/sidebar-app/**",
      "src/hooks/use-{fluid-hover,merge-split,touch-primary}.{ts,tsx}",
      "src/lib/{elevated,fluid-provider,font-weight,icon-context,icons-fluid,key-cap,omit,popup,shape-context,shortcut,sidebar-menu-grid,size-context,springs,surface-classes,surface-context,type-scale,utils}.{ts,tsx}",
    ],
  },
} satisfies ReactDoctorConfig;
