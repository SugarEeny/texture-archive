import { describe, it, expect, vi } from 'vitest';
import { resolveTaRef } from './resolveTaRef';
import type { TaResolveContext } from './resolveTaRef';

type Member = TaResolveContext['members'][number];

const FILES = [
  { fileIndex: 0, fileName: 'a.mp4' },
  { fileIndex: 1, fileName: 'b.mp4' },
  { fileIndex: 2, fileName: null }
];

/** 既定は「3ページ・3ファイルある manga（id 42）」 */
const mem = (overrides: Partial<Member> = {}): Member => ({
  id: 42,
  contentTypeId: 'manga',
  totalPages: 3,
  files: FILES,
  ...overrides
});

/** 本体 = 42。members は渡した作品だけ（既定は 42 のみ） */
function createCtx(members: Member[] = [mem()], mainContentId = 42): TaResolveContext {
  return {
    mainContentId,
    members,
    pageUrl: vi.fn((id: number, page: number) => `/api/contents/${id}/page/${page}?q=light`)
  };
}

const page = (n: number) => ({ kind: 'page', page: n }) as const;
const file = (n: number) => ({ kind: 'file', fileIndex: n }) as const;
const inContent = (contentId: number, inner: ReturnType<typeof page> | ReturnType<typeof file>) =>
  ({ kind: 'content', contentId, inner }) as const;

describe('resolveTaRef / 画像系（manga・cg・image）', () => {
  it.each(['manga', 'cg', 'image'])('%s の page 参照は画像として解決する', (contentTypeId) => {
    const ctx = createCtx([mem({ contentTypeId })]);
    expect(resolveTaRef(page(2), ctx)).toEqual({
      kind: 'image',
      src: '/api/contents/42/page/2?q=light'
    });
  });

  it('URL は pageUrl ビルダー経由で組み立てる（?v= のキャッシュバストを落とさないため）', () => {
    const pageUrl = vi.fn(() => '/api/contents/42/page/2?q=light&v=999');
    const ctx = { ...createCtx(), pageUrl };

    const media = resolveTaRef(page(2), ctx);

    expect(pageUrl).toHaveBeenCalledTimes(1);
    expect(pageUrl).toHaveBeenCalledWith(42, 2, 'light');
    expect(media).toEqual({ kind: 'image', src: '/api/contents/42/page/2?q=light&v=999' });
  });

  it.each(['manga', 'cg', 'image'])('%s の file 参照は解決しない', (contentTypeId) => {
    expect(resolveTaRef(file(0), createCtx([mem({ contentTypeId })]))).toBeNull();
  });
});

describe('resolveTaRef / 動画・音声・文書', () => {
  it('video の file 参照は動画として解決する', () => {
    const ctx = createCtx([mem({ contentTypeId: 'video' })]);
    expect(resolveTaRef(file(1), ctx)).toEqual({
      kind: 'video',
      src: '/api/contents/42/video/file?fileIndex=1'
    });
  });

  it.each(['voice', 'audio'])('%s の file 参照は音声として解決する', (contentTypeId) => {
    const ctx = createCtx([mem({ contentTypeId })]);
    expect(resolveTaRef(file(0), ctx)).toEqual({
      kind: 'audio',
      src: '/api/contents/42/audio/file?fileIndex=0'
    });
  });

  it.each(['novel', 'files'])('%s の file 参照はダウンロードとして解決する', (contentTypeId) => {
    const ctx = createCtx([mem({ contentTypeId })]);
    expect(resolveTaRef(file(1), ctx)).toEqual({
      kind: 'download',
      href: '/api/contents/42/document/file?fileIndex=1',
      fileName: 'b.mp4'
    });
  });

  it('保存名も元の名前も無いダウンロードの fileName は null', () => {
    const ctx = createCtx([mem({ contentTypeId: 'novel' })]);
    expect(resolveTaRef(file(2), ctx)).toEqual({
      kind: 'download',
      href: '/api/contents/42/document/file?fileIndex=2',
      fileName: null
    });
  });

  it('ダウンロードの fileName は元の名前を優先し、無ければ保存名', () => {
    const ctx = createCtx([
      mem({
        contentTypeId: 'files',
        files: [
          { fileIndex: 0, fileName: '0001.zip', originalName: '壁紙.zip' },
          { fileIndex: 1, fileName: '0002.zip', originalName: null },
          { fileIndex: 2, fileName: '0003.zip', originalName: '  ' }
        ]
      })
    ]);
    const nameOf = (fileIndex: number) => {
      const media = resolveTaRef(file(fileIndex), ctx);
      return media?.kind === 'download' ? media.fileName : undefined;
    };
    expect(nameOf(0)).toBe('壁紙.zip');
    expect(nameOf(1)).toBe('0002.zip');
    expect(nameOf(2)).toBe('0003.zip');
  });

  it.each(['video', 'voice', 'audio', 'novel', 'files'])(
    '%s の page 参照は解決しない',
    (contentTypeId) => {
      const ctx = createCtx([mem({ contentTypeId, totalPages: 10 })]);
      expect(resolveTaRef(page(1), ctx)).toBeNull();
      expect(ctx.pageUrl).not.toHaveBeenCalled();
    }
  );
});

