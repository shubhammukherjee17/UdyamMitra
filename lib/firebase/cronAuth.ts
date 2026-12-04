import { createHash, timingSafeEqual } from 'node:crypto';
import { SaleError } from '@/lib/sales/server';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function requireCronSecret(request: Request, unavailable: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) throw new SaleError(503, unavailable);
  if (!timingSafeEqual(digest(request.headers.get('Authorization') ?? ''), digest(`Bearer ${secret}`))) {
    throw new SaleError(401, 'Unauthorized schedule runner.');
  }
}
