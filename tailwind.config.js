/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f4f1ec",
        muted: "#c9c3b8",
        gold: "#ffc873",
      },
      fontFamily: {
        sans: ["var(--font-text)", "sans-serif"],
      },
      screens: {
        // Same limit as in world/path.ts: from here on text and picture stand side by side.
        wide: { raw: "(min-aspect-ratio: 9/10)" },
        // A phone on its side.
        short: { raw: "(min-aspect-ratio: 9/10) and (max-height: 520px)" },
        touch: { raw: "(hover: none)" },
      },
    },
  },
  plugins: [],
};
