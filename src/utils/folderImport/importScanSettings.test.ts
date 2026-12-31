import { describe, it, expect } from 'vitest';
import type { FolderImportScanDto } from '../../types/folderImport';
import {
  draftForFolder,
  importPathLabel,
  INITIAL_SCAN_DRAFT,
  scanProgress,
  toScanSettings
} from './importScanSettings';

const scan = {
  id: 1,
  rootPath: '購入',
  contentTypeId: 'image',
  route: 'purchase',
  platformId: 3,
  unit: 'id',
  fallbackRatingId: 'r18',
  compareMode: 'full',
  itemCount: 10
} as FolderImportScanDto;

describe('draftForFolder', () => {
  it('前に走査したフォルダは、そのときの設定に戻す（走査の結果は混ぜない）', () => {
    expect(draftForFolder([scan], '購入', INITIAL_SCAN_DRAFT)).toEqual({
      rootPath: '購入',
      contentTypeId: 'image',
      route: 'purchase',
      platformId: 3,
      unit: 'id',
      fallbackRatingId: 'r18',
      compareMode: 'full'
    });
  });

  it('前の版の「ファイルごと」（何もまとめない）は、今の「ファイルごと」に読み替える', () => {
    const old = { ...scan, unit: 'file' } as FolderImportScanDto;
    expect(draftForFolder([old], '購入', INITIAL_SCAN_DRAFT).unit).toBe('id');
    const folder = { ...scan, unit: 'folder' } as FolderImportScanDto;
    expect(draftForFolder([folder], '購入', INITIAL_SCAN_DRAFT).unit).toBe('folder');
  });

  it('初めてのフォルダは、いまの入力を保ってフォルダだけ変える', () => {
    const current = { ...INITIAL_SCAN_DRAFT, contentTypeId: 'manga' };
    expect(draftForFolder([scan], 'まとめ', current)).toEqual({ ...current, rootPath: 'まとめ' });
  });
});

describe('toScanSettings', () => {
  it('作品形式を選ぶまでは走査できない', () => {
    expect(toScanSettings(INITIAL_SCAN_DRAFT)).toBeNull();
    expect(toScanSettings({ ...INITIAL_SCAN_DRAFT, contentTypeId: 'cg' })).toMatchObject({
      contentTypeId: 'cg'
    });
  });
});

describe('scanProgress', () => {
  it.each([
    [
      { itemCount: 200, selectedCount: 50, doneCount: 100 },
      { percent: 75, label: '確定 150' }
    ],
    [
      { itemCount: 3, selectedCount: 0, doneCount: 3 },
      { percent: 100, label: '取り込み済み' }
    ],
    // 1 件でも残っていれば 100% と言わない
    [
      { itemCount: 1000, selectedCount: 999, doneCount: 0 },
      { percent: 99, label: '確定 999' }
    ],
    [
      { itemCount: 0, selectedCount: 0, doneCount: 0 },
      { percent: 0, label: '確定 0' }
    ]
  ])('%o', (input, expected) => {
    expect(scanProgress(input)).toEqual(expected);
  });
});

it('importPathLabel は移行元そのものも表せる', () => {
  expect(importPathLabel('')).toBe('/import');
  expect(importPathLabel('購入/a')).toBe('/import/購入/a');
});
