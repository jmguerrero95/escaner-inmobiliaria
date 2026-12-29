import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        obsidian: {
          950: '#090A0D',
          900: '#101218',
          850: '#14171F',
          800: '#1B1F2A',
          700: '#262B38',
          600: '#353C4E',
        },
        champagne: {
          300: '#F0DAB6',
          400: '#E5C591',
          500: '#D4AF7A',
          600: '#B8925A',
        },
      },
      boxShadow: {
        architectural: '0 24px 60px -20px rgba(0, 0, 0, 0.75)',
        glass: '0 12px 40px -12px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
};

export default config;
