import {
  BadRequestException,
  HttpException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';

/** The part of a multer file that the image upload uses. */
export interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export const PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAIN_SIZE = 1024;
const THUMBNAIL_SIZE = 256;
/** Rejects "decompression bombs": a small file that decodes to a huge bitmap. */
const MAX_INPUT_PIXELS = 40_000_000;
/** Formats sharp detects from the file's bytes. The declared type alone can be faked. */
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface ProductImages {
  main: Buffer;
  thumbnail: Buffer;
}

/** `products/12/<uuid>.webp` → `products/12/<uuid>-thumb.webp` */
export const thumbnailKey = (imageKey: string): string =>
  imageKey.replace(/\.webp$/, '-thumb.webp');

/**
 * Checks an upload and converts it to WebP: a main image and a thumbnail, each fitted inside a
 * square (1024 / 256 px), never enlarged, rotated upright from EXIF. sharp drops the EXIF data
 * (camera, GPS) from the output.
 * 400 when the file is missing, 415 when it isn't a real JPEG, PNG or WebP image.
 */
export async function toProductImages(
  file: UploadedImage | undefined,
): Promise<ProductImages> {
  if (!file) throw new BadRequestException('file is required');
  if (!PRODUCT_IMAGE_TYPES.includes(file.mimetype)) {
    throw new UnsupportedMediaTypeException(
      `Only JPEG, PNG or WebP images are allowed, not ${file.mimetype}`,
    );
  }

  try {
    const options = { limitInputPixels: MAX_INPUT_PIXELS };
    const { format } = await sharp(file.buffer, options).metadata();
    if (!format || !ALLOWED_FORMATS.has(format)) {
      throw new UnsupportedMediaTypeException(
        `The file content is ${format ?? 'unknown'}, not a JPEG, PNG or WebP image`,
      );
    }
    const upright = sharp(file.buffer, options).rotate();
    const fit = (size: number, quality: number) =>
      upright
        .clone()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
    const [main, thumbnail] = await Promise.all([
      fit(MAIN_SIZE, 80),
      fit(THUMBNAIL_SIZE, 70),
    ]);
    return { main, thumbnail };
  } catch (error) {
    if (error instanceof HttpException) throw error;
    // sharp couldn't decode it: corrupt, truncated, or too many pixels.
    throw new UnsupportedMediaTypeException(
      'The file is not a valid JPEG, PNG or WebP image',
    );
  }
}
