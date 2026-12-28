// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from '../HttpError';
import { RenderedImageError } from './renderedImageError';
import { withRenderedImageHttpError } from './renderedImageHttp';

describe('withRenderedImageHttpError', () => {
  it('RenderedImageError（too-large）を 422 + 日本語文言の HttpError に変換する', async () => {
    await expect(
      withRenderedImageHttpError(() =>
        Promise.reject(new RenderedImageError('too-large', 'internal message'))
      )
    ).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('大きすぎ')
    });
  });

  it('RenderedImageError（no-composite）は PSD 向けの文言になる', async () => {
    await expect(
      withRenderedImageHttpError(() =>
        Promise.reject(new RenderedImageError('no-composite', 'internal message'))
      )
    ).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('PSD')
    });
  });

  it('RenderedImageError（unsupported）は対応形式向けの文言になる', async () => {
    await expect(
      withRenderedImageHttpError(() => Promise.reject(new RenderedImageError('unsupported', 'x')))
    ).rejects.toBeInstanceOf(HttpError);
  });

  it('RenderedImageError（corrupt）は 422 になる', async () => {
    const err = await withRenderedImageHttpError(() =>
      Promise.reject(new RenderedImageError('corrupt', 'x'))
    ).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(422);
  });

  it('RenderedImageError（no-preview）は CLIP 向けの文言になる', async () => {
    await expect(
      withRenderedImageHttpError(() => Promise.reject(new RenderedImageError('no-preview', 'x')))
    ).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('CLIP')
    });
  });

  it('reason ごとに文言が異なる（揺れなく区別できている）', async () => {
    const messages = await Promise.all(
      (['too-large', 'no-composite', 'unsupported', 'corrupt', 'no-preview'] as const).map(
        (reason) =>
          withRenderedImageHttpError(() =>
            Promise.reject(new RenderedImageError(reason, 'x'))
          ).catch((e) => (e as HttpError).message)
      )
    );
    expect(new Set(messages).size).toBe(messages.length);
  });

  it('RenderedImageError 以外はそのまま re-throw する', async () => {
    const original = new Error('plain error');
    await expect(withRenderedImageHttpError(() => Promise.reject(original))).rejects.toBe(original);
  });

  it('成功時は結果をそのまま返す', async () => {
    const result = await withRenderedImageHttpError(() => Promise.resolve({ value: 42 }));
    expect(result).toEqual({ value: 42 });
  });
});
