import { defineConfig } from 'vitest/config';
import { e2eDatabase } from './test/e2e-database.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    // The outbox worker suite drains the shared database queue, including sales and transfers.
    fileParallelism: false,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // A separate database (`<DB_NAME>_e2e`), rebuilt before every run, so test
    // data never lands in the development database. See test/e2e-database.ts.
    globalSetup: ['./test/e2e-global-setup.ts'],
    env: e2eDatabase().env,
  },
});
