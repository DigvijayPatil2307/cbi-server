import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const legacyPattern = /^\d{1,10}:\d+(?:\.\d+)?:\d+(?:\.\d+)?:[a-f0-9]{64}$/;
export const quotePattern = /^(?:q1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{1,90}\.[A-Za-z0-9_-]{22}|\d{1,10}:\d+(?:\.\d+)?:\d+(?:\.\d+)?:[a-f0-9]{64})$/;
const key = (secret: string) => createHash('sha256').update('sale-quote-encryption:' + secret).digest();

export function salesQuote(secret: string, product: { id: number; referenceRate: { toString(): string }; gstPercent: { toString(): string } }) {
  const value = [product.id, product.referenceRate.toString(), product.gstPercent.toString()].join(':');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return 'q1.' + [iv, encrypted, cipher.getAuthTag()].map((part) => part.toString('base64url')).join('.');
}

export function readQuote(secret: string, quote: string, productId: number) {
  try {
    let fields: string[];
    if (legacyPattern.test(quote)) {
      const [id, reference, gst, signature] = quote.split(':');
      const expected = createHmac('sha256', secret).update('sale-quote:' + [id, reference, gst].join(':')).digest();
      if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new Error();
      fields = [id, reference, gst];
    } else {
      const [, iv, encrypted, tag] = quote.split('.').map((part) => Buffer.from(part, 'base64url'));
      const decipher = createDecipheriv('aes-256-gcm', key(secret), iv, { authTagLength: 16 });
      decipher.setAuthTag(tag);
      fields = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8').split(':');
    }
    const [id, reference, gst] = fields;
    if (Number(id) !== productId || !reference || !gst) throw new Error();
    return { reference, gst };
  } catch {
    throw new BadRequestException('A product price snapshot is invalid. Remove that line and add the product again.');
  }
}
