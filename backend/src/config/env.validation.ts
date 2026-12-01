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

  TELEGRAM_BOT_TOKEN: Joi.string().allow('').default(''),
  TELEGRAM_CHAT_ID: Joi.string().allow('').default(''),
})
  // Each DB_* part is required unless DATABASE_URL is set.
  .or('DATABASE_URL', 'DB_HOST')
  .or('DATABASE_URL', 'DB_USER')
  .or('DATABASE_URL', 'DB_PASS')
  .or('DATABASE_URL', 'DB_NAME');
