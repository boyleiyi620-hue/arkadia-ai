/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#0a0a0a', 900: '#141414', 800: '#1f1f1f', 700: '#2a2a2a', 600: '#3a3a3a' }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      keyframes: {
        pulseSoft: { '0%,100%': { opacity: '0.35' }, '50%': { opacity: '1' } },
        float: { '0%,100%': { transform: 'translateY(0px)' }, '50%': { transform: 'translateY(-4px)' } },
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } }
      },
      animation: {
        pulseSoft: 'pulseSoft 1.6s ease-in-out infinite',
        float: 'float 3s ease-in-out infinite',
        fadeUp: 'fadeUp 0.35s ease-out both',
        shimmer: 'shimmer 2s linear infinite'
      }
    },
  },
  plugins: [],
};
