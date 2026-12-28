import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../useContentsCache', () => ({ invalidateCache: vi.fn() }));
vi.mock('../../services/api', () => ({ api: { createPriceRecord: vi.fn() } }));

import { submitContent, type BeforeEnqueue } from './submitContent';
import { CLIENT_ID_HEADER } from '../../types/serverEvents';
import { getClientId } from '../../utils/clientId';
import type { FileSlot } from '../../utils/fileUtils';
import { createMockFileSlot, createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

const enqueueUpload = vi.fn();

function submit(fileSlots: FileSlot[], beforeEnqueue?: BeforeEnqueue) {
  return submitContent({
    beforeEnqueue,
    body: { title: 't' },
    fileSlots,
    contentTitle: 't',
    contentTypeId: 'manga',
    enqueueUpload
  });
}

beforeEach(() => {
  enqueueUpload.mockReset();
  globalThis.fetch = vi.fn().mockResolvedValue({
    json: vi.fn().mockResolvedValue({ success: true, id: 5 })
  });
});

describe('submitContent - 発信元の印', () => {
  it('POST /api/contents に X-Client-Id を付ける', async () => {
    await submit([createMockFileSlot()]);
    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(url).toBe('/api/contents');
    expect((init?.headers as Record<string, string>)[CLIENT_ID_HEADER]).toBe(getClientId());
  });
});

describe('submitContent - キューへ積む条件', () => {
  it('どのスロットも空ならキューに積まない（作品は作る）', async () => {
    const result = await submit([createMockFileSlot()]);
    expect(result).toEqual({ success: true, id: 5 });
    expect(enqueueUpload).not.toHaveBeenCalled();
  });

  it('手元のファイルがあれば積む', async () => {
    await submit([createMockFileSlot({ files: [new File(['x'], 'a.zip')] })]);
    expect(enqueueUpload).toHaveBeenCalledTimes(1);
  });

  it('採録の作品ファイル（束）だけでも積む', async () => {
    await submit([createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() })]);
    expect(enqueueUpload).toHaveBeenCalledTimes(1);
  });
});

describe('submitContent - beforeEnqueue（記事の保存など）', () => {
  it('POST → beforeEnqueue → enqueue の順で、作成された contentId を渡す', async () => {
    const order: string[] = [];
    vi.mocked(globalThis.fetch).mockImplementation(async () => {
      order.push('post');
      return { json: async () => ({ success: true, id: 5 }) } as Response;
    });
    enqueueUpload.mockImplementation(() => order.push('enqueue'));
    const before = vi.fn(async () => {
      order.push('before');
    });
    await submit([createMockFileSlot({ files: [new File(['x'], 'a.zip')] })], before);
    expect(order).toEqual(['post', 'before', 'enqueue']);
    expect(before).toHaveBeenCalledWith({ contentId: 5 });
  });

  it('POST が失敗したら beforeEnqueue を呼ばない', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: false, error: 'ng' })
    });
    const before = vi.fn();
    const result = await submit([createMockFileSlot()], before);
    expect(result).toEqual({ success: false, error: 'ng' });
    expect(before).not.toHaveBeenCalled();
  });

  it('ファイルが無くても呼ぶ（enqueue はしない）', async () => {
    const before = vi.fn();
    await submit([createMockFileSlot()], before);
    expect(before).toHaveBeenCalledTimes(1);
    expect(enqueueUpload).not.toHaveBeenCalled();
  });

  it('未登録でも今までどおり動く', async () => {
    const result = await submit([createMockFileSlot({ files: [new File(['x'], 'a.zip')] })]);
    expect(result).toEqual({ success: true, id: 5 });
    expect(enqueueUpload).toHaveBeenCalledTimes(1);
  });

  it('beforeEnqueue が例外を投げたら enqueue せず呼び出し元へ伝える', async () => {
    const before = vi.fn().mockRejectedValue(new Error('記事を保存できません'));
    await expect(
      submit([createMockFileSlot({ files: [new File(['x'], 'a.zip')] })], before)
    ).rejects.toThrow('記事を保存できません');
    expect(enqueueUpload).not.toHaveBeenCalled();
  });
});
