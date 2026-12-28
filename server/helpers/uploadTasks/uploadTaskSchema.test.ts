import { describe, expect, it } from 'vitest';
import {
  createUploadTaskSchema,
  summarizeUploadTaskSlots,
  uploadTaskEventSchema,
  uploadTaskListQuerySchema
} from './uploadTaskSchema';

const ID = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';
const base = {
  id: ID,
  contentId: 12,
  title: '作品',
  contentTypeId: 'manga',
  mode: 'create',
  slots: [{ type: 'main', label: null, files: [{ name: 'a.cbz', size: 10 }], omittedCount: 0 }],
  startedAt: '2026-11-21T00:00:00.000Z'
};

describe('createUploadTaskSchema', () => {
  it('正しい body を通す', () => {
    expect(createUploadTaskSchema.safeParse(base).success).toBe(true);
  });

  it('UUID でない id / 不正な mode / 不正な日時は落とす', () => {
    expect(createUploadTaskSchema.safeParse({ ...base, id: 'abc' }).success).toBe(false);
    expect(createUploadTaskSchema.safeParse({ ...base, mode: 'x' }).success).toBe(false);
    expect(createUploadTaskSchema.safeParse({ ...base, startedAt: 'yesterday' }).success).toBe(
      false
    );
  });

  it('contentId / contentTypeId は省略・null 可', () => {
    const { contentId: _c, contentTypeId: _t, ...rest } = base;
    expect(createUploadTaskSchema.safeParse(rest).success).toBe(true);
    expect(
      createUploadTaskSchema.safeParse({ ...base, contentId: null, contentTypeId: null }).success
    ).toBe(true);
  });

  it('1 スロットの files は 200 件まで', () => {
    const files = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `${i}`, size: 1 }));
    const slot = (n: number) => ({ ...base.slots[0], files: files(n) });
    expect(createUploadTaskSchema.safeParse({ ...base, slots: [slot(200)] }).success).toBe(true);
    expect(createUploadTaskSchema.safeParse({ ...base, slots: [slot(201)] }).success).toBe(false);
  });

  it('collected を持てる', () => {
    const slots = [
      { ...base.slots[0], collected: { kind: 'images', fileCount: 3, totalBytes: 30 } }
    ];
    expect(createUploadTaskSchema.safeParse({ ...base, slots }).success).toBe(true);
  });
});

describe('uploadTaskEventSchema', () => {
  it('クライアントのイベントを通す', () => {
    expect(uploadTaskEventSchema.safeParse({ type: 'progress', progress: 30 }).success).toBe(true);
    expect(uploadTaskEventSchema.safeParse({ type: 'heartbeat' }).success).toBe(true);
  });

  it('finalize_* はクライアントから受け付けない', () => {
    expect(uploadTaskEventSchema.safeParse({ type: 'finalize_succeeded' }).success).toBe(false);
  });

  it('progress の範囲外は落とす', () => {
    expect(uploadTaskEventSchema.safeParse({ type: 'progress', progress: 101 }).success).toBe(
      false
    );
    expect(uploadTaskEventSchema.safeParse({ type: 'progress' }).success).toBe(false);
  });
});

describe('uploadTaskListQuerySchema', () => {
  it('既定値', () => {
    expect(uploadTaskListQuerySchema.parse({})).toEqual({
      scope: 'active',
      result: 'all',
      limit: 50
    });
  });

  it('limit は文字列から数値へ。上限 100 / 下限 1', () => {
    expect(uploadTaskListQuerySchema.parse({ limit: '20' }).limit).toBe(20);
    expect(uploadTaskListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(uploadTaskListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('scope / result の不正値は落とす', () => {
    expect(uploadTaskListQuerySchema.safeParse({ scope: 'all' }).success).toBe(false);
    expect(uploadTaskListQuerySchema.safeParse({ result: 'queued' }).success).toBe(false);
  });
});

describe('summarizeUploadTaskSlots', () => {
  it('件数は omittedCount と collected を足し、合計は上書きできる', () => {
    const slots = [
      { type: 'main' as const, label: null, files: [{ name: 'a', size: 10 }], omittedCount: 5 },
      {
        type: 'variant' as const,
        label: 'v',
        files: [],
        omittedCount: 0,
        collected: { kind: 'images', fileCount: 3, totalBytes: 30 }
      }
    ];
    expect(summarizeUploadTaskSlots(slots)).toEqual({ fileCount: 9, totalBytes: 40 });
    expect(summarizeUploadTaskSlots(slots, 999).totalBytes).toBe(999);
  });
});
