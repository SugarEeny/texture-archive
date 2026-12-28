import { describe, it, expect } from 'vitest';
import { fileDisplayName } from './fileDisplayName';
import {
  applyFileListView,
  toggleFileSort,
  DEFAULT_FILE_SORT,
  type FileListItem
} from './fileListSort';

const f = (over: Partial<FileListItem> & { fileIndex: number }): FileListItem => ({
  fileName: `file${over.fileIndex}.cbz`,
  fileSize: null,
  length: null,
  ...over
});

const labelOf = (x: FileListItem) => x.fileName ?? '';
const view = (files: FileListItem[], over: Partial<Parameters<typeof applyFileListView>[1]> = {}) =>
  applyFileListView(files, { query: '', sort: DEFAULT_FILE_SORT, labelOf, ...over });

describe('applyFileListView: 絞り込み', () => {
  it('空クエリなら全件返す', () => {
    expect(view([f({ fileIndex: 0 }), f({ fileIndex: 1 })])).toHaveLength(2);
  });

  it('部分一致で絞る', () => {
    const files = [
      f({ fileIndex: 0, fileName: 'vol1.cbz' }),
      f({ fileIndex: 1, fileName: 'extra.pdf' })
    ];
    expect(view(files, { query: 'vol' }).map(labelOf)).toEqual(['vol1.cbz']);
  });

  it('ひらがなのクエリでカタカナの名前に当たる', () => {
    const files = [
      f({ fileIndex: 0, fileName: 'カレー.mp3' }),
      f({ fileIndex: 1, fileName: 'extra.pdf' })
    ];
    expect(view(files, { query: 'かれー' }).map(labelOf)).toEqual(['カレー.mp3']);
  });

  it('大文字小文字を区別しない', () => {
    const files = [f({ fileIndex: 0, fileName: 'Chapter.CBZ' })];
    expect(view(files, { query: 'chapter' })).toHaveLength(1);
  });

  // 見た目が同じでも NFD（分解済み濁点）だと NFC と一致しない。検索候補で実際に踏んだ問題
  it('濁点の合成/分解が違っても一致する', () => {
    const files = [f({ fileIndex: 0, fileName: 'ガイド.cbz'.normalize('NFD') })];
    expect(view(files, { query: 'ガイド'.normalize('NFC') })).toHaveLength(1);
  });

  // 音声の表示名はファイル名ではなく曲名。見えている文字で絞れないと使えない
  it('labelOf が返す表示名で絞り込む（ファイル名ではなく）', () => {
    const files = [f({ fileIndex: 0, fileName: 'track01.mp3' })];
    const byTitle = applyFileListView(files, {
      query: '春の歌',
      sort: DEFAULT_FILE_SORT,
      labelOf: () => '春の歌'
    });
    expect(byTitle).toHaveLength(1);
  });

  it('前後の空白は無視する', () => {
    const files = [f({ fileIndex: 0, fileName: 'vol1.cbz' })];
    expect(view(files, { query: '  vol  ' })).toHaveLength(1);
  });
});

