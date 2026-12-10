import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { localAdminPlugin } from './src/admin/localAdminPlugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), localAdminPlugin()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'functions/**/*.test.ts'],
  },
});
