import { envValidationSchema } from './env.validation.js';

const base = {
  CORS_ORIGIN: 'http://localhost:5173',
  JWT_SECRET: 'test-jwt-secret-with-at-least-32-characters',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'test-admin-password',
};
const parts = { DB_HOST: 'localhost', DB_USER: 'pos', DB_PASS: 'secret', DB_NAME: 'pos' };
const errorFor = (env: object) =>
  envValidationSchema.validate({ ...base, ...env }, { allowUnknown: true }).error?.message;

describe('envValidationSchema: database settings', () => {
  it('accepts the DB_* parts', () => {
    expect(errorFor(parts)).toBeUndefined();
  });

  it('accepts DATABASE_URL alone', () => {
    expect(errorFor({ DATABASE_URL: 'postgres://pos:secret@localhost:5433/pos' })).toBeUndefined();
  });

  it('requires every DB_* part when DATABASE_URL is missing', () => {
    expect(errorFor({ ...parts, DB_PASS: undefined })).toContain('DB_PASS');
  });

  it('rejects a non-Postgres DATABASE_URL', () => {
    expect(errorFor({ DATABASE_URL: 'mysql://pos@localhost/pos' })).toContain('DATABASE_URL');
  });
});
