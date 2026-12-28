import { describe, it, expect } from 'vitest';
import { buildKeepManifest } from './buildKeepManifest';

const cbzFile = { fileIndex: 0, fileName: '1.cbz' };
const entries = new Map([[0, [{ name: 'p001.jpg' }, { name: 'p002.jpg' }, { name: 'p003.jpg' }]]]);

describe('buildKeepManifest — 通常モード（削除あり・forceKeepAll なし）', () => {
  it('削除なしは null を返す', () => {
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: new Map(),
      archiveEntriesMap: entries
    });
    expect(result).toBeNull();
  });

  it('エントリ削除あり: 残存エントリのみ keep に含まれる', () => {
    const deleted = new Map([[0, new Set(['p002.jpg'])]]);
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: deleted,
      archiveEntriesMap: entries
    });
    expect(result).toEqual([
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ]);
  });

  it('ファイル削除あり: そのファイルは keep から除外される', () => {
    const imageFile = { fileIndex: 1, fileName: 'img.jpg' };
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile, imageFile],
      deletedFileIndices: new Set([1]),
      deletedEntriesPerFile: new Map(),
      archiveEntriesMap: entries
    });
    // cbz エントリのみ残る（imageFile は deleted）
    expect(result).toEqual([
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p002.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ]);
  });
});

describe('buildKeepManifest — forceKeepAll オプション（バリアント APPEND 用）', () => {
  it('削除なし + forceKeepAll=true: 全エントリを keep として返す（APPEND = null を返さない）', () => {
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: new Map(),
      archiveEntriesMap: entries,
      forceKeepAll: true
    });
    // null ではなく全エントリを返す
    expect(result).toEqual([
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p002.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ]);
  });

  it('削除あり + forceKeepAll=true: 残存エントリのみ keep に含まれる（削除は尊重）', () => {
    const deleted = new Map([[0, new Set(['p002.jpg'])]]);
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: deleted,
      archiveEntriesMap: entries,
      forceKeepAll: true
    });
    expect(result).toEqual([
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ]);
  });

  it('エントリなし（空 cbz）+ forceKeepAll=true: 空配列を返す（null ではない）', () => {
    const result = buildKeepManifest({
      mainSlotFiles: [cbzFile],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: new Map(),
      archiveEntriesMap: new Map([[0, []]]),
      forceKeepAll: true
    });
    expect(result).toEqual([]);
  });

  it('files なし + forceKeepAll=true: 空配列を返す', () => {
    const result = buildKeepManifest({
      mainSlotFiles: [],
      deletedFileIndices: new Set(),
      deletedEntriesPerFile: new Map(),
      archiveEntriesMap: new Map(),
      forceKeepAll: true
    });
    expect(result).toEqual([]);
  });
});
