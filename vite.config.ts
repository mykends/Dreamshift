import { defineConfig } from 'vite';

// base './' so the build works from itch.io's iframe subpath.
export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 }, // Phaser alone is ~1.2 MB
});
