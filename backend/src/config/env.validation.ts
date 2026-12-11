import Joi from 'joi';
import { parseOrigins } from './configuration.js';

/** scheme://host[:port], nothing after it. */
const ORIGIN_PATTERN = /^https?:\/\/[^\s/?#*]+$/;

/**
 * Validates process.env at startup. The app refuses to boot if a required
 * variable is missing or malformed, so misconfiguration fails fast.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  // Comma-separated exact origins, e.g. "http://localhost:5173,https://pos.example.com".
  // Required, and "*" is rejected: every allowed frontend must be listed.
  CORS_ORIGIN: Joi.string()
    .required()
    .custom((value: string, helpers) => {
      const origins = parseOrigins(value);
      const invalid = origins.filter((origin) => !ORIGIN_PATTERN.test(origin));
      if (origins.length === 0 || invalid.length > 0) {
        return helpers.message({
          custom: `must be comma-separated origins like http://localhost:5173 (wildcards and paths are not allowed); invalid: ${invalid.join(', ') || '(empty)'}`,
        });
      }
      return value;
    }),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('12h'),
  ADMIN_USERNAME: Joi.string().trim().lowercase().min(1).max(50).required(),
  ADMIN_PASSWORD: Joi.string().min(8).required(),
  COOKIE_SECURE: Joi.boolean().default(false),

  // Either DATABASE_URL, or the DB_* parts (also used by infra/docker-compose.yml).
  DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }),
  DB_HOST: Joi.string(),
  DB_PORT: Joi.number().port().default(5432),
  DB_USER: Joi.string(),
  DB_PASS: Joi.string(),
  DB_NAME: Joi.string(),

  // Product images: any S3-compatible store. MinIO locally (infra/docker-compose.yml),
  // Cloudflare R2 in production (see infra/README.md). All required: the app won't boot without them.
  S3_ENDPOINT: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  S3_REGION: Joi.string().required(), // "auto" for R2
  S3_BUCKET: Joi.string().required(),
  S3_ACCESS_KEY_ID: Joi.string().required(),
  S3_SECRET_ACCESS_KEY: Joi.string().required(),
  // Public base URL that serves the bucket's objects, e.g. http://localhost:9000/pos-products
  // or https://pub-xxx.r2.dev. Image URLs in responses are built from it.
  S3_PUBLIC_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // true for MinIO (http://host:9000/bucket/key), false for R2.
  S3_FORCE_PATH_STYLE: Joi.boolean().required(),

  // Daily NBC exchange rate. false turns the automatic update off (e2e tests, offline use).
  NBC_RATE_SYNC: Joi.boolean().default(true),
  NBC_RATE_URL: Joi.string().uri({ scheme: ['http', 'https'] }).allow('').empty(''),

  // All optional: without a token and chat id the outbox fills up and nothing is sent.
  TELEGRAM_BOT_TOKEN: Joi.string().allow('').default(''),
  TELEGRAM_CHAT_ID: Joi.string().allow('').default(''),
  // Forum topic ids (message_thread_id) in the group. Empty = the group's General topic.
  TELEGRAM_TOPIC_INVOICE: Joi.number().integer().min(1).allow('').empty(''),
  TELEGRAM_TOPIC_STOCK_ALERT: Joi.number().integer().min(1).allow('').empty(''),
  TELEGRAM_TOPIC_TRANSFER: Joi.number().integer().min(1).allow('').empty(''),
})
  // Each DB_* part is required unless DATABASE_URL is set.
  .or('DATABASE_URL', 'DB_HOST')
  .or('DATABASE_URL', 'DB_USER')
  .or('DATABASE_URL', 'DB_PASS')
  .or('DATABASE_URL', 'DB_NAME');