describe('resolveTaRef / 未知の作品形式', () => {
  it.each([
    ['page', page(1)],
    ['file', file(0)]
  ])('未知の種別では %s 参照を解決しない', (_name, ref) => {
    const ctx = createCtx([mem({ contentTypeId: 'web', totalPages: 10 })]);
    expect(resolveTaRef(ref, ctx)).toBeNull();
  });
});

describe('resolveTaRef / 範囲検査', () => {
  it('totalPages を超えるページは解決しない', () => {
    const ctx = createCtx();
    expect(resolveTaRef(page(4), ctx)).toBeNull();
    expect(ctx.pageUrl).not.toHaveBeenCalled();
  });

  it('totalPages ちょうどのページは解決する', () => {
    expect(resolveTaRef(page(3), createCtx())).toEqual({
      kind: 'image',
      src: '/api/contents/42/page/3?q=light'
    });
  });

  it('totalPages が 0（非ビューア対応 or 未確定）なら常に解決しない', () => {
    const ctx = createCtx([mem({ totalPages: 0 })]);
    expect(resolveTaRef(page(1), ctx)).toBeNull();
    expect(ctx.pageUrl).not.toHaveBeenCalled();
  });

  it('0 以下のページは解決しない', () => {
    expect(resolveTaRef(page(0), createCtx())).toBeNull();
  });

  it('files に無い fileIndex は解決しない', () => {
    expect(resolveTaRef(file(3), createCtx([mem({ contentTypeId: 'video' })]))).toBeNull();
  });

  it('files が空なら file 参照は解決しない', () => {
    expect(
      resolveTaRef(file(0), createCtx([mem({ contentTypeId: 'audio', files: [] })]))
    ).toBeNull();
  });

  it('fileIndex は配列の位置ではなく値で突き合わせる', () => {
    const ctx = createCtx([
      mem({ contentTypeId: 'video', files: [{ fileIndex: 5, fileName: 'e.mp4' }] })
    ]);
    expect(resolveTaRef(file(0), ctx)).toBeNull();
    expect(resolveTaRef(file(5), ctx)).toEqual({
      kind: 'video',
      src: '/api/contents/42/video/file?fileIndex=5'
    });
  });
});

describe('resolveTaRef / 家族（短い形は本体、ta:content は家族の作品）', () => {
  // 本体 = 42（manga 3 ページ）。51 = バリアント manga（2 ページ）、50 = バリアント files
  const family = [
    mem(),
    mem({ id: 51, totalPages: 2 }),
    mem({
      id: 50,
      contentTypeId: 'files',
      totalPages: 0,
      files: [{ fileIndex: 0, fileName: '0001.zip', originalName: '壁紙.zip' }]
    })
  ];

  it('短い形は記事の家族の本体を指す（開いている記事が子でも同じ）', () => {
    // 子の記事 (id 99) を開いていても mainContentId は 42
    const ctx = createCtx(family, 42);
    expect(resolveTaRef(page(2), ctx)).toEqual({
      kind: 'image',
      src: '/api/contents/42/page/2?q=light'
    });
  });

  it('本体が記事（ページもファイルも無い）なら短い形は null', () => {
    const ctx = createCtx(
      [mem({ contentTypeId: 'article', totalPages: 0, files: [] }), mem({ id: 51, totalPages: 2 })],
      42
    );
    expect(resolveTaRef(page(1), ctx)).toBeNull();
    expect(resolveTaRef(file(0), ctx)).toBeNull();
  });

  it('ta:content で本体を明示しても短い形と同じに解決する', () => {
    const ctx = createCtx(family);
    expect(resolveTaRef(inContent(42, page(2)), ctx)).toEqual(resolveTaRef(page(2), ctx));
  });

  it('バリアントのページが引ける。範囲はそのバリアントのページ数で確かめる', () => {
    const ctx = createCtx(family);
    expect(resolveTaRef(inContent(51, page(2)), ctx)).toEqual({
      kind: 'image',
      src: '/api/contents/51/page/2?q=light'
    });
    expect(resolveTaRef(inContent(51, page(3)), ctx)).toBeNull();
  });

  it('バリアントのファイルが引ける。範囲外のファイルは null', () => {
    const ctx = createCtx(family);
    expect(resolveTaRef(inContent(50, file(0)), ctx)).toEqual({
      kind: 'download',
      href: '/api/contents/50/document/file?fileIndex=0',
      fileName: '壁紙.zip'
    });
    expect(resolveTaRef(inContent(50, file(1)), ctx)).toBeNull();
  });

  it('作品形式に合わない種別は null', () => {
    const ctx = createCtx(family);
    expect(resolveTaRef(inContent(50, page(1)), ctx)).toBeNull();
    expect(resolveTaRef(inContent(51, file(0)), ctx)).toBeNull();
  });

  it('家族に居ない ID（視聴制限で見えない作品を含む）は null', () => {
    const ctx = createCtx(family);
    expect(resolveTaRef(inContent(999, page(1)), ctx)).toBeNull();
    expect(ctx.pageUrl).not.toHaveBeenCalled();
  });
});
