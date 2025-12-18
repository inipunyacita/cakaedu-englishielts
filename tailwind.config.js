/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./src/**/*.{html,js}",
    ],
    theme: {
        extend: {
            colors: {
                primary: '#3D4249',
                secondary: '#CBD2D9',
                accent: '#F2630D',
                muted: '#6F8191',
            },
        },
    },
    plugins: [],
}
