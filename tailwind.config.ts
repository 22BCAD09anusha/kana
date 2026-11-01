import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // deep espresso/near-black backdrop — lets gold glow instead of purple
        ink: {
          950: '#140D06',
          900: '#1C1206',
          800: '#28190A',
          700: '#3A2410',
        },
        gold: {
          300: '#FCD980',
          400: '#F5B942',
          500: '#E2992A',
          600: '#B87415',
        },
        cream: {
          50: '#FFFAF1',
          100: '#FBF1DE',
        },
        chili: {
          500: '#D6491E',
        },
        charcoal: {
          900: '#231607',
          600: '#5E4F3C',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'ui-serif', 'Georgia', 'serif'],
        body: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        steamRise: {
          '0%': { transform: 'translateY(6px) scaleX(1)', opacity: '0' },
          '15%': { opacity: '0.9' },
          '50%': { transform: 'translateY(-10px) scaleX(1.08)' },
          '100%': { transform: 'translateY(-26px) scaleX(0.9)', opacity: '0' },
        },
        dotPulse: {
          '0%, 80%, 100%': { opacity: '0.25', transform: 'scale(0.85)' },
          '40%': { opacity: '1', transform: 'scale(1)' },
        },
        spinSlow: {
          to: { transform: 'rotate(360deg)' },
        },
        glowPulse: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        kenBurns: {
          '0%': { transform: 'scale(1.06) translate(0, 0)' },
          '100%': { transform: 'scale(1.16) translate(-1%, -1%)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        steam1: 'steamRise 2.6s ease-in-out infinite',
        steam2: 'steamRise 2.6s ease-in-out infinite 0.5s',
        steam3: 'steamRise 2.6s ease-in-out infinite 1s',
        dot1: 'dotPulse 1.4s ease-in-out infinite',
        dot2: 'dotPulse 1.4s ease-in-out infinite 0.2s',
        dot3: 'dotPulse 1.4s ease-in-out infinite 0.4s',
        spinSlow: 'spinSlow 6s linear infinite',
        glowPulse: 'glowPulse 3s ease-in-out infinite',
        kenBurns: 'kenBurns 16s ease-out infinite alternate',
        shimmer: 'shimmer 2.5s linear infinite',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
} satisfies Config
