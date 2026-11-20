/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: '#09090b',
        surface: '#111115',
        card: '#16161c',
        border: '#27272f',
        accent: {
          red: '#ef4444',
          orange: '#f97316',
        },
        status: {
          paid: '#22c55e',
          pending: '#f59e0b',
          partial: '#fb923c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1rem',
      },
    },
  },
  plugins: [],
};
