import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so assets load from the GitHub Pages sub-path (/<repo>/).
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
