// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildRebuildLayout } from './slotRebuild';

// ── archive モード (cbz) ──────────────────────────────────────────────────────

describe('buildRebuildLayout / mode=archive', () => {
  const oldFiles = [{ fileIndex: 0, fileName: '1.cbz' }];
  const cbzName = '1.cbz';

  it('全エントリ keep + 新規なし → 元名を保ちつつ数値順でレイアウト生成', () => {
    const keep = [
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p002.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, [], 'archive', cbzName);
    expect(layout).toHaveLength(3);
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      fileIndex: 0,
      entryIndex: 0,
      newFilePath: '1.cbz',
      newFileName: 'p001.jpg',
      source: { kind: 'kept', oldFilePath: '1.cbz', oldFileName: 'p001.jpg' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      entryIndex: 1,
      newFileName: 'p002.jpg',
      source: { kind: 'kept', oldFileName: 'p002.jpg' }
    });
    expect(layout[2]).toMatchObject({
      pageNumber: 3,
      entryIndex: 2,
      newFileName: 'p003.jpg',
      source: { kind: 'kept', oldFileName: 'p003.jpg' }
    });
  });

  it('中間ページを削除 → 残存ページが元名を保ち数値順で詰まる', () => {
    const keep = [
      { fileIndex: 0, entryName: 'p001.jpg' },
      // p002.jpg を削除
      { fileIndex: 0, entryName: 'p003.jpg' }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, [], 'archive', cbzName);
    expect(layout).toHaveLength(2);
    // 数値順: p001 < p003 → そのまま
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      entryIndex: 0,
      newFileName: 'p001.jpg',
      source: { kind: 'kept', oldFileName: 'p001.jpg' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      entryIndex: 1,
      newFileName: 'p003.jpg',
      source: { kind: 'kept', oldFileName: 'p003.jpg' }
    });
  });

  it('新規ファイルが数値的に途中に挿入される', () => {
    // keep: p001.jpg, p003.jpg / new: p002.png → 数値順 p001, p002, p003
    const keep = [
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p003.jpg' }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, ['p002.png'], 'archive', cbzName);
    expect(layout).toHaveLength(3);
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      entryIndex: 0,
      newFileName: 'p001.jpg',
      source: { kind: 'kept', oldFileName: 'p001.jpg' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      entryIndex: 1,
      newFileName: 'p002.png',
      source: { kind: 'new', stagingName: 'p002.png' }
    });
    expect(layout[2]).toMatchObject({
      pageNumber: 3,
      entryIndex: 2,
      newFileName: 'p003.jpg',
      source: { kind: 'kept', oldFileName: 'p003.jpg' }
    });
  });

  it('新規ファイルを末尾に追加（名前が数値的に後ろ）', () => {
    const keep = [{ fileIndex: 0, entryName: 'p001.jpg' }];
    const newFiles = ['p002.png', 'p003.png'];
    const layout = buildRebuildLayout(oldFiles, keep, newFiles, 'archive', cbzName);
    expect(layout).toHaveLength(3);
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      entryIndex: 0,
      newFileName: 'p001.jpg',
      source: { kind: 'kept' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      entryIndex: 1,
      newFileName: 'p002.png',
      source: { kind: 'new', stagingName: 'p002.png' }
    });
    expect(layout[2]).toMatchObject({
      pageNumber: 3,
      entryIndex: 2,
      newFileName: 'p003.png',
      source: { kind: 'new', stagingName: 'p003.png' }
    });
  });

  it('keep が空（全削除）+ 新規のみ → 新規の名前をそのまま数値順', () => {
    const layout = buildRebuildLayout(oldFiles, [], ['b.jpg', 'a.jpg'], 'archive', cbzName);
    expect(layout).toHaveLength(2);
    // 数値順: a.jpg < b.jpg
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      newFileName: 'a.jpg',
      source: { kind: 'new' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      newFileName: 'b.jpg',
      source: { kind: 'new' }
    });
  });

  it('keep が空かつ新規も空 → 空レイアウト', () => {
    const layout = buildRebuildLayout(oldFiles, [], [], 'archive', cbzName);
    expect(layout).toHaveLength(0);
  });

  it('新規 staging 名が保持エントリ名と衝突 → 新規に _2 サフィックスを付与して保持優先', () => {
    const keep = [{ fileIndex: 0, entryName: 'p001.jpg' }];
    // 新規で同名 p001.jpg をアップロード → 衝突 → p001_2.jpg へ
    const layout = buildRebuildLayout(oldFiles, keep, ['p001.jpg'], 'archive', cbzName);
    expect(layout).toHaveLength(2);
    const kept = layout.find((p) => p.source.kind === 'kept')!;
    const newPage = layout.find((p) => p.source.kind === 'new')!;
    expect(kept.newFileName).toBe('p001.jpg');
    expect(newPage.newFileName).toBe('p001_2.jpg');
    expect((newPage.source as { kind: 'new'; stagingName: string }).stagingName).toBe('p001.jpg');
  });

  it('保持エントリ名の重複を collapse: keep=[p001,p001,p002] → 2 ページ（p001,p002）', () => {
    // 2倍化した cbz から buildKeepManifest が同名エントリを 2 件返すケース
    const keep = [
      { fileIndex: 0, entryName: 'p001.jpg' },
      { fileIndex: 0, entryName: 'p001.jpg' }, // 重複アーティファクト
      { fileIndex: 0, entryName: 'p002.jpg' }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, [], 'archive', cbzName);
    expect(layout).toHaveLength(2); // 重複が先頭優先で collapse される
    const names = layout.map((p) => p.newFileName);
    expect(names).toEqual(['p001.jpg', 'p002.jpg']); // 数値順
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      entryIndex: 0,
      newFileName: 'p001.jpg',
      source: { kind: 'kept', oldFileName: 'p001.jpg' }
    });
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      entryIndex: 1,
      newFileName: 'p002.jpg',
      source: { kind: 'kept', oldFileName: 'p002.jpg' }
    });
  });

  it('数値名がソートされる（数値順: 9 < 10）', () => {
    const keep = Array.from({ length: 10 }, (_, i) => ({
      fileIndex: 0,
      entryName: `p${i + 1}.jpg`
    }));
    // p1.jpg, p2.jpg, ..., p10.jpg → 数値順 p1, p2, ..., p9, p10
    const layout = buildRebuildLayout(oldFiles, keep, [], 'archive', cbzName);
    expect(layout[0].newFileName).toBe('p1.jpg');
    expect(layout[8].newFileName).toBe('p9.jpg');
    expect(layout[9].newFileName).toBe('p10.jpg');
  });
});

