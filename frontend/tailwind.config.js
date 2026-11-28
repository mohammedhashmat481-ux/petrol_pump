/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        navy: {
          DEFAULT: '#193653',
          50: '#eef3f8',
          100: '#d5e1ed',
          200: '#abc3db',
          300: '#7aa0c4',
          400: '#4f7ca8',
          500: '#315B80',
          600: '#274b6b',
          700: '#193653',
          800: '#132a42',
          900: '#0d1d2e',
        },
        primary: {
          50: '#eef3f8',
          100: '#d5e1ed',
          500: '#315B80',
          600: '#193653',
          700: '#132a42',
        },
        petrol: {
          50: '#ecfdf5',
          100: '#d1fae5',
          500: '#16865B',
          600: '#16865B',
          700: '#116b48',
        },
        diesel: {
          50: '#fefce8',
          100: '#fef3c7',
          500: '#C18428',
          600: '#C18428',
          700: '#9a681e',
        },
        surface: {
          bg: '#F5F7FA',
          card: '#FFFFFF',
          border: '#E3E8EF',
          ink: '#243447',
          muted: '#718096',
        }
      }
    },
  },
  plugins: [],
}
