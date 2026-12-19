import { defineConfig } from 'vitest/config';

// One `npm test` runs every workspace's tests; each workspace can also run its own.
export default defineConfig({
  test: {
    projects: [
      'packages/core',
      'packages/contracts',
      'packages/data',
      'services/functions',
      'infra',
      'apps/web',
    ],
  },
});
