import type { Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

const c = (v: string) => `hsl(var(--${v}) / <alpha-value>)`;

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Slightly smaller type scale than Tailwind defaults
      fontSize: {
        xs: ["0.6875rem", { lineHeight: "1rem" }],
        sm: ["0.8125rem", { lineHeight: "1.25rem" }],
        base: ["0.90625rem", { lineHeight: "1.4rem" }],
        lg: ["1.0625rem", { lineHeight: "1.5rem" }],
        xl: ["1.1875rem", { lineHeight: "1.65rem" }],
        "2xl": ["1.4rem", { lineHeight: "1.8rem" }],
      },
      fontFamily: {
        sans: ["IBM Plex Sans", "Inter", ...fontFamily.sans],
        display: ["Cormorant Garamond", "Playfair Display", "Georgia", "serif"],
        mono: ["IBM Plex Mono", ...fontFamily.mono],
      },
      borderRadius: { DEFAULT: "4px", md: "4px", lg: "6px", xl: "8px" },
      colors: {
        background: c("background"), foreground: c("foreground"), card: c("card"), border: c("border"),
        chrome: { DEFAULT: c("chrome"), foreground: c("chrome-foreground"), border: c("chrome-border"), muted: c("chrome-muted") },
        muted: { DEFAULT: c("muted"), foreground: c("muted-foreground") },
        primary: { DEFAULT: c("primary"), foreground: c("primary-foreground") },
        gold: c("gold"),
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
