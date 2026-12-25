/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17253b",
        paper: "#f8f6f1",
        coral: "#e5755d",
        muted: "#778397",
      },
    },
  },
  plugins: [],
};
