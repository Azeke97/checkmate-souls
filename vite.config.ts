import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // host: true — the dev server is reachable from a phone on the same network
  server: { port: 5173, host: true },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
