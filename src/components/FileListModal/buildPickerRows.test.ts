import { describe, it, expect } from 'vitest';
import {
  buildPickerRows,
  initialContainerKey,
  localArchiveContentKey,
  isArchiveRow
} from './buildPickerRows';
import type { PickerSource } from './pickerTypes';
import type { ContentDetailFile } from '../../types/contentDetail';

const file = (name: string, size = 10) => new File(['x'.repeat(size)], name);
const video = (fileIndex: number, fileName: string | null): ContentDetailFile => ({
  fileIndex,
  fileName,
  length: 1000,
  fileSize: 500
});

function makeSource(overrides: Partial<PickerSource> = {}): PickerSource {
  return { slotId: 's1', localFiles: [], zipContents: new Map(), ...overrides };
}

describe('buildPickerRows（最上位）', () => {
  it('手元ファイルを種類別の行にし、画像・動画・音声だけ pickable', () => {
    const rows = buildPickerRows(
      makeSource({ localFiles: [file('a.jpg'), file('b.mp4'), file('c.mp3'), file('d.txt')] }),
      null,
      ''
    );
    expect(rows.map((r) => [r.kind, r.pickable])).toEqual([
      ['local-file', true],
      ['local-file', true],
      ['local-file', true],
      ['local-file', false]
    ]);
    expect(rows.map((r) => r.kind === 'local-file' && r.media)).toEqual([
      'image',
      'video',
      'audio',
      'other'
    ]);
  });

  it('書庫（zip / pdf）は local-archive 行・件数は zipContents から・未展開は null', () => {
    const zip = file('book.cbz');
    const pdf = file('doc.pdf');
    const zipContents = new Map([
      [localArchiveContentKey('s1', zip), [{ name: 'p1.jpg', size: 1 }]]
    ]);
    const rows = buildPickerRows(makeSource({ localFiles: [zip, pdf], zipContents }), null, '');
    expect(rows.map((r) => r.kind)).toEqual(['local-archive', 'local-archive']);
    expect(rows.every((r) => !r.pickable && isArchiveRow(r))).toBe(true);
    expect(rows.map((r) => r.kind === 'local-archive' && r.entryCount)).toEqual([1, null]);
  });

  it('自然順（2 < 10）で、サーバーの行が手元より先', () => {
    const rows = buildPickerRows(
      makeSource({
        localFiles: [file('10.jpg'), file('2.jpg')],
        serverArchives: [{ contentId: 7, fileName: 'z.cbz', entries: [] }],
        serverVideos: { contentId: 9, files: [video(0, 'v.mp4')] }
      }),
      null,
      ''
    );
    expect(rows.map((r) => r.name)).toEqual(['v.mp4', 'z.cbz', '2.jpg', '10.jpg']);
    expect(rows.map((r) => r.kind)).toEqual([
      'server-video',
      'server-archive',
      'local-file',
      'local-file'
    ]);
  });

  it('サーバー動画: fileName が null なら「ファイル N」・サイズと fileIndex を持つ', () => {
    const [row] = buildPickerRows(
      makeSource({ serverVideos: { contentId: 9, files: [video(2, null)] } }),
      null,
      ''
    );
    expect(row).toMatchObject({
      kind: 'server-video',
      name: 'ファイル 3',
      size: 500,
      fileIndex: 2,
      contentId: 9,
      pickable: true
    });
  });

  it('key は行ごとに一意で、同じ入力なら同じ', () => {
    const src = makeSource({
      localFiles: [file('a.jpg'), file('b.jpg')],
      serverArchives: [{ contentId: 1, fileName: 'a.jpg', entries: [] }],
      serverVideos: { contentId: 2, files: [video(0, 'a.jpg'), video(1, 'b.jpg')] }
    });
    const keys = buildPickerRows(src, null, '').map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(buildPickerRows(src, null, '').map((r) => r.key)).toEqual(keys);
  });

  it('絞り込みは名前の部分一致でかなを区別しない', () => {
    const rows = buildPickerRows(
      makeSource({ localFiles: [file('ひらがな.jpg'), file('other.jpg')] }),
      null,
      'ヒラガナ'
    );
    expect(rows.map((r) => r.name)).toEqual(['ひらがな.jpg']);
  });

  it('空白だけの絞り込みは全件', () => {
    const rows = buildPickerRows(makeSource({ localFiles: [file('a.jpg')] }), null, '  ');
    expect(rows).toHaveLength(1);
  });
});

describe('buildPickerRows（書庫の中）', () => {
  const zip = file('book.cbz');
  const zipContents = new Map([
    [
      localArchiveContentKey('s1', zip),
      [
        { name: 'p10.jpg', size: 3 },
        { name: 'p2.jpg', size: 4 },
        { name: 'readme.txt', size: 1 },
        { name: 'ページ 1', size: 0, pdfPage: 1 }
      ]
    ]
  ]);
  const source = makeSource({ localFiles: [zip], zipContents });
  const containerKey = buildPickerRows(source, null, '')[0].key;

  it('手元書庫: エントリ行（自然順）・画像と PDF ページだけ pickable・PDF ページのサイズは null', () => {
    const rows = buildPickerRows(source, containerKey, '');
    expect(rows.map((r) => r.name)).toEqual(['p2.jpg', 'p10.jpg', 'readme.txt', 'ページ 1']);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName['p2.jpg']).toMatchObject({ kind: 'local-entry', pickable: true, size: 4 });
    expect(byName['readme.txt'].pickable).toBe(false);
    expect(byName['ページ 1']).toMatchObject({ pickable: true, size: null });
  });

  it('手元書庫の中の絞り込み', () => {
    expect(buildPickerRows(source, containerKey, 'p2').map((r) => r.name)).toEqual(['p2.jpg']);
  });

  it('サーバー書庫: page 付きのページ行', () => {
    const src = makeSource({
      serverArchives: [
        {
          contentId: 5,
          fileName: 'a.cbz',
          entries: [
            { name: 'p10.jpg', size: 100, page: 10 },
            { name: 'p2.jpg', size: 0, page: 2 }
          ]
        }
      ]
    });
    const rows = buildPickerRows(src, 'sa:5', '');
    expect(rows).toMatchObject([
      { kind: 'server-page', page: 2, size: null, pickable: true, contentId: 5 },
      { kind: 'server-page', page: 10, size: 100 }
    ]);
  });

  it('知らない containerKey は空', () => {
    expect(buildPickerRows(source, 'nope', '')).toEqual([]);
  });
});

describe('initialContainerKey', () => {
  it('書庫 1 つだけ（手元）→ その key', () => {
    const src = makeSource({ localFiles: [file('a.cbz')] });
    expect(initialContainerKey(src)).toBe(buildPickerRows(src, null, '')[0].key);
  });
  it('サーバー書庫 1 つだけ → その key', () => {
    const src = makeSource({ serverArchives: [{ contentId: 3, fileName: 'a.cbz', entries: [] }] });
    expect(initialContainerKey(src)).toBe('sa:3');
  });
  it('他に行があれば null', () => {
    expect(
      initialContainerKey(makeSource({ localFiles: [file('a.cbz'), file('b.jpg')] }))
    ).toBeNull();
  });
  it('書庫が 2 つなら null', () => {
    expect(
      initialContainerKey(makeSource({ localFiles: [file('a.cbz'), file('b.zip')] }))
    ).toBeNull();
  });
  it('行が 1 つでも書庫でなければ null / 空も null', () => {
    expect(initialContainerKey(makeSource({ localFiles: [file('a.jpg')] }))).toBeNull();
    expect(initialContainerKey(makeSource())).toBeNull();
  });
});
