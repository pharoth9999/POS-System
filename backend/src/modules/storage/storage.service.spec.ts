import {
  DeleteObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { StorageService } from './storage.service.js';

describe('StorageService', () => {
  const send = vi.fn();
  const destroy = vi.fn();
  const s3 = { send, destroy } as unknown as S3Client;
  const config = {
    get: () => ({
      bucket: 'pos-products',
      publicUrl: 'https://img.example.com',
    }),
  } as unknown as ConfigService<AppConfig, true>;
  let storage: StorageService;

  beforeEach(() => {
    send.mockReset().mockResolvedValue({});
    storage = new StorageService(s3, config);
  });

  it('uploads with the bucket, key, content type and a long cache', async () => {
    const body = Buffer.from('image');
    await storage.upload('products/1/a.webp', body, 'image/webp');

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0]![0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'pos-products',
      Key: 'products/1/a.webp',
      Body: body,
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });

  it('deletes by bucket and key', async () => {
    await storage.delete('products/1/a.webp');

    const command = send.mock.calls[0]![0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'pos-products',
      Key: 'products/1/a.webp',
    });
  });

  it('passes S3 errors through', async () => {
    send.mockRejectedValueOnce(new Error('AccessDenied'));
    await expect(storage.delete('products/1/a.webp')).rejects.toThrow(
      'AccessDenied',
    );
  });

  it('builds the public URL from S3_PUBLIC_URL and encodes each path part', () => {
    expect(storage.getPublicUrl('products/12/a b.webp')).toBe(
      'https://img.example.com/products/12/a%20b.webp',
    );
  });

  it('closes the client on shutdown', () => {
    storage.onModuleDestroy();
    expect(destroy).toHaveBeenCalled();
  });
});
