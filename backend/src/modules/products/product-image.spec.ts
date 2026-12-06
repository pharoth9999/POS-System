import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';
import { thumbnailKey, toProductImages } from './product-image.js';

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#123456' } })
    .png()
    .toBuffer();
const file = (buffer: Buffer, mimetype = 'image/png') => ({
  buffer,
  mimetype,
  size: buffer.length,
});

describe('toProductImages', () => {
  it('makes a 1024px main image and a 256px thumbnail, both WebP', async () => {
    const { main, thumbnail } = await toProductImages(
      file(await png(1600, 2000)),
    );

    expect(await sharp(main).metadata()).toMatchObject({
      format: 'webp',
      width: 819,
      height: 1024,
    });
    expect(await sharp(thumbnail).metadata()).toMatchObject({
      format: 'webp',
      width: 205,
      height: 256,
    });
  });

  it('requires a file', async () => {
    await expect(toProductImages(undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a declared type that is not allowed', async () => {
    await expect(
      toProductImages(file(await png(5, 5), 'image/gif')),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects content that is not an image, even with an allowed type', async () => {
    await expect(
      toProductImages(file(Buffer.from('<svg/>'), 'image/png')),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects an allowed type whose content is another format', async () => {
    const gif = await sharp({
      create: { width: 5, height: 5, channels: 3, background: '#000' },
    })
      .gif()
      .toBuffer();
    await expect(toProductImages(file(gif, 'image/jpeg'))).rejects.toThrow(
      'not a JPEG, PNG or WebP',
    );
  });
});

describe('thumbnailKey', () => {
  it('adds -thumb before the extension', () => {
    expect(thumbnailKey('products/12/abc.webp')).toBe(
      'products/12/abc-thumb.webp',
    );
  });
});
