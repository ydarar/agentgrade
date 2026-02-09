import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: "var(--bg-primary)",
          surface: "var(--bg-surface)",
          elevated: "var(--bg-elevated)",
          recessed: "var(--bg-recessed)"
        },
        border: {
          subtle: "var(--border-subtle)",
          focus: "var(--border-focus)"
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)"
        },
        grade: {
          a: "var(--grade-a)",
          b: "var(--grade-b)",
          c: "var(--grade-c)",
          d: "var(--grade-d)",
          f: "var(--grade-f)"
        },
        signal: {
          waste: "var(--signal-waste)",
          error: "var(--signal-error)",
          sensitive: "var(--signal-sensitive)",
          ok: "var(--signal-ok)"
        }
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "Satoshi", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      },
      maxWidth: {
        content: "1200px"
      },
      borderRadius: {
        xs: "2px",
        sm: "4px",
        md: "6px"
      },
      boxShadow: {
        tooltip: "0 4px 24px rgba(0, 0, 0, 0.5)",
        card: "0 12px 40px rgba(0, 0, 0, 0.35)",
        glow: "0 0 0 1px rgba(255, 255, 255, 0.04), 0 8px 24px rgba(0, 0, 0, 0.45)",
        glowAccent: "0 0 24px rgba(93, 199, 255, 0.25)"
      },
      backgroundImage: {
        panel: "linear-gradient(180deg, rgba(255, 255, 255, 0.02), rgba(255, 255, 255, 0))"
      },
      transitionTimingFunction: {
        orient: "cubic-bezier(0.16, 1, 0.3, 1)",
        bars: "cubic-bezier(0.33, 1, 0.68, 1)"
      }
    }
  },
  plugins: []
};

export default config;
