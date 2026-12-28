import { describe, expect, it } from 'vitest';
import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import type { MetadataPatch } from '../fileMetadata/applyMetadataImport';
import {
  applyThumbnailChoice,
  articleRefLimitsOf,
  buildThumbnailCandidates,
  collectedFilesPickCardCaption,
  imagesPreviewUrlOf,
  toSlotCollectedFilesByKind,
  toThumbnailPickOptions
} from './collectedFilesImport';

describe('collectedFilesPickCardCaption', () => {
  it('images は「画像N枚のうち先頭」', () => {
    expect(collectedFilesPickCardCaption({ kind: 'images', fileCount: 40 })).toBe(
      '画像40枚のうち先頭'
    );
  });

  it('text は「本文N件のうち先頭」', () => {
    expect(collectedFilesPickCardCaption({ kind: 'text', fileCount: 1 })).toBe('本文1件のうち先頭');
  });
});

describe('buildThumbnailCandidates', () => {
  it('両方あれば拡張が既定で先頭、作品ファイルが2番目', () => {
    const result = buildThumbnailCandidates({
      extensionThumbnailUrl: '/api/inbox/collected/12/thumbnail',
      filesPreviewUrl: '/api/inbox/collected/12/files/0'
    });
    expect(result).toEqual({
      candidates: [
        { source: 'extension', url: '/api/inbox/collected/12/thumbnail' },
        { source: 'files', url: '/api/inbox/collected/12/files/0' }
      ],
      defaultSource: 'extension'
    });
  });

  it('拡張が無ければ作品ファイルの1枚目が既定', () => {
    const result = buildThumbnailCandidates({
      extensionThumbnailUrl: null,
      filesPreviewUrl: '/api/inbox/collected/12/files/0'
    });
    expect(result).toEqual({
      candidates: [{ source: 'files', url: '/api/inbox/collected/12/files/0' }],
      defaultSource: 'files'
    });
  });

  it('作品ファイルの1枚目が無ければ拡張だけ（ピックカードにならない）', () => {
    const result = buildThumbnailCandidates({
      extensionThumbnailUrl: '/api/inbox/collected/12/thumbnail',
      filesPreviewUrl: null
    });
    expect(result).toEqual({
      candidates: [{ source: 'extension', url: '/api/inbox/collected/12/thumbnail' }],
      defaultSource: 'extension'
    });
  });

  it('どちらも無ければ候補ゼロ・既定 null', () => {
    expect(
      buildThumbnailCandidates({ extensionThumbnailUrl: null, filesPreviewUrl: undefined })
    ).toEqual({
      candidates: [],
      defaultSource: null
    });
  });

  it('1 枚目が undefined でも拡張だけなら候補に出す', () => {
    const result = buildThumbnailCandidates({
      extensionThumbnailUrl: '/api/inbox/collected/12/thumbnail',
      filesPreviewUrl: undefined
    });
    expect(result.defaultSource).toBe('extension');
  });
});

describe('applyThumbnailChoice', () => {
  const patch: MetadataPatch = { thumbnailUrl: '/api/inbox/collected/12/thumbnail', title: 'X' };

  it('extension を選んだときはパッチをそのまま返す', () => {
    expect(applyThumbnailChoice(patch, 'extension', '/api/inbox/collected/12/files/0')).toBe(patch);
  });

  it('files を選んだときは作品ファイルの1枚目に差し替える', () => {
    expect(applyThumbnailChoice(patch, 'files', '/api/inbox/collected/12/files/0')).toEqual({
      ...patch,
      thumbnailUrl: '/api/inbox/collected/12/files/0'
    });
  });

  it('files を選んでも previewUrl が無ければ何もしない', () => {
    expect(applyThumbnailChoice(patch, 'files', null)).toBe(patch);
  });

  it('files を選んでも URL が undefined なら何もしない', () => {
    expect(applyThumbnailChoice(patch, 'files', undefined)).toBe(patch);
  });
});

describe('toThumbnailPickOptions', () => {
  // ピックカードは題と添え書きを持つ形で受ける。候補の並び（拡張が先）はそのまま保つ
  it('候補ごとに題と添え書きを付ける', () => {
    const files = { kind: 'images' as const, fileCount: 40 };
    const options = toThumbnailPickOptions(
      [
        { source: 'extension', url: '/api/inbox/collected/12/thumbnail' },
        { source: 'files', url: '/api/inbox/collected/12/files/0' }
      ],
      files
    );

    expect(options).toEqual([
      {
        source: 'extension',
        url: '/api/inbox/collected/12/thumbnail',
        title: '拡張のサムネイル',
        caption: '採録に添付'
      },
      {
        source: 'files',
        url: '/api/inbox/collected/12/files/0',
        title: '作品ファイル 1枚目',
        caption: '画像40枚のうち先頭'
      }
    ]);
  });
});

