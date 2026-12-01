import { defineConfig } from 'vitest/config';

// Отдельный конфиг: обычный pnpm test не должен требовать Docker.
export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.ts'],
    globalSetup: ['tests/db/global-setup.ts'],
    testTimeout: 30_000,
  },
});
