import { describe, it, expect } from 'vitest';
import { isCurrentRow } from './isCurrentRow';
import { buildPickerRows } from './buildPickerRows';

const f = new File(['x'], 'a.jpg');
const rows = buildPickerRows(
  {
    slotId: 's',
    localFiles: [f],
    zipContents: new Map(),
    serverVideos: {
      contentId: 1,
      files: [{ fileIndex: 2, fileName: 'v.mp4', length: 1, fileSize: 1 }]
    },
    serverArchives: [
      { contentId: 3, fileName: 'z.cbz', entries: [{ name: 'p.jpg', size: 1, page: 1 }] }
    ]
  },
  null,
  ''
);
const byKind = (k: string) => rows.find((r) => r.kind === k)!;

describe('isCurrentRow', () => {
  it('current が無ければ false', () => expect(isCurrentRow(byKind('local-file'))).toBe(false));
  it('手元ファイルは File 参照の一致', () => {
    expect(isCurrentRow(byKind('local-file'), { file: f })).toBe(true);
    expect(isCurrentRow(byKind('local-file'), { file: new File(['x'], 'a.jpg') })).toBe(false);
  });
  it('サーバー動画は frame.fileIndex の一致', () => {
    expect(isCurrentRow(byKind('server-video'), { frame: { fileIndex: 2, ms: 0 } })).toBe(true);
    expect(isCurrentRow(byKind('server-video'), { frame: { fileIndex: 1, ms: 0 } })).toBe(false);
  });
  it('サーバーページは entryName の一致・書庫の行は常に false', () => {
    const page = buildPickerRows(
      {
        slotId: 's',
        localFiles: [],
        zipContents: new Map(),
        serverArchives: [
          { contentId: 3, fileName: 'z.cbz', entries: [{ name: 'p.jpg', size: 1, page: 1 }] }
        ]
      },
      'sa:3',
      ''
    )[0];
    expect(isCurrentRow(page, { entryName: 'p.jpg' })).toBe(true);
    expect(isCurrentRow(byKind('server-archive'), { entryName: 'z.cbz', file: f })).toBe(false);
  });
  it('entrySource があれば、手元のエントリは local・サーバーのページは server の時だけ名前で一致する', () => {
    const local = buildPickerRows(
      {
        slotId: 's',
        localFiles: [new File(['x'], 'a.zip')],
        zipContents: new Map([['s_a.zip_1', [{ name: 'p.jpg', size: 1 }]]])
      },
      'la:s_a.zip_1',
      ''
    );
    const server = buildPickerRows(
      {
        slotId: 's',
        localFiles: [],
        zipContents: new Map(),
        serverArchives: [
          { contentId: 3, fileName: 'z.cbz', entries: [{ name: 'p.jpg', size: 1, page: 1 }] }
        ]
      },
      'sa:3',
      ''
    );
    const localEntry = local.find((r) => r.kind === 'local-entry');
    expect(localEntry).toBeDefined();
    expect(isCurrentRow(localEntry!, { entryName: 'p.jpg', entrySource: 'local' })).toBe(true);
    expect(isCurrentRow(localEntry!, { entryName: 'p.jpg', entrySource: 'server' })).toBe(false);
    expect(isCurrentRow(server[0], { entryName: 'p.jpg', entrySource: 'server' })).toBe(true);
    expect(isCurrentRow(server[0], { entryName: 'p.jpg', entrySource: 'local' })).toBe(false);
    // 未指定なら従来どおり両方と照合（追加ページの互換）
    expect(isCurrentRow(localEntry!, { entryName: 'p.jpg' })).toBe(true);
    expect(isCurrentRow(server[0], { entryName: 'p.jpg' })).toBe(true);
  });
});
