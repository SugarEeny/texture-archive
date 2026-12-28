// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from './HttpError';

describe('HttpError', () => {
  it('status と message を保持する', () => {
    const err = new HttpError(404, 'Not found');
    expect(err.status).toBe(404);
    expect(err.message).toBe('Not found');
  });

  it('extra フィールドを保持する', () => {
    const err = new HttpError(409, '使用中', { usageCount: 3 });
    expect(err.extra).toEqual({ usageCount: 3 });
  });

  it('extra を省略した場合は undefined', () => {
    const err = new HttpError(400, 'Bad request');
    expect(err.extra).toBeUndefined();
  });

  it('instanceof Error が成立する', () => {
    const err = new HttpError(500, 'error');
    expect(err).toBeInstanceOf(Error);
  });

  it('instanceof HttpError が成立する', () => {
    const err = new HttpError(400, 'error');
    expect(err).toBeInstanceOf(HttpError);
  });

  it('name が HttpError である', () => {
    const err = new HttpError(422, 'error');
    expect(err.name).toBe('HttpError');
  });
});
