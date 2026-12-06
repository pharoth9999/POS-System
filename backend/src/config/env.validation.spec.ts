import { envValidationSchema } from './env.validation.js';

const base = {
  CORS_ORIGIN: 'http://localhost:5173',
  JWT_SECRET: 'test-jwt-secret-with-at-least-32-characters',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'test-admin-password',
};
const s3 = {
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'pos-products',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
  S3_PUBLIC_URL: 'http://localhost:9000/pos-products',
  S3_FORCE_PATH_STYLE: 'true',
};
const parts = {
  DB_HOST: 'localhost',
  DB_USER: 'pos',
  DB_PASS: 'secret',
  DB_NAME: 'pos',
};
const errorFor = (env: object) =>
  envValidationSchema.validate(
    { ...base, ...s3, ...env },
    { allowUnknown: true },
  ).error?.message;

describe('envValidationSchema: database settings', () => {
  it('accepts the DB_* parts', () => {
    expect(errorFor(parts)).toBeUndefined();
  });

  it('accepts DATABASE_URL alone', () => {
    expect(
      errorFor({ DATABASE_URL: 'postgres://pos:secret@localhost:5433/pos' }),
    ).toBeUndefined();
  });

  it('requires every DB_* part when DATABASE_URL is missing', () => {
    expect(errorFor({ ...parts, DB_PASS: undefined })).toContain('DB_PASS');
  });

  it('rejects a non-Postgres DATABASE_URL', () => {
    expect(errorFor({ DATABASE_URL: 'mysql://pos@localhost/pos' })).toContain(
      'DATABASE_URL',
    );
  });
});

describe('envValidationSchema: S3 storage', () => {
  it.each(Object.keys(s3))('fails fast when %s is missing', (name) => {
    expect(errorFor({ ...parts, [name]: undefined })).toContain(name);
  });

  it('rejects an S3_PUBLIC_URL that is not http(s)', () => {
    expect(errorFor({ ...parts, S3_PUBLIC_URL: 'pos-products' })).toContain(
      'S3_PUBLIC_URL',
    );
  });
});

describe('envValidationSchema: Telegram', () => {
  it('accepts no Telegram settings at all (nothing is sent)', () => {
    expect(errorFor(parts)).toBeUndefined();
  });

  it('accepts topic ids, and empty ones (General topic)', () => {
    expect(
      errorFor({
        ...parts,
        TELEGRAM_TOPIC_INVOICE: '2',
        TELEGRAM_TOPIC_STOCK_ALERT: '',
        TELEGRAM_TOPIC_TRANSFER: '4',
      }),
    ).toBeUndefined();
  });

  it('rejects a topic id that is not a positive whole number', () => {
    expect(
      errorFor({ ...parts, TELEGRAM_TOPIC_TRANSFER: 'transfer' }),
    ).toContain('TELEGRAM_TOPIC_TRANSFER');
    expect(errorFor({ ...parts, TELEGRAM_TOPIC_INVOICE: '0' })).toContain(
      'TELEGRAM_TOPIC_INVOICE',
    );
  });
});
