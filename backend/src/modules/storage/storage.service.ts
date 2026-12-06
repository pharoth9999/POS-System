import {
  DeleteObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { S3_CLIENT } from './storage.constants.js';

/**
 * Stores files in the S3 bucket and builds their public URLs.
 * Keys are relative paths like `products/12/<uuid>.webp`, never URLs.
 */
@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly bucket: string;
  private readonly publicUrl: string;

  constructor(
    @Inject(S3_CLIENT) private readonly s3: S3Client,
    config: ConfigService<AppConfig, true>,
  ) {
    const s3Config = config.get('s3', { infer: true });
    this.bucket = s3Config.bucket;
    this.publicUrl = s3Config.publicUrl;
  }

  /**
   * Writes the object, replacing any object with the same key. Callers use new
   * (uuid) keys, so the object never changes and can be cached for a year.
   */
  async upload(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  /** Deletes the object. Deleting a key that doesn't exist also succeeds (S3 behaviour). */
  async delete(key: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  /** Public URL from S3_PUBLIC_URL. It never contains credentials or a signature. */
  getPublicUrl(key: string): string {
    const path = key.split('/').map(encodeURIComponent).join('/');
    return `${this.publicUrl}/${path}`;
  }

  onModuleDestroy(): void {
    this.s3.destroy();
  }
}
