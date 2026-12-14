import { spawnSync } from 'node:child_process';
import { DataSource } from 'typeorm';
import { e2eDatabase } from './e2e-database.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Runs once before the e2e suites: drops and recreates the e2e database,
 * then runs the migrations and the seed on it, so every run starts from the
 * same clean state and test data never lands in the development database.
 */
export default async function setup(): Promise<void> {
  const db = e2eDatabase();
  const url = process.env.DATABASE_URL
    ? new URL(process.env.DATABASE_URL)
    : undefined;
  const host = url?.hostname ?? process.env.DB_HOST ?? 'localhost';

  if (process.env.NODE_ENV === 'production') fail('NODE_ENV is "production".');
  if (!LOCAL_HOSTS.has(host))
    fail(
      `the database host is "${host}"; e2e tests only run on a local database.`,
    );

  // Connect to the development database to drop and create the e2e one
  // (a database can't drop itself).
  const admin = new DataSource({
    type: 'postgres',
    ...(url
      ? { url: url.toString() }
      : {
          host,
          port: Number(process.env.DB_PORT ?? 5432),
          username: process.env.DB_USER,
          password: process.env.DB_PASS,
          database: db.devName,
        }),
  });
  try {
    await admin.initialize();
  } catch (error) {
    fail(
      `can't connect to "${db.devName}" on ${host} (${(error as Error).message}). Try: npm run db:up`,
    );
  }
  try {
    // WITH (FORCE) closes connections left open by an interrupted run.
    await admin.query(`DROP DATABASE IF EXISTS "${db.name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${db.name}"`);
  } finally {
    await admin.destroy();
  }

  run('migration:run', db.env);
  run('seed', db.env);
}

function run(script: string, overrides: Record<string, string>): void {
  const result = spawnSync('npm', ['run', script], {
    env: { ...process.env, ...overrides },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    fail(
      `npm run ${script} failed on the e2e database:\n${result.stdout}\n${result.stderr}`,
    );
  }
}

function fail(message: string): never {
  throw new Error(`e2e database setup refused: ${message}`);
}
