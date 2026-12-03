import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  base: '/',
  plugins: [svelte()],
  build: { target: 'es2022', sourcemap: true },
  // Vite can't run Cloudflare Pages Functions; in dev, /api (the MusicBrainz search
  // proxy, read-only) goes to the live site's.
  server: { proxy: { '/api': { target: 'https://wrapped-together.pages.dev', changeOrigin: true } } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
