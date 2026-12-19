import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // First synth loads aws-cdk-lib cold, which can take ~10 s on a laptop.
    testTimeout: 30_000,
  },
});
