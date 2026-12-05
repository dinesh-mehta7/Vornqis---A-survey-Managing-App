import type { Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

const c = (v: string) => `hsl(var(--${v}) / <alpha-value>)`;

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Compact but readable app type scale
      fontSize: {
        xs: ["0.75rem", { lineHeight: "1.1rem" }],
        sm: ["0.875rem", { lineHeight: "1.35rem" }],
        base: ["0.9375rem", { lineHeight: "1.5rem" }],
        lg: ["1.125rem", { lineHeight: "1.6rem" }],
        xl: ["1.25rem", { lineHeight: "1.7rem" }],
        "2xl": ["1.5rem", { lineHeight: "1.9rem" }],
      },
      fontFamily: {
        sans: ["IBM Plex Sans", "Inter", ...fontFamily.sans],
        display: ["Inter", "Arial", ...fontFamily.sans],
        mono: ["IBM Plex Mono", ...fontFamily.mono],
      },
      borderRadius: { DEFAULT: "6px", md: "8px", lg: "10px", xl: "14px" },
      colors: {
        background: c("background"), foreground: c("foreground"), card: c("card"), border: c("border"),
        muted: { DEFAULT: c("muted"), foreground: c("muted-foreground") },
        primary: { DEFAULT: c("primary"), foreground: c("primary-foreground") },
        destructive: c("destructive"), success: c("success"), warning: c("warning"), ring: c("ring"),
        st: {
          complete: c("st-complete"), terminate: c("st-terminate"), overquota: c("st-overquota"), security: c("st-security"),
          opened: c("st-opened"), progress: c("st-progress"), dropped: c("st-dropped"), unopened: c("st-unopened"),
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
