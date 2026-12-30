import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          900: "#0F265C",
          800: "#16377E",
          700: "#1E469C",
        },
        royal: {
          600: "#2557D6",
          500: "#3B6CE6",
          50: "#EFF4FF",
        },
        surface: "#F2F5FA",
        up: "#DC2626",
        down: "#2563EB",
        mint: "#0D9488",
      },
    },
  },
  plugins: [],
};

export default config;
