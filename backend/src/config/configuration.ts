/**
 * Typed, namespaced view of the environment. Read it with
 * `configService.get('db', { infer: true })` etc.
 */
export interface AppConfig {
  nodeEnv: string;
  port: number;
  /** Exact origins allowed by CORS, from comma-separated CORS_ORIGIN. */
  corsOrigins: string[];
  jwt: { secret: string; expiresIn: string };
  cookieSecure: boolean;
  db: {
    /** DATABASE_URL. When set, it wins over the DB_* fields below. */
    url?: string;
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
  };
  telegram: {
    botToken: string;
    chatId: string;
    topics: {
      invoice: number | null;
      stockAlert: number | null;
      transfer: number | null;
    };
  };
  /** Daily USD→KHR rate from the National Bank of Cambodia (via Frankfurter). */
  nbcRate: { enabled: boolean; url: string };
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    /** No trailing slash. */
    publicUrl: string;
    forcePathStyle: boolean;
  };
}

export const parseOrigins = (value: string): string[] =>
  value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN!),
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  },
  cookieSecure:
    process.env.COOKIE_SECURE === 'true' ||
    process.env.NODE_ENV === 'production',
  db: {
    url: process.env.DATABASE_URL || undefined,
    host: process.env.DB_HOST!,
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER!,
    password: process.env.DB_PASS!,
    database: process.env.DB_NAME!,
  },
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
    chatId: process.env.TELEGRAM_CHAT_ID ?? '',
    /** message_thread_id per topic; null = the group's General topic. */
    topics: {
      invoice: topicId(process.env.TELEGRAM_TOPIC_INVOICE),
      stockAlert: topicId(process.env.TELEGRAM_TOPIC_STOCK_ALERT),
      transfer: topicId(process.env.TELEGRAM_TOPIC_TRANSFER),
    },
  },
  nbcRate: {
    enabled: process.env.NBC_RATE_SYNC !== 'false',
    url:
      process.env.NBC_RATE_URL ||
      'https://api.frankfurter.dev/v2/rates?base=USD&quotes=KHR&providers=nbc',
  },
  s3: {
    endpoint: process.env.S3_ENDPOINT!,
    region: process.env.S3_REGION!,
    bucket: process.env.S3_BUCKET!,
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    publicUrl: (process.env.S3_PUBLIC_URL ?? '').replace(/\/+$/, ''),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  },
});

/** "5" → 5; empty → null. Joi has already checked it's a positive integer. */
function topicId(value: string | undefined): number | null {
  return value ? Number.parseInt(value, 10) : null;
}
