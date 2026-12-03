const plugin = require('tailwindcss/plugin');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/features/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // CTQ Audit brand colors, taken from the Q logo: navy ring (navy-700) and gold tail (gold-500).
        // The inspector header / bottom nav use the same two values (#0E2947, #F5A623).
        // navy-N replaces Tailwind's blue-N one for one in the admin and dashboard screens.
        navy: {
          DEFAULT: '#0E2947',
          50:  '#F2F6FB',
          100: '#E1EAF4',
          200: '#C3D3E8',
          300: '#93AECF',
          400: '#5C80AE',
          500: '#34608F',
          600: '#1A3A60',
          700: '#0E2947',
          800: '#0B2038',
          900: '#091E35',
          950: '#06152A',
        },
        gold: {
          DEFAULT: '#F5A623',
          50:  '#FFF8EB',
          100: '#FDEDC9',
          200: '#FBDA92',
          300: '#F9C45C',
          400: '#F7B33A',
          500: '#F5A623',
          600: '#D98E0B',
          700: '#B47109',
          800: '#8F590B',
          900: '#764A0E',
        },
        // Existing primary-* classes now follow the brand navy
        primary: {
          50:  '#F2F6FB',
          100: '#E1EAF4',
          200: '#C3D3E8',
          300: '#93AECF',
          400: '#5C80AE',
          500: '#34608F',
          600: '#1A3A60',
          700: '#0E2947',
          800: '#0B2038',
          900: '#091E35',
        },
        success: '#16a34a',
        warning: '#d97706',
        danger: '#dc2626',
        cap:     '#7c3aed',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [
    // fit: dashboards on a phone or tablet held sideways fill exactly one screen (LandscapeFit sets the class)
    plugin(({ addVariant }) => addVariant('fit', '.fit-screen &')),
  ],
};
