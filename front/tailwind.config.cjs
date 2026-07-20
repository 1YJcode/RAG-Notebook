/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        heading: ['Inter', 'Noto Sans SC', 'PingFang SC', 'SF Pro Display', 'Helvetica Neue', 'sans-serif'],
        body: ['Inter', 'Noto Sans SC', 'PingFang SC', 'SF Pro Display', 'Helvetica Neue', 'sans-serif'],
        mono: ['JetBrains Mono', 'SF Mono', 'Consolas', 'monospace'],
      },
      colors: {
        bg: {
          DEFAULT: '#F6F8FB',
          secondary: '#EEF2F6',
          tertiary: '#E6ECF2',
        },
        card: {
          DEFAULT: '#FFFFFF',
          hover: '#F8FAFC',
        },
        text: {
          DEFAULT: '#17212B',
          secondary: '#52606D',
          tertiary: '#7C8794',
          placeholder: '#A7B0BA',
        },
        border: {
          DEFAULT: '#DCE3EA',
          light: '#E8EDF2',
        },
        divider: '#E5EAF0',
        accent: {
          DEFAULT: '#2563EB',
          bg: '#EAF1FF',
        },
        success: {
          DEFAULT: '#16803A',
          bg: '#EAF7EE',
        },
        danger: {
          DEFAULT: '#C2410C',
          bg: '#FFF1EB',
        },
        warning: {
          DEFAULT: '#B7791F',
          bg: '#FFF7E6',
        },
      },
      spacing: {
        'xs': '4px',
        'sm': '8px',
        'md': '16px',
        'lg': '24px',
        'xl': '32px',
        '2xl': '48px',
        '3xl': '64px',
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '12px',
      },
      lineHeight: {
        tight: '1.3',
        normal: '1.6',
        loose: '1.8',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
