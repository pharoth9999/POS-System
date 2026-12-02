import { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { S3_CLIENT } from './storage.constants.js';
import { StorageService } from './storage.service.js';

/**
 * Object storage through the S3 API: MinIO locally, Cloudflare R2 in production.
 * Only the S3_* env vars differ between them.
 */
@Module({
  providers: [
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const s3 = config.get('s3', { infer: true });
        return new S3Client({
          endpoint: s3.endpoint,
          region: s3.region,
          forcePathStyle: s3.forcePathStyle,
          credentials: {
            accessKeyId: s3.accessKeyId,
            secretAccessKey: s3.secretAccessKey,
          },
          // Newer SDKs add CRC checksums to every request by default. Not every
          // S3-compatible store accepts them, so only send them when an API needs one.
          requestChecksumCalculation: 'WHEN_REQUIRED',
          responseChecksumValidation: 'WHEN_REQUIRED',
        });
      },
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