// ── files モード (image 各ページ独立ファイル) ─────────────────────────────────

describe('buildRebuildLayout / mode=files', () => {
  const oldFiles = [
    { fileIndex: 0, fileName: 'a.png' },
    { fileIndex: 1, fileName: 'b.png' },
    { fileIndex: 2, fileName: 'c.png' }
  ];

  it('全ファイル keep → fileIndex が 0-based に振り直し', () => {
    const keep = [
      { fileIndex: 0, entryName: null },
      { fileIndex: 1, entryName: null },
      { fileIndex: 2, entryName: null }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, [], 'files', null);
    expect(layout).toHaveLength(3);
    expect(layout[0]).toMatchObject({
      pageNumber: 1,
      fileIndex: 0,
      entryIndex: null,
      newFilePath: 'a.png',
      newFileName: null,
      source: { kind: 'kept', oldFilePath: 'a.png', oldFileName: null }
    });
    expect(layout[1].newFilePath).toBe('b.png');
    expect(layout[2].newFilePath).toBe('c.png');
  });

  it('中間ファイルを削除 → fileIndex が詰まる', () => {
    const keep = [
      { fileIndex: 0, entryName: null },
      // fileIndex=1 (b.png) を削除
      { fileIndex: 2, entryName: null }
    ];
    const layout = buildRebuildLayout(oldFiles, keep, [], 'files', null);
    expect(layout).toHaveLength(2);
    expect(layout[0]).toMatchObject({ pageNumber: 1, fileIndex: 0, newFilePath: 'a.png' });
    expect(layout[1]).toMatchObject({ pageNumber: 2, fileIndex: 1, newFilePath: 'c.png' });
  });

  it('keep 末尾に新規追加 → source.kind=new, fileName=null', () => {
    const keep = [{ fileIndex: 0, entryName: null }];
    const layout = buildRebuildLayout(oldFiles, keep, ['new.jpg'], 'files', null);
    expect(layout).toHaveLength(2);
    expect(layout[1]).toMatchObject({
      pageNumber: 2,
      fileIndex: 1,
      entryIndex: null,
      newFilePath: 'new.jpg',
      newFileName: null,
      source: { kind: 'new', stagingName: 'new.jpg' }
    });
  });
});
