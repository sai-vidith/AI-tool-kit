import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the API runs on :5001; in production Express serves dist/ itself.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5001', '/site': 'http://localhost:5001', '/uploads': 'http://localhost:5001' }
  }
})
