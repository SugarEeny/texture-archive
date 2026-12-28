import { describe, it, expect } from 'vitest';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../test-utils/mockFileSlot';
import {
  slotExtensions,
  slotFileCount,
  slotHasContent,
  slotTotalBytes,
  withoutCollectedFiles
} from './fileSlotContent';

function makeFile(name: string, size: number): File {
  return new File([new Uint8Array(size)], name);
}

describe('slotHasContent', () => {
  it('空スロットは false', () => {
    expect(slotHasContent(createMockFileSlot())).toBe(false);
  });

  it('手元の files があれば true', () => {
    const slot = createMockFileSlot({ files: [makeFile('a.jpg', 10)] });
    expect(slotHasContent(slot)).toBe(true);
  });

  it('fileMetas（リロード後の再開）があれば true', () => {
    const slot = createMockFileSlot({
      fileMetas: [{ name: 'a.jpg', size: 10, lastModified: 0, type: 'image/jpeg' }]
    });
    expect(slotHasContent(slot)).toBe(true);
  });

  it('空配列の fileMetas は false', () => {
    const slot = createMockFileSlot({ fileMetas: [] });
    expect(slotHasContent(slot)).toBe(false);
  });

  it('collectedFiles（作品ファイル）があれば true', () => {
    const slot = createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() });
    expect(slotHasContent(slot)).toBe(true);
  });
});

describe('slotExtensions', () => {
  it('空スロットは空配列', () => {
    expect(slotExtensions(createMockFileSlot())).toEqual([]);
  });

  it('手元の files から拡張子を集める（小文字・重複無し）', () => {
    const slot = createMockFileSlot({
      files: [makeFile('a.JPG', 1), makeFile('b.jpg', 1), makeFile('c.png', 1)]
    });
    expect(slotExtensions(slot).sort()).toEqual(['jpg', 'png']);
  });

  it('fileMetas から拡張子を集める', () => {
    const slot = createMockFileSlot({
      fileMetas: [
        { name: 'a.txt', size: 1, lastModified: 0, type: 'text/plain' },
        { name: 'b.txt', size: 1, lastModified: 0, type: 'text/plain' }
      ]
    });
    expect(slotExtensions(slot)).toEqual(['txt']);
  });

  it('collectedFiles があれば exts をそのまま返す', () => {
    const slot = createMockFileSlot({
      collectedFiles: createMockCollectedSlotFiles({ exts: ['png', 'webp'] })
    });
    expect(slotExtensions(slot)).toEqual(['png', 'webp']);
  });

  it('files があれば collectedFiles より files を優先する', () => {
    const slot = createMockFileSlot({
      files: [makeFile('a.pdf', 1)],
      collectedFiles: createMockCollectedSlotFiles({ exts: ['png'] })
    });
    expect(slotExtensions(slot)).toEqual(['pdf']);
  });
});

describe('slotFileCount', () => {
  it('空スロットは 0', () => {
    expect(slotFileCount(createMockFileSlot())).toBe(0);
  });

  it('手元の files の件数', () => {
    const slot = createMockFileSlot({ files: [makeFile('a.jpg', 1), makeFile('b.jpg', 1)] });
    expect(slotFileCount(slot)).toBe(2);
  });

  it('fileMetas の件数', () => {
    const slot = createMockFileSlot({
      fileMetas: [{ name: 'a.jpg', size: 1, lastModified: 0, type: 'image/jpeg' }]
    });
    expect(slotFileCount(slot)).toBe(1);
  });

  it('collectedFiles の fileCount', () => {
    const slot = createMockFileSlot({
      collectedFiles: createMockCollectedSlotFiles({ fileCount: 7 })
    });
    expect(slotFileCount(slot)).toBe(7);
  });
});

describe('slotTotalBytes', () => {
  it('空スロットは 0', () => {
    expect(slotTotalBytes(createMockFileSlot())).toBe(0);
  });

  it('手元の files の合計バイト数', () => {
    const slot = createMockFileSlot({ files: [makeFile('a.jpg', 10), makeFile('b.jpg', 20)] });
    expect(slotTotalBytes(slot)).toBe(30);
  });

  it('fileMetas の合計バイト数', () => {
    const slot = createMockFileSlot({
      fileMetas: [
        { name: 'a.jpg', size: 10, lastModified: 0, type: 'image/jpeg' },
        { name: 'b.jpg', size: 5, lastModified: 0, type: 'image/jpeg' }
      ]
    });
    expect(slotTotalBytes(slot)).toBe(15);
  });

  it('collectedFiles の totalBytes', () => {
    const slot = createMockFileSlot({
      collectedFiles: createMockCollectedSlotFiles({ totalBytes: 12345 })
    });
    expect(slotTotalBytes(slot)).toBe(12345);
  });
});

describe('withoutCollectedFiles', () => {
  it('collectedFiles が無ければそのまま返す', () => {
    const slot = createMockFileSlot();
    expect(withoutCollectedFiles(slot)).toEqual(slot);
  });

  it('collectedFiles を外したスロットを返す（別ページへ持ち越さない）', () => {
    const slot = createMockFileSlot({ collectedFiles: createMockCollectedSlotFiles() });
    const result = withoutCollectedFiles(slot);
    expect(result.collectedFiles).toBeUndefined();
    // 他のフィールドはそのまま
    expect(result.id).toBe(slot.id);
  });
});
