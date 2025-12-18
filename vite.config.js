import { defineConfig } from 'vite'
import { resolve } from 'path'
import htmlInject from 'vite-plugin-html-inject'

export default defineConfig({
    root: 'src',
    publicDir: '../public',
    build: {
        outDir: '../dist',
        emptyOutDir: true,
    },
    server: {
        port: 3000,
        open: true,
    },
    plugins: [
        htmlInject({
            inject: {
                data: {
                    title: 'English IELTS',
                },
            },
        }),
    ],
})
