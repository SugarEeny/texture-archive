import { describe, it, expect, vi } from 'vitest';
import { stageCollectedSlots } from './stageCollectedSlots';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../test-utils/mockFileSlot';
import type { CollectedFilesStageResult } from '../services/api/inboxFilesApi';

function makeApi(stageCollectedFiles = vi.fn()) {
  return { stageCollectedFiles };
}

const staged = (overrides: Partial<CollectedFilesStageResult> = {}): CollectedFilesStageResult => ({
  staged: 1,
  alreadyImported: false,
  ...overrides
});

describe('stageCollectedSlots', () => {
  it('collectedFiles を持つスロットが無ければ api を呼ばず alreadyImported: false', async () => {
    const api = makeApi();
    const result = await stageCollectedSlots(api, {
      contentId: 1,
      fileSlots: [createMockFileSlot()]
    });

    expect(api.stageCollectedFiles).not.toHaveBeenCalled();
    expect(result).toEqual({ alreadyImported: false });
  });

  it('main が collectedFiles を持つとき collectedId / setId / contentId / slotIndex=0 で呼ぶ', async () => {
    const api = makeApi(vi.fn().mockResolvedValue(staged()));
    const slot = createMockFileSlot({
      collectedFiles: createMockCollectedSlotFiles({ collectedId: 12, setId: 5 })
    });

    await stageCollectedSlots(api, { contentId: 42, fileSlots: [slot] });

    expect(api.stageCollectedFiles).toHaveBeenCalledWith(12, {
      setId: 5,
      contentId: 42,
      slotIndex: 0
    });
  });

  it('スロットの並び順どおりの slotIndex で呼ぶ（実ファイルのスロットも含めて数える）', async () => {
    const api = makeApi(vi.fn().mockResolvedValue(staged()));
    const mainWithFile = createMockFileSlot({ id: 'main', files: [new File(['x'], 'a.zip')] });
    const variantWithCollected = createMockFileSlot({
      id: 'v1',
      type: 'variant',
      collectedFiles: createMockCollectedSlotFiles({ collectedId: 9, setId: 3 })
    });

    await stageCollectedSlots(api, {
      contentId: 7,
      fileSlots: [mainWithFile, variantWithCollected]
    });

    expect(api.stageCollectedFiles).toHaveBeenCalledWith(9, {
      setId: 3,
      contentId: 7,
      slotIndex: 1,
      contentTypeId: 'manga'
    });
  });

  it('まだ取り込んでいない（alreadyImported: false）なら全体としても false', async () => {
    const api = makeApi(vi.fn().mockResolvedValue(staged({ alreadyImported: false })));
    const slot = createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() });

    const result = await stageCollectedSlots(api, { contentId: 1, fileSlots: [slot] });

    expect(result).toEqual({ alreadyImported: false });
  });

  it('既に取り込み済み（alreadyImported: true）なら全体としても true', async () => {
    const api = makeApi(vi.fn().mockResolvedValue(staged({ alreadyImported: true, staged: 0 })));
    const slot = createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() });

    const result = await stageCollectedSlots(api, { contentId: 1, fileSlots: [slot] });

    expect(result).toEqual({ alreadyImported: true });
  });

  it('複数スロットのうち1つでも未取り込みなら全体としては false', async () => {
    const stageCollectedFiles = vi
      .fn()
      .mockResolvedValueOnce(staged({ alreadyImported: true }))
      .mockResolvedValueOnce(staged({ alreadyImported: false }));
    const api = makeApi(stageCollectedFiles);
    const slot1 = createMockFileSlot({
      id: 'main',
      collectedFiles: createMockCollectedSlotFiles({ collectedId: 1, setId: 1 })
    });
    const slot2 = createMockFileSlot({
      id: 'v1',
      type: 'variant',
      collectedFiles: createMockCollectedSlotFiles({ collectedId: 2, setId: 2 })
    });

    const result = await stageCollectedSlots(api, { contentId: 1, fileSlots: [slot1, slot2] });

    expect(result).toEqual({ alreadyImported: false });
  });

  it('stage が失敗（束の入れ替わりで 409 等）したら呼び出し元へそのまま伝播する', async () => {
    const error = new Error('指定した作品ファイルは既に入れ替わっています');
    const api = makeApi(vi.fn().mockRejectedValue(error));
    const slot = createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() });

    await expect(stageCollectedSlots(api, { contentId: 1, fileSlots: [slot] })).rejects.toThrow(
      error
    );
  });

  describe('contentTypeId（差分スロットの作品形式）', () => {
    it('差分スロットにはスロット自身の作品形式を付け、本体スロットには付けない', async () => {
      const api = makeApi(vi.fn().mockResolvedValue(staged()));
      const main = createMockFileSlot({
        id: 'main',
        contentTypeId: 'image',
        collectedFiles: createMockCollectedSlotFiles({ collectedId: 1, setId: 10 })
      });
      const variant = createMockFileSlot({
        id: 'v1',
        type: 'variant',
        contentTypeId: 'voice',
        collectedFiles: createMockCollectedSlotFiles({ collectedId: 1, setId: 11 })
      });

      await stageCollectedSlots(api, {
        contentId: 5,
        contentTypeId: 'image',
        fileSlots: [main, variant]
      });

      expect(api.stageCollectedFiles).toHaveBeenNthCalledWith(1, 1, {
        setId: 10,
        contentId: 5,
        slotIndex: 0
      });
      expect(api.stageCollectedFiles).toHaveBeenNthCalledWith(2, 1, {
        setId: 11,
        contentId: 5,
        slotIndex: 1,
        contentTypeId: 'voice'
      });
    });

    it('差分スロットの作品形式が空なら本体の作品形式へ倒す（finalize と同じ規則）', async () => {
      const api = makeApi(vi.fn().mockResolvedValue(staged()));
      const variant = createMockFileSlot({
        id: 'v1',
        type: 'variant',
        contentTypeId: '',
        collectedFiles: createMockCollectedSlotFiles({ collectedId: 2, setId: 3 })
      });

      await stageCollectedSlots(api, {
        contentId: 5,
        contentTypeId: 'manga',
        fileSlots: [createMockFileSlot({ id: 'main' }), variant]
      });

      expect(api.stageCollectedFiles).toHaveBeenCalledWith(2, {
        setId: 3,
        contentId: 5,
        slotIndex: 1,
        contentTypeId: 'manga'
      });
    });

    it('どちらも空なら contentTypeId を付けない（サーバーが 400 で知らせる）', async () => {
      const api = makeApi(vi.fn().mockResolvedValue(staged()));
      const variant = createMockFileSlot({
        id: 'v1',
        type: 'variant',
        contentTypeId: '',
        collectedFiles: createMockCollectedSlotFiles()
      });

      await stageCollectedSlots(api, {
        contentId: 5,
        contentTypeId: null,
        fileSlots: [createMockFileSlot({ id: 'main' }), variant]
      });

      const body = vi.mocked(api.stageCollectedFiles).mock.calls[0][1];
      expect(body).not.toHaveProperty('contentTypeId');
    });
  });
});
