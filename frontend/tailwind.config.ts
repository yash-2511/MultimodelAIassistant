import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        panel: {
          50: '#f7f9fc',
          100: '#eef2f8',
          200: '#dbe4f2',
          900: '#0f172a'
        }
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(148,163,184,0.12), 0 12px 36px rgba(15,23,42,0.12)'
      }
    }
  },
  plugins: []
};

export default config;
