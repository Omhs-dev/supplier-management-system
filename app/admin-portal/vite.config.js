import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
	plugins: [react()],
    base: '/adminportal/',
	server: {
		proxy: {
			'/odata': {
				target: 'http://localhost:4004',
				changeOrigin: true,
				secure: false
			},
			'/export-suppliers': {
				target: 'http://localhost:4004',
				changeOrigin: true,
				secure: false
			},
			'/import-suppliers': {
				target: 'http://localhost:4004',
				changeOrigin: true,
				secure: false
			}
		}
	}
})
