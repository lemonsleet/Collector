/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "media",
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        sunken: "rgb(var(--c-sunken) / <alpha-value>)",
        overlay: "var(--c-overlay)",
        ink: {
          DEFAULT: "rgb(var(--c-ink) / <alpha-value>)",
          muted: "rgb(var(--c-ink-muted) / <alpha-value>)",
          subtle: "rgb(var(--c-ink-subtle) / <alpha-value>)",
          disabled: "rgb(var(--c-ink-disabled) / <alpha-value>)",
          inverse: "rgb(var(--c-ink-inverse) / <alpha-value>)",
        },
        line: {
          DEFAULT: "rgb(var(--c-line) / <alpha-value>)",
          strong: "rgb(var(--c-line-strong) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--c-accent) / <alpha-value>)",
          pressed: "rgb(var(--c-accent-pressed) / <alpha-value>)",
          soft: "rgb(var(--c-accent-soft) / <alpha-value>)",
          inverse: "rgb(var(--c-accent-inverse) / <alpha-value>)",
        },
        danger: { DEFAULT: "rgb(var(--c-danger) / <alpha-value>)", soft: "rgb(var(--c-danger-soft) / <alpha-value>)" },
        success: { DEFAULT: "rgb(var(--c-success) / <alpha-value>)", soft: "rgb(var(--c-success-soft) / <alpha-value>)" },
        warn: { DEFAULT: "rgb(var(--c-warn) / <alpha-value>)", soft: "rgb(var(--c-warn-soft) / <alpha-value>)" },
      },
      fontSize: {
        display: ["28px", { lineHeight: "36px", fontWeight: "600" }],
        title: ["22px", { lineHeight: "30px", fontWeight: "600" }],
        heading: ["17px", { lineHeight: "24px", fontWeight: "600" }],
        body: ["16px", { lineHeight: "24px" }],
        label: ["16px", { lineHeight: "22px", fontWeight: "500" }],
        meta: ["13px", { lineHeight: "18px" }],
        caption: ["12px", { lineHeight: "16px", fontWeight: "500" }],
      },
      borderRadius: { xs: "4px", sm: "6px", md: "8px", lg: "12px", xl: "16px" },
      spacing: { touch: "44px", fab: "56px" },
    },
  },
};
