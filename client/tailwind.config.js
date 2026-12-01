/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        backrooms: {
          bg: '#090908',
          panel: '#12120f',
          amber: '#c8a84b',
          yellow: '#d7be69',
          rust: '#8c3b2b',
          blood: '#9e1c1c',
          text: '#e8e2d0',
          muted: '#8c8675',
        },
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