describe('applyFileListView: 並べ替え', () => {
  it('既定は番号の昇順', () => {
    const files = [f({ fileIndex: 2 }), f({ fileIndex: 0 }), f({ fileIndex: 1 })];
    expect(view(files).map((x) => x.fileIndex)).toEqual([0, 1, 2]);
  });

  it('降順にできる', () => {
    const files = [f({ fileIndex: 0 }), f({ fileIndex: 2 })];
    expect(view(files, { sort: { key: 'index', dir: 'desc' } }).map((x) => x.fileIndex)).toEqual([
      2, 0
    ]);
  });

  // vol10 が vol2 より前に来ると巻数順として使えない
  it('名前順は数字を数として比べる（vol2 が vol10 より前）', () => {
    const files = [
      f({ fileIndex: 0, fileName: 'vol10.cbz' }),
      f({ fileIndex: 1, fileName: 'vol2.cbz' })
    ];
    expect(view(files, { sort: { key: 'name', dir: 'asc' } }).map(labelOf)).toEqual([
      'vol2.cbz',
      'vol10.cbz'
    ]);
  });

  it('サイズ順', () => {
    const files = [f({ fileIndex: 0, fileSize: 300 }), f({ fileIndex: 1, fileSize: 100 })];
    expect(view(files, { sort: { key: 'size', dir: 'asc' } }).map((x) => x.fileSize)).toEqual([
      100, 300
    ]);
  });

  // 未設定を 0 として先頭に置くと「サイズ順」の意味が壊れる
  it('未設定の値は昇順でも降順でも末尾へ回る', () => {
    const files = [
      f({ fileIndex: 0, fileSize: null }),
      f({ fileIndex: 1, fileSize: 100 }),
      f({ fileIndex: 2, fileSize: 300 })
    ];
    expect(view(files, { sort: { key: 'size', dir: 'asc' } }).map((x) => x.fileSize)).toEqual([
      100,
      300,
      null
    ]);
    expect(view(files, { sort: { key: 'size', dir: 'desc' } }).map((x) => x.fileSize)).toEqual([
      300,
      100,
      null
    ]);
  });

  it('長さ順', () => {
    const files = [f({ fileIndex: 0, length: 5000 }), f({ fileIndex: 1, length: 1000 })];
    expect(view(files, { sort: { key: 'length', dir: 'asc' } }).map((x) => x.length)).toEqual([
      1000, 5000
    ]);
  });

  // props の配列をそのまま渡すので、その場で並べ替えると見えない副作用になる
  it('入力の配列を破壊しない', () => {
    const files = [f({ fileIndex: 2 }), f({ fileIndex: 0 })];
    const before = files.map((x) => x.fileIndex);
    view(files);
    expect(files.map((x) => x.fileIndex)).toEqual(before);
  });
});

describe('applyFileListView: 表示名（元の名前）での絞り込みと並べ替え', () => {
  // 呼び出し側が表示名（元の名前 ?? 保存名）を labelOf に渡すので、絞り込みも「名前」順も同じ文字で動く
  const files = [
    f({ fileIndex: 0, fileName: '0001.mp3', originalName: 'c-終曲.mp3' }),
    f({ fileIndex: 1, fileName: '0002.mp3', originalName: 'a-序曲.mp3' }),
    f({ fileIndex: 2, fileName: '0003.mp3', originalName: 'b-間奏.mp3' })
  ];
  const displayLabel = (x: FileListItem) => fileDisplayName(x) ?? '';

  it('「名前」の並べ替えは元の名前で並ぶ（保存名の連番ではなく）', () => {
    const sorted = applyFileListView(files, {
      query: '',
      sort: { key: 'name', dir: 'asc' },
      labelOf: displayLabel
    });
    expect(sorted.map((x) => x.fileIndex)).toEqual([1, 2, 0]);
  });

  it('絞り込みも元の名前で効き、保存名では当たらない', () => {
    const run = (query: string) =>
      applyFileListView(files, { query, sort: DEFAULT_FILE_SORT, labelOf: displayLabel }).map(
        (x) => x.fileIndex
      );
    expect(run('序曲')).toEqual([1]);
    expect(run('0002')).toEqual([]);
  });
});

describe('toggleFileSort', () => {
  it('違う軸を押すと昇順から始まる', () => {
    expect(toggleFileSort({ key: 'index', dir: 'desc' }, 'name')).toEqual({
      key: 'name',
      dir: 'asc'
    });
  });

  it('同じ軸を押すと向きが反転する', () => {
    expect(toggleFileSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({
      key: 'name',
      dir: 'desc'
    });
    expect(toggleFileSort({ key: 'name', dir: 'desc' }, 'name')).toEqual({
      key: 'name',
      dir: 'asc'
    });
  });
});
