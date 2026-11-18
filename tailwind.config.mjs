/** @type {import('tailwindcss').Config} */
const config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    screens: {
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
    },
    extend: {
      colors: {
        primary: {
          DEFAULT: "#0F766E", // Teal 700
          hover: "#115E59",   // Teal 800
          foreground: "#FFFFFF",
          50: "#F0FDFA",
          100: "#CCFBF1",
          200: "#99F6E4",
          300: "#5EEAD4",
          400: "#2DD4BF",
          500: "#14B8A6",
          600: "#0D9488",
          700: "#0F766E",
          800: "#115E59",
          900: "#134E4A",
        },
        background: "#FFFFFF",
        surface: "#F8FAFC", // Slate 50
        card: {
          DEFAULT: "#FFFFFF",
          foreground: "#0F172A",
        },
        foreground: "#0F172A", // Slate 900
        muted: {
          DEFAULT: "#F1F5F9",
          foreground: "#475569", // Slate 600
        },
        border: "#E2E8F0", // Slate 200
        ring: "#0D9488",   // Teal 600
        destructive: {
          DEFAULT: "#E11D48", // Rose 600
          hover: "#BE123C",   // Rose 700
          foreground: "#FFFFFF",
          50: "#FFF1F2",
          100: "#FFE4E6",
          200: "#FECDD3",
          300: "#FDA4AF",
          400: "#FB7185",
          500: "#F43F5E",
          600: "#E11D48",
          700: "#BE123C",
          800: "#9F1239",
          900: "#881337",
        },
        lifecycle: {
          filed: {
            bg: "#F1F5F9",
            fg: "#334155",
            solid: "#64748B",
            border: "#CBD5E1",
          },
          triaged: {
            bg: "#FEF3C7",
            fg: "#92400E",
            solid: "#F59E0B",
            border: "#FCD34D",
          },
          assigned: {
            bg: "#DBEAFE",
            fg: "#1E40AF",
            solid: "#2563EB",
            border: "#93C5FD",
          },
          in_progress: {
            bg: "#E0E7FF",
            fg: "#3730A3",
            solid: "#4F46E5",
            border: "#A5B4FC",
          },
          resolved: {
            bg: "#D1FAE5",
            fg: "#065F46",
            solid: "#059669",
            border: "#6EE7B7",
          },
          overdue: {
            bg: "#FFE4E6",
            fg: "#9F1239",
            solid: "#E11D48",
            border: "#FDA4AF",
          },
        },
      },
      borderRadius: {
        sm: "6px",
        md: "8px",
        lg: "12px",
        full: "9999px",
      },
      boxShadow: {
        "elevation-0": "none",
        "elevation-1": "0 1px 2px rgb(15 23 42 / 0.06)",
        "elevation-2": "0 4px 12px rgb(15 23 42 / 0.10)",
        "elevation-3": "0 12px 32px rgb(15 23 42 / 0.16)",
      },
      maxWidth: {
        container: "1200px",
      },
    },
  },
  plugins: [],
};

export default config;
