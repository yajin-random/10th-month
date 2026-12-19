import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Works on Vercel, previews, and deployments hosted below a subpath.
  base: './',
});
