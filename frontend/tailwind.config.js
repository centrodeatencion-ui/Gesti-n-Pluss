/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f4f9ec",
          100: "#e5f1d1",
          200: "#cce3a8",
          500: "#8bc53f",
          600: "#72a930",
          700: "#588226",
          800: "#3f3f3f",
        },
      },
    },
  },
  plugins: [],
};