describe('toSlotCollectedFilesByKind', () => {
  const base = { collectedId: 12, platformName: 'サンプル書店', externalId: 'SB-014820' };
  type Group = CollectedFilesDetail['groups'][number];

  function groupOf(
    kind: Group['kind'],
    setId: number,
    overrides: Partial<NonNullable<Group['complete']>> = {}
  ): Group {
    return {
      kind,
      pending: null,
      complete: {
        setId,
        kind,
        fileCount: 2,
        totalBytes: 100,
        completedAt: '2026-09-24T10:45:00.000Z',
        imported: null,
        files: [
          { index: 0, name: 'a.MP3', bytes: 60 },
          { index: 1, name: 'b.wav', bytes: 40 }
        ],
        missing: [],
        ...overrides
      }
    };
  }

  const detailOf = (groups: Group[]): CollectedFilesDetail => ({
    groups
  });

  it('kind の群から引いて CollectedSlotFiles を作る', () => {
    const detail = detailOf([groupOf('images', 1), groupOf('audio', 2)]);
    expect(toSlotCollectedFilesByKind(detail, { ...base, setId: 2, kind: 'audio' })).toEqual({
      ok: true,
      value: {
        ...base,
        setId: 2,
        kind: 'audio',
        fileCount: 2,
        totalBytes: 100,
        exts: ['mp3', 'wav']
      }
    });
  });

  it('images の束は出せる画像の先頭の位置と、無いときの形式ラベルを持つ', () => {
    const images = (names: string[]) =>
      toSlotCollectedFilesByKind(
        detailOf([
          groupOf('images', 1, {
            files: names.map((name, index) => ({ index, name, bytes: 1 }))
          })
        ]),
        { ...base, setId: 1, kind: 'images' }
      );
    expect(images(['0001.psd', '0002.png'])).toMatchObject({
      ok: true,
      value: { previewIndex: 1, formatLabel: null }
    });
    expect(images(['0001.clip'])).toMatchObject({
      ok: true,
      value: { previewIndex: null, formatLabel: 'CLIP' }
    });
  });

  it('その kind の群が無い・complete が無ければ notFound', () => {
    expect(
      toSlotCollectedFilesByKind(detailOf([groupOf('images', 1)]), {
        ...base,
        setId: 2,
        kind: 'audio'
      })
    ).toEqual({ ok: false, reason: 'notFound' });
    const pendingOnly: Group = { kind: 'audio', complete: null, pending: null };
    expect(
      toSlotCollectedFilesByKind(detailOf([pendingOnly]), { ...base, setId: 2, kind: 'audio' })
    ).toEqual({ ok: false, reason: 'notFound' });
  });

  it('状態を kind ごとに返す: setMismatch / imported / missing', () => {
    const groups = [
      groupOf('images', 1),
      groupOf('audio', 2, { imported: { contentId: 5, at: 'x' } }),
      groupOf('video', 3, { missing: [1] })
    ];
    const run = (setId: number, kind: Group['kind']) =>
      toSlotCollectedFilesByKind(detailOf(groups), { ...base, setId, kind });
    expect(run(9, 'images')).toEqual({ ok: false, reason: 'setMismatch' });
    expect(run(2, 'audio')).toEqual({ ok: false, reason: 'imported' });
    expect(run(3, 'video')).toEqual({ ok: false, reason: 'missing' });
    expect(run(1, 'images').ok).toBe(true);
  });
});

describe('imagesPreviewUrlOf', () => {
  const set = (
    kind: 'images' | 'audio',
    status: 'ready' | 'receiving' | 'imported',
    setId = 1
  ) => ({ collectedId: 12, setId, kind, fileCount: 2, totalBytes: 10, status });

  it('完了・未取り込みの images の束があれば、その 1 枚目の URL（kind 指定付き）', () => {
    const url = imagesPreviewUrlOf([set('audio', 'ready', 2), set('images', 'ready')]);
    expect(url).toContain('/inbox/collected/12/files/0');
    expect(url).toContain('kind=images');
  });

  it('images の束が無い・受信中・取り込み済みなら null', () => {
    expect(imagesPreviewUrlOf([set('audio', 'ready')])).toBeNull();
    expect(imagesPreviewUrlOf([set('images', 'receiving')])).toBeNull();
    expect(imagesPreviewUrlOf([set('images', 'imported')])).toBeNull();
    expect(imagesPreviewUrlOf(undefined)).toBeNull();
  });

  it('ファイル名が分かる束は、表示できる画像の先頭を指す（psd / clip は飛ばす）', () => {
    const url = imagesPreviewUrlOf([
      { ...set('images', 'ready'), fileNames: ['0001.psd', '0002.clip', '0003.png'] }
    ]);
    expect(url).toContain('/inbox/collected/12/files/2');
    expect(url).toContain('kind=images');
  });

  it('表示できる画像が 1 枚も無い束（psd / clip だけ）は null', () => {
    expect(
      imagesPreviewUrlOf([{ ...set('images', 'ready'), fileNames: ['0001.psd', '0002.clip'] }])
    ).toBeNull();
  });
});

describe('articleRefLimitsOf', () => {
  const set = (
    kind: 'images' | 'audio' | 'text',
    fileCount: number,
    status: 'ready' | 'receiving' | 'imported' = 'ready'
  ) => ({
    collectedId: 12,
    setId: 1,
    kind,
    fileCount,
    totalBytes: 10,
    status
  });

  it('参照を持てる種類（画像・動画・音声・その他）の束の枚数を kind ごとに返す', () => {
    expect(articleRefLimitsOf([set('images', 5), set('audio', 2)])).toEqual({
      images: 5,
      audio: 2
    });
  });

  it('本文（text）は参照の対象外。束が無ければ空', () => {
    expect(articleRefLimitsOf([set('text', 3)])).toEqual({});
    expect(articleRefLimitsOf(undefined)).toEqual({});
  });

  it('受信中・取り込み済みの束も、宣言された枚数で数える（本文の参照は束が揃ってから解決される）', () => {
    expect(articleRefLimitsOf([set('images', 4, 'receiving')])).toEqual({ images: 4 });
  });
});
