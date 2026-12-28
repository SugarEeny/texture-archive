import { describe, it, expect } from 'vitest';
import type { FileSlot } from '../fileUtils';
import { applyCollectedFilesToSlots } from './applyCollectedFilesToSlots';
import type { CollectedSlotFiles } from './collectedTypes';

function files(
  setId: number,
  kind: CollectedSlotFiles['kind'],
  collectedId = 7
): CollectedSlotFiles {
  return {
    collectedId,
    setId,
    kind,
    fileCount: 2,
    totalBytes: 100,
    exts: ['png'],
    platformName: 'P',
    externalId: 'E'
  };
}

const localFile = new File(['x'], 'a.png');
const mainSlot = (extra: Partial<FileSlot> = {}): FileSlot => ({
  id: 'main',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: '',
  ...extra
});
const variant = (id: string, extra: Partial<FileSlot> = {}): FileSlot => ({
  id,
  type: 'variant',
  files: [],
  label: '',
  contentTypeId: '',
  ...extra
});

const plan = {
  collectedId: 7,
  main: files(1, 'images'),
  variants: [
    { setId: 2, files: files(2, 'audio'), contentTypeId: 'voice' },
    { setId: 3, files: files(3, 'video'), contentTypeId: 'video' }
  ]
};

describe('applyCollectedFilesToSlots', () => {
  it('本体は { files: [], collectedFiles }・差分は固定 id と plan の作品形式', () => {
    const next = applyCollectedFilesToSlots([mainSlot({ label: 'keep' })], plan);
    expect(next[0]).toMatchObject({
      id: 'main',
      files: [],
      label: 'keep',
      collectedFiles: plan.main
    });
    expect(
      next.slice(1).map((s) => [s.id, s.type, s.contentTypeId, s.collectedFiles?.setId])
    ).toEqual([
      ['variant_collected_2', 'variant', 'voice', 2],
      ['variant_collected_3', 'variant', 'video', 3]
    ]);
    expect(next[1].files).toEqual([]);
  });

  it('何度当てても同じ結果（重複しない）', () => {
    const once = applyCollectedFilesToSlots([mainSlot()], plan);
    expect(applyCollectedFilesToSlots(once, plan)).toEqual(once);
  });

  it('選び直すと外した束の差分は消える', () => {
    const once = applyCollectedFilesToSlots([mainSlot()], plan);
    const next = applyCollectedFilesToSlots(once, { ...plan, variants: [plan.variants[1]] });
    expect(next.map((s) => s.id)).toEqual(['main', 'variant_collected_3']);
  });

  it('本体なしならメインの手元のファイルは変わらない', () => {
    const main = mainSlot({ files: [localFile] });
    const next = applyCollectedFilesToSlots([main], { ...plan, main: null });
    expect(next[0]).toBe(main);
  });

  it('同じ collectedId の束を持つメインは、本体なしで外れる（手元のファイルは空のまま）', () => {
    const prev = [mainSlot({ collectedFiles: files(1, 'images') })];
    const next = applyCollectedFilesToSlots(prev, { collectedId: 7, main: null, variants: [] });
    expect(next[0].collectedFiles).toBeUndefined();
    expect(next[0].files).toEqual([]);
  });

  it('別の collectedId の束を持つメインは触らない', () => {
    const main = mainSlot({ collectedFiles: files(1, 'images', 99) });
    const next = applyCollectedFilesToSlots([main], { collectedId: 7, main: null, variants: [] });
    expect(next[0]).toBe(main);
  });

  it('手元のファイルがある差分・別の collectedId の差分は消さない', () => {
    const local = variant('variant_1', { files: [localFile] });
    const other = variant('variant_2', { collectedFiles: files(5, 'images', 99) });
    const stale = variant('variant_collected_9', { collectedFiles: files(9, 'images') });
    const next = applyCollectedFilesToSlots([mainSlot(), local, other, stale], {
      ...plan,
      variants: []
    });
    expect(next.map((s) => s.id)).toEqual(['main', 'variant_1', 'variant_2']);
  });

  it('本体を載せるとき、メインの手元のファイルは外れる', () => {
    const next = applyCollectedFilesToSlots([mainSlot({ files: [localFile] })], plan);
    expect(next[0].files).toEqual([]);
    expect(next[0].collectedFiles).toEqual(plan.main);
  });

  it('差分の作品形式は計画のまま載せる（人が選んだ形式を黙って差し替えない）', () => {
    const next = applyCollectedFilesToSlots([mainSlot()], {
      collectedId: 7,
      main: null,
      variants: [{ setId: 2, files: { ...files(2, 'images'), exts: ['psd'] }, contentTypeId: 'cg' }]
    });
    expect(next.find((s) => s.type === 'variant')?.contentTypeId).toBe('cg');
  });
});
