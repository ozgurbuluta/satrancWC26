import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Most tests are about the match, which has an address of its own since the page opens on the event.
    environmentOptions: { jsdom: { url: 'http://localhost:3000/?tour=qfkdt8mn' } },
    restoreMocks: true,
  },
});
