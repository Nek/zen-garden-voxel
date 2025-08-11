import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: '/zen-garden-voxel/',
  plugins: [react()],
})
