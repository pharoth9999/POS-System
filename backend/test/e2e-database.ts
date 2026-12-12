/**
 * The e2e tests run against their own database, never the development one.
 *
 * Its name is the development database's name + "_e2e" (`pos` → `pos_e2e`,
 * `pos_ci` → `pos_ci_e2e` in CI), on the same Postgres server.
 * `vitest.config.e2e.ts` passes these variables to the test workers, and
 * `e2e-global-setup.ts` recreates the database before each run.
 */
try {
  process.loadEnvFile('.env');
} catch {
  // No .env (CI): the variables are already in the environment.
}

const SAFE_NAME = /^[A-Za-z0-9_]+$/;

export interface E2eDatabase {
  /** The development database (left untouched). */
  devName: string;
  /** The e2e database, dropped and recreated on every run. */
  name: string;
  /** Overrides for the app, the TypeORM CLI and the seed. */
  env: Record<string, string>;
}

export function e2eDatabase(): E2eDatabase {
  const url = process.env.DATABASE_URL
    ? new URL(process.env.DATABASE_URL)
    : undefined;
  const devName = url
    ? decodeURIComponent(url.pathname.slice(1))
    : (process.env.DB_NAME ?? '');
  if (!SAFE_NAME.test(devName)) {
    throw new Error(
      `e2e: can't derive a test database name from "${devName}" (see .env.example).`,
    );
  }
  const name = `${devName}_e2e`;

  // NBC_RATE_SYNC=false: tests must not fetch the real exchange rate (the NBC e2e test stubs fetch).
  const env: Record<string, string> = { DB_NAME: name, NBC_RATE_SYNC: 'false' };
  if (url) {
    url.pathname = `/${name}`;
    env.DATABASE_URL = url.toString();
  }
  return { devName, name, env };
}
