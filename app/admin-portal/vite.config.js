import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
	plugins: [react()],
	base: '/adminportal/',
	build: {
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (!id.includes('node_modules')) return;
					if (id.includes('/react/') || id.includes('/react-dom/')) return 'react-vendor';
					if (id.includes('/antd/') || id.includes('/@ant-design/')) return 'antd-vendor';
				}
			}
		}
	},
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
