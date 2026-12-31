import type { z } from 'zod';
import { HttpError } from '../../helpers/HttpError';

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
  return parsed.data;
}

export function parseItemId(raw: unknown): number {
  if (typeof raw === 'string' && /^[1-9]\d*$/.test(raw)) return Number(raw);
  throw new HttpError(400, 'id が不正です');
}
