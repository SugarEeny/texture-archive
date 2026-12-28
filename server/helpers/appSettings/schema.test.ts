// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  appSettingsSchema,
  completionListSchema,
  viewerSettingsSchema,
  defaultTextViewerSurface,
  defaultViewerImageCommon,
  contentsViewSchema,
  defaultContentsView,
  defaultContentsViewTile,
  statsSettingsSchema,
  defaultStatsSettings,
  duplicatesSettingsSchema,
  fingerprintOnUploadSchema,
  defaultDuplicatesSettings,
  uploadsSettingsSchema,
  defaultUploadsSettings
} from './schema';
import { defaultAppSettings } from './defaults';
import { COLLECTED_FILE_KIND_LIMITS } from '../inbox/files/collectedFilesSchema';
import { COLLECTED_FILE_KIND_VARIANT_OPTIONS } from '../../../src/utils/collected/collectedFileKinds';

const validSurface = { direction: 'rtl', layout: 'spread', imageGap: 0 };
const validViewer = {
  manga: {
    pc: { direction: 'rtl', layout: 'spread', imageGap: 0 },
    sp: { direction: 'rtl', layout: 'single', imageGap: 0 }
  },
  cg: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0 },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0 }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0 },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0 }
  }
};

const validFull = {
  version: 15,
  video: { preferredCodec: 'h264' },
  completionLists: []
};

// viewer は v15 で appSettings から外れ、ユーザー個人の設定になった。
// ここでは viewerSettingsSchema を直接検証する（形の仕様は変わっていない）
const validFullWithViewer = { ...validFull, viewer: validViewer };

const validTextSurface = {
  writingMode: 'vertical',
  fontFamily: 'gothic',
  fontSize: 20,
  lineHeight: 2.0,
  pageMargin: 32,
  theme: 'sepia',
  ruby: false,
  pageMode: 'scroll',
  progressDisplay: 'percent',
  infoTopLeft: 'none',
  infoTopCenter: 'title',
  infoTopRight: 'page',
  infoBottomLeft: 'title',
  infoBottomCenter: 'none',
  infoBottomRight: 'clock'
};

describe('appSettingsSchema', () => {
  it('defaultAppSettings が往復で通る', () => {
    expect(appSettingsSchema.safeParse(defaultAppSettings).success).toBe(true);
  });

  it('完全形の正常値が通る', () => {
    expect(appSettingsSchema.safeParse(validFull).success).toBe(true);
  });

  it('空オブジェクトは失敗', () => {
    expect(appSettingsSchema.safeParse({}).success).toBe(false);
  });

  it('version=4 は失敗（literal(10) 制約）', () => {
    const result = appSettingsSchema.safeParse({ ...validFull, version: 4 });
    expect(result.success).toBe(false);
  });

  it('version=8 は失敗（literal(10) 制約 = migrate を必ず通す）', () => {
    const result = appSettingsSchema.safeParse({ ...validFull, version: 8 });
    expect(result.success).toBe(false);
  });

  it('direction 不正値は失敗（surface 単位）', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        manga: {
          ...validFullWithViewer.viewer.manga,
          pc: { ...validSurface, direction: 'diagonal' }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('direction: ttb が通る', () => {
    const valid = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        image: {
          pc: { direction: 'ttb', layout: 'single', imageGap: 0 },
          sp: { direction: 'ttb', layout: 'single', imageGap: 0 }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(valid.viewer).success).toBe(true);
  });

  it('layout 不正値は失敗（surface 単位）', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        cg: {
          ...validFullWithViewer.viewer.cg,
          pc: { ...validFullWithViewer.viewer.cg.pc, layout: 'continuous' }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.manga 欠損は失敗', () => {
    const { manga: _manga, ...viewerWithoutManga } = validFullWithViewer.viewer;
    expect(appSettingsSchema.safeParse({ ...validFull, viewer: viewerWithoutManga }).success).toBe(
      false
    );
  });

  it('viewer.cg 欠損は失敗', () => {
    const { cg: _cg, ...viewerWithoutCg } = validFullWithViewer.viewer;
    expect(appSettingsSchema.safeParse({ ...validFull, viewer: viewerWithoutCg }).success).toBe(
      false
    );
  });

  it('viewer.image 欠損は失敗', () => {
    const { image: _image, ...viewerWithoutImage } = validFullWithViewer.viewer;
    expect(appSettingsSchema.safeParse({ ...validFull, viewer: viewerWithoutImage }).success).toBe(
      false
    );
  });

  it('viewer.manga.pc 欠損は失敗', () => {
    const { pc: _pc, ...spOnly } = validFullWithViewer.viewer.manga;
    const bad = { ...validFull, viewer: { ...validFullWithViewer.viewer, manga: spOnly } };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.manga.sp 欠損は失敗', () => {
    const { sp: _sp, ...pcOnly } = validFullWithViewer.viewer.manga;
    const bad = { ...validFull, viewer: { ...validFullWithViewer.viewer, manga: pcOnly } };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('surface 余剰キー（strict）は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        manga: { ...validFullWithViewer.viewer.manga, pc: { ...validSurface, unexpected: true } }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('余剰キー（unknown フィールド）は .strict() で失敗', () => {
    const extra = { ...validFull, unexpected: true };
    expect(appSettingsSchema.safeParse(extra).success).toBe(false);
  });

  it('pageMode: paged が通る', () => {
    const valid = {
      ...validFull,
      viewer: {
        manga: {
          pc: { ...validSurface, pageMode: 'paged' },
          sp: { ...validSurface, layout: 'single', pageMode: 'paged' }
        },
        cg: {
          pc: { ...validFullWithViewer.viewer.cg.pc, pageMode: 'paged' },
          sp: { ...validFullWithViewer.viewer.cg.sp, pageMode: 'paged' }
        },
        image: {
          pc: { ...validFullWithViewer.viewer.image.pc, pageMode: 'paged' },
          sp: { ...validFullWithViewer.viewer.image.sp, pageMode: 'paged' }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(valid.viewer).success).toBe(true);
  });

  it('pageMode: scroll が通る', () => {
    const valid = {
      ...validFull,
      viewer: {
        manga: {
          pc: { ...validSurface, pageMode: 'scroll' },
          sp: { ...validSurface, layout: 'single', pageMode: 'scroll' }
        },
        cg: {
          pc: { ...validFullWithViewer.viewer.cg.pc, pageMode: 'scroll' },
          sp: { ...validFullWithViewer.viewer.cg.sp, pageMode: 'scroll' }
        },
        image: {
          pc: { ...validFullWithViewer.viewer.image.pc, pageMode: 'scroll' },
          sp: { ...validFullWithViewer.viewer.image.sp, pageMode: 'scroll' }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(valid.viewer).success).toBe(true);
  });

  it('directionSource（綴じ方向の優先）は user / content が通り、そのまま返る', () => {
    for (const directionSource of ['user', 'content'] as const) {
      const viewer = {
        ...validFullWithViewer.viewer,
        manga: {
          ...validFullWithViewer.viewer.manga,
          pc: { ...validSurface, directionSource }
        }
      };
      const result = viewerSettingsSchema.safeParse(viewer);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.manga.pc.directionSource).toBe(directionSource);
    }
  });

  it('directionSource 省略時は補完せず undefined のまま（読む側が user と解釈する）', () => {
    const result = viewerSettingsSchema.safeParse(validFullWithViewer.viewer);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.manga.pc.directionSource).toBeUndefined();
  });

  it('directionSource 不正値は失敗（surface 単位）', () => {
    const viewer = {
      ...validFullWithViewer.viewer,
      manga: {
        ...validFullWithViewer.viewer.manga,
        pc: { ...validSurface, directionSource: 'cbz' }
      }
    };
    expect(viewerSettingsSchema.safeParse(viewer).success).toBe(false);
  });

  it('pageMode 省略時は surface ごとに paged にデフォルト', () => {
    const result = viewerSettingsSchema.safeParse(validFullWithViewer.viewer);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.manga.pc.pageMode).toBe('paged');
      expect(result.data.manga.sp.pageMode).toBe('paged');
    }
  });

  it('pageMode 不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        manga: {
          ...validFullWithViewer.viewer.manga,
          pc: { ...validSurface, pageMode: 'horizontal' }
        }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('旧 scrollMode キーは .strict() で失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validFullWithViewer.viewer,
        manga: { ...validFullWithViewer.viewer.manga, pc: { ...validSurface, scrollMode: 'paged' } }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text 省略時はデフォルトで補完される（旧クライアント PUT 互換）', () => {
    const result = viewerSettingsSchema.safeParse(
      (validFull as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      // 個別フィールドを手書きしない（フィールド追加のたびに壊れるため）
      expect(result.data.text.pc).toEqual(defaultTextViewerSurface);
      expect(result.data.text.sp).toEqual(result.data.text.pc);
    }
  });

  it('viewer.text の正常値が通る', () => {
    const valid = {
      ...validFull,
      viewer: { ...validViewer, text: { pc: validTextSurface, sp: validTextSurface } }
    };
    const result = viewerSettingsSchema.safeParse(
      (valid as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.text.pc.writingMode).toBe('vertical');
      expect(result.data.text.sp.fontSize).toBe(20);
    }
  });

  it('viewer.text の各フィールド省略時は surface 単位でデフォルト補完される', () => {
    const valid = {
      ...validFull,
      viewer: { ...validViewer, text: { pc: {}, sp: { fontSize: 24 } } }
    };
    const result = viewerSettingsSchema.safeParse(
      (valid as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.text.pc.fontSize).toBe(17);
      expect(result.data.text.sp.fontSize).toBe(24);
      expect(result.data.text.sp.theme).toBe('light');
    }
  });

  it('viewer.text の fontSize 範囲外は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, fontSize: 40 }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text の writingMode 不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, writingMode: 'diagonal' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text の余剰キー（strict）は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, unexpected: true }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text の情報表示スロット省略時は6枠のデフォルトで補完される', () => {
    const valid = {
      ...validFull,
      viewer: { ...validViewer, text: { pc: {}, sp: {} } }
    };
    const result = viewerSettingsSchema.safeParse(
      (valid as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      const { pc } = result.data.text;
      // 既定は 上中央=章 / 左下=ページ / 右下=時計、残りは なし
      expect(pc.infoTopLeft).toBe('none');
      expect(pc.infoTopCenter).toBe('chapter');
      expect(pc.infoTopRight).toBe('none');
      expect(pc.infoBottomLeft).toBe('page');
      expect(pc.infoBottomCenter).toBe('none');
      expect(pc.infoBottomRight).toBe('clock');
    }
  });

  it('viewer.text の情報表示スロットの不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, infoTopCenter: 'weather' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text のページ送り方式・進捗表示は省略時にデフォルト補完される（version bump 不要）', () => {
    const valid = {
      ...validFull,
      viewer: { ...validViewer, text: { pc: {}, sp: {} } }
    };
    const result = viewerSettingsSchema.safeParse(
      (valid as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.text.pc.pageMode).toBe('paged');
      // 既定はページ数（どちらのページ送り方式でも切替可能になった）
      expect(result.data.text.pc.progressDisplay).toBe('page');
    }
  });

  it('viewer.text の本文レイアウト・区切り線は省略時にデフォルト補完される（既定は単ページ）', () => {
    const valid = {
      ...validFull,
      viewer: { ...validViewer, text: { pc: {}, sp: {} } }
    };
    const result = viewerSettingsSchema.safeParse(
      (valid as unknown as { viewer?: unknown }).viewer ?? validViewer
    );
    expect(result.success).toBe(true);
    if (result.success) {
      // 既定を single にするのは既存ユーザーの見た目を変えないため
      expect(result.data.text.pc.layout).toBe('single');
      expect(result.data.text.pc.spreadDivider).toBe(true);
    }
  });

  it('viewer.text の本文レイアウトは画像ビューアと同じ enum（見開きを受け付ける）', () => {
    const valid = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, layout: 'spread' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(valid.viewer).success).toBe(true);
  });

  it('viewer.text の本文レイアウトの不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, layout: 'triple' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text のページ送り方式の不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, pageMode: 'infinite' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('viewer.text の進捗表示の不正値は失敗', () => {
    const bad = {
      ...validFull,
      viewer: {
        ...validViewer,
        text: { pc: { ...validTextSurface, progressDisplay: 'ratio' }, sp: validTextSurface }
      }
    };
    expect(viewerSettingsSchema.safeParse(bad.viewer).success).toBe(false);
  });

  it('completionLists が欠損していると失敗', () => {
    const { completionLists: _cl, ...without } = validFull;
    expect(appSettingsSchema.safeParse(without).success).toBe(false);
  });

  it('completionLists に有効なリストが通る', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      completionLists: [
        {
          id: 'abc',
          name: '同じシリーズ',
          relation: 'series',
          enabled: true,
          hideIfEmpty: true,
          showWhen: [],
          limit: 20
        }
      ]
    });
    expect(result.success).toBe(true);
  });

  it('completionLists の relation 不正値は失敗', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      completionLists: [
        {
          id: 'a',
          name: 'x',
          relation: 'unknown',
          enabled: true,
          hideIfEmpty: true,
          showWhen: [],
          limit: 20
        }
      ]
    });
    expect(result.success).toBe(false);
  });

  it('completionLists の showWhen に不正 platformType は失敗', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      completionLists: [
        {
          id: 'a',
          name: 'x',
          relation: 'series',
          enabled: true,
          hideIfEmpty: true,
          showWhen: ['invalid'],
          limit: 20
        }
      ]
    });
    expect(result.success).toBe(false);
  });

  it('completionLists の limit が 0 は失敗', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      completionLists: [
        {
          id: 'a',
          name: 'x',
          relation: 'series',
          enabled: true,
          hideIfEmpty: true,
          showWhen: [],
          limit: 0
        }
      ]
    });
    expect(result.success).toBe(false);
  });
});

describe('viewerSettingsSchema（imageCommon: 拡大時の補間）', () => {
  const rule = (tagId: number, interpolation: string) => ({
    tagId,
    tagTitle: `タグ${tagId}`,
    interpolation
  });

  it('imageCommon 省略時はデフォルトで補完される（旧クライアント PUT 互換）', () => {
    // validViewer は imageCommon を持たない = imageCommon を知らない世代のクライアント
    const result = viewerSettingsSchema.safeParse(validViewer);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.imageCommon).toEqual(defaultViewerImageCommon);
    }
  });

  it('imageCommon が空オブジェクトなら内側のフィールドがデフォルト補完される', () => {
    const result = viewerSettingsSchema.safeParse({ ...validViewer, imageCommon: {} });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.imageCommon.interpolation).toBe('auto');
      expect(result.data.imageCommon.interpolationRules).toEqual([]);
    }
  });

  it('補完された interpolationRules はパースごとに別インスタンスになる', () => {
    // .default(静的オブジェクト) だと配列がプロセス内で共有され、
    // 片方への push がもう片方を汚染する
    const a = viewerSettingsSchema.parse(validViewer);
    const b = viewerSettingsSchema.parse(validViewer);
    expect(a.imageCommon.interpolationRules).not.toBe(b.imageCommon.interpolationRules);
  });

  it('タグルールは配列の順序を保って往復する（順序 = 優先順位の仕様固定）', () => {
    const rules = [rule(3, 'pixelated'), rule(1, 'auto'), rule(2, 'pixelated')];
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { interpolation: 'pixelated', interpolationRules: rules }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.imageCommon.interpolation).toBe('pixelated');
      expect(result.data.imageCommon.interpolationRules.map((r) => r.tagId)).toEqual([3, 1, 2]);
    }
  });

  it('interpolation の不正値は失敗', () => {
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { interpolation: 'nearest' }
    });
    expect(result.success).toBe(false);
  });

  it('タグルールが上限（50件）を超えると失敗', () => {
    const rules = Array.from({ length: 51 }, (_, i) => rule(i + 1, 'pixelated'));
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { interpolationRules: rules }
    });
    expect(result.success).toBe(false);
  });

  it('タグルールの余剰キー（strict）は失敗', () => {
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { interpolationRules: [{ ...rule(1, 'auto'), unexpected: true }] }
    });
    expect(result.success).toBe(false);
  });

  it('tagId が正の整数でなければ失敗', () => {
    for (const tagId of [0, -1, 1.5]) {
      const result = viewerSettingsSchema.safeParse({
        ...validViewer,
        imageCommon: { interpolationRules: [rule(tagId, 'auto')] }
      });
      expect(result.success).toBe(false);
    }
  });

  it('fitUpscale 省略時は false（引き伸ばさない = 従来の見た目）', () => {
    const result = viewerSettingsSchema.safeParse({ ...validViewer, imageCommon: {} });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.imageCommon.fitUpscale).toBe(false);
  });

  it('fitUpscale は true / false を往復する', () => {
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { fitUpscale: true }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.imageCommon.fitUpscale).toBe(true);
  });

  it('fitUpscale が真偽値でなければ失敗', () => {
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { fitUpscale: 'yes' }
    });
    expect(result.success).toBe(false);
  });

  it('imageCommon 直下の余剰キー（strict）は失敗', () => {
    const result = viewerSettingsSchema.safeParse({
      ...validViewer,
      imageCommon: { interpolation: 'auto', quality: 'original' }
    });
    expect(result.success).toBe(false);
  });
});

describe('contentsViewSchema（タイル表示）', () => {
  it('viewMode: tile が通る', () => {
    const result = contentsViewSchema.safeParse({ ...defaultContentsView, viewMode: 'tile' });
    expect(result.success).toBe(true);
  });

  it('tile 省略時は出荷時既定で補完される', () => {
    const { tile: _tile, ...withoutTile } = defaultContentsView;
    const result = contentsViewSchema.safeParse(withoutTile);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tile).toEqual(defaultContentsViewTile);
    }
  });

  it('tile.columns は 1〜16 の範囲外だと失敗', () => {
    const bad = {
      ...defaultContentsView,
      tile: { ...defaultContentsViewTile, columns: { sp: 0, tb: 4, pc: 6 } }
    };
    expect(contentsViewSchema.safeParse(bad).success).toBe(false);
    const bad2 = {
      ...defaultContentsView,
      tile: { ...defaultContentsViewTile, columns: { sp: 3, tb: 4, pc: 17 } }
    };
    expect(contentsViewSchema.safeParse(bad2).success).toBe(false);
  });

  it('tile.width.px は 80〜400 の範囲外だと失敗', () => {
    const bad = {
      ...defaultContentsView,
      tile: { ...defaultContentsViewTile, width: { basis: 'min', px: 79 } }
    };
    expect(contentsViewSchema.safeParse(bad).success).toBe(false);
    const bad2 = {
      ...defaultContentsView,
      tile: { ...defaultContentsViewTile, width: { basis: 'min', px: 401 } }
    };
    expect(contentsViewSchema.safeParse(bad2).success).toBe(false);
  });

  it('tile.gapPx は 0〜32 の範囲外だと失敗', () => {
    const bad = { ...defaultContentsView, tile: { ...defaultContentsViewTile, gapPx: -1 } };
    expect(contentsViewSchema.safeParse(bad).success).toBe(false);
    const bad2 = { ...defaultContentsView, tile: { ...defaultContentsViewTile, gapPx: 33 } };
    expect(contentsViewSchema.safeParse(bad2).success).toBe(false);
  });

  it('tile.radius の不正値は失敗', () => {
    const bad = { ...defaultContentsView, tile: { ...defaultContentsViewTile, radius: 'xl' } };
    expect(contentsViewSchema.safeParse(bad).success).toBe(false);
  });

  it('tile.radius の4段階が通る', () => {
    for (const radius of ['none', 'sm', 'md', 'lg'] as const) {
      const valid = { ...defaultContentsView, tile: { ...defaultContentsViewTile, radius } };
      expect(contentsViewSchema.safeParse(valid).success).toBe(true);
    }
  });

  it('tile の余剰キー（strict）は失敗', () => {
    const bad = { ...defaultContentsView, tile: { ...defaultContentsViewTile, unexpected: true } };
    expect(contentsViewSchema.safeParse(bad).success).toBe(false);
  });
});

describe('completionListSchema', () => {
  it('最小有効値が通る（id/name/relation のみ、他はデフォルト）', () => {
    const result = completionListSchema.safeParse({
      id: 'x',
      name: 'テスト',
      relation: 'variants'
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.enabled).toBe(true);
      expect(result.data.hideIfEmpty).toBe(true);
      expect(result.data.showWhen).toEqual([]);
      expect(result.data.limit).toBe(20);
    }
  });

  it('全 relation 値が通る', () => {
    for (const relation of ['variants', 'series', 'creator', 'publisher'] as const) {
      expect(completionListSchema.safeParse({ id: 'x', name: 'n', relation }).success).toBe(true);
    }
  });

  it('showWhen の全 platformType が通る', () => {
    const result = completionListSchema.safeParse({
      id: 'x',
      name: 'n',
      relation: 'creator',
      showWhen: ['subscription', 'social_media']
    });
    expect(result.success).toBe(true);
  });

  it('name が空文字は失敗', () => {
    expect(completionListSchema.safeParse({ id: 'x', name: '', relation: 'series' }).success).toBe(
      false
    );
  });
});

describe('statsSettingsSchema', () => {
  it('空オブジェクトが既定値で通る（.default() があるので旧世代クライアントの PUT を弾かない）', () => {
    const result = statsSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(defaultStatsSettings);
  });

  it('既定値は JST 04:00 境界（tzOffsetMinutes=540 / dayBoundaryHour=4）', () => {
    expect(defaultStatsSettings.tzOffsetMinutes).toBe(540);
    expect(defaultStatsSettings.dayBoundaryHour).toBe(4);
  });

  it('defaultStatsSettings が往復で通る', () => {
    expect(statsSettingsSchema.safeParse(defaultStatsSettings).success).toBe(true);
  });

  // 集計は「時間バケット」で切るため 04:30 のような半端な境界は表現できない。
  // UI のセレクトだけでなくスキーマ側でも整数時に強制する
  it('dayBoundaryHour は 0〜23 の整数のみ', () => {
    for (const hour of [0, 4, 23]) {
      expect(statsSettingsSchema.safeParse({ dayBoundaryHour: hour }).success).toBe(true);
    }
    for (const hour of [4.5, -1, 24, 100]) {
      expect(statsSettingsSchema.safeParse({ dayBoundaryHour: hour }).success).toBe(false);
    }
  });

  it('tzOffsetMinutes は実在するオフセット範囲（-720〜840）の整数のみ', () => {
    for (const min of [-720, 0, 540, 840]) {
      expect(statsSettingsSchema.safeParse({ tzOffsetMinutes: min }).success).toBe(true);
    }
    for (const min of [-721, 841, 30.5]) {
      expect(statsSettingsSchema.safeParse({ tzOffsetMinutes: min }).success).toBe(false);
    }
  });

  it('readThresholdIndex は滞在バケット index（0〜4）の整数のみ', () => {
    for (const index of [0, 2, 4]) {
      const result = statsSettingsSchema.safeParse({ readThresholdIndex: { manga: index } });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.readThresholdIndex.manga).toBe(index);
    }
    for (const index of [-1, 5, 1.5]) {
      expect(statsSettingsSchema.safeParse({ readThresholdIndex: { manga: index } }).success).toBe(
        false
      );
    }
  });

  it('readThresholdIndex は部分指定でも残りが既定で埋まる', () => {
    const result = statsSettingsSchema.safeParse({ readThresholdIndex: { manga: 3 } });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.readThresholdIndex.manga).toBe(3);
      expect(result.data.readThresholdIndex.novel).toBe(
        defaultStatsSettings.readThresholdIndex.novel
      );
    }
  });

  it('idleLimitMs は全ビューアー種別を持ち、ミリ秒の整数のみ', () => {
    expect(Object.keys(defaultStatsSettings.idleLimitMs).sort()).toEqual(
      ['audio', 'cg', 'image', 'manga', 'novel', 'video', 'voice'].sort()
    );
    expect(statsSettingsSchema.safeParse({ idleLimitMs: { manga: 60_000 } }).success).toBe(true);
    // ハートビート間隔（30秒）より短い上限は、通常の閲覧を打ち切ってしまうので許さない
    expect(statsSettingsSchema.safeParse({ idleLimitMs: { manga: 1_000 } }).success).toBe(false);
    expect(statsSettingsSchema.safeParse({ idleLimitMs: { manga: 60_000.5 } }).success).toBe(false);
    expect(statsSettingsSchema.safeParse({ idleLimitMs: { manga: 99_999_999 } }).success).toBe(
      false
    );
  });

  // 「支払いは続いているのに、この日数のあいだ新規取得も閲覧も無い」サブスクを
  // 見直し候補として出すための判定日数。既定は 90 日
  it('subscriptionIdleDays は省略時 90 日', () => {
    const result = statsSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.subscriptionIdleDays).toBe(90);
    expect(defaultStatsSettings.subscriptionIdleDays).toBe(90);
  });

  it('subscriptionIdleDays は 1〜3650 日の整数のみ', () => {
    for (const days of [1, 90, 3650]) {
      const result = statsSettingsSchema.safeParse({ subscriptionIdleDays: days });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.subscriptionIdleDays).toBe(days);
    }
    // 0 日だと全契約が常に放置扱いになり、3650 日（10年）を超えると検知が事実上死ぬ
    for (const days of [0, -1, 3651, 90.5]) {
      expect(statsSettingsSchema.safeParse({ subscriptionIdleDays: days }).success).toBe(false);
    }
  });

  it('未知の種別キーは失敗（strict）', () => {
    expect(statsSettingsSchema.safeParse({ readThresholdIndex: { game: 1 } }).success).toBe(false);
    expect(statsSettingsSchema.safeParse({ idleLimitMs: { game: 60_000 } }).success).toBe(false);
  });

  it('余分なトップレベルキーは失敗（strict）', () => {
    expect(statsSettingsSchema.safeParse({ enabled: true }).success).toBe(false);
  });
});

describe('appSettingsSchema（stats キーの追加）', () => {
  // キー追加だけなので version は 15 のまま。.default() が無いと、stats を知らない
  // 旧世代の settings.json / PUT が parse に失敗して設定全体が既定へリセットされる
  it('stats 無しの v15 設定が既定値で補完されて通る', () => {
    const result = appSettingsSchema.safeParse(validFull);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.stats).toEqual(defaultStatsSettings);
  });

  it('stats を指定すればその値が入る', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      stats: { ...defaultStatsSettings, dayBoundaryHour: 0 }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.stats.dayBoundaryHour).toBe(0);
  });

  // 放置サブスクの判定日数も .default() 付きのキー追加なので version は 15 のまま。
  // 保存済みの stats（新キーを知らない）を弾くと設定全体が既定へリセットされる
  it('subscriptionIdleDays を知らない既存の stats も v15 のまま通り、既定で補完される', () => {
    const { subscriptionIdleDays: _omit, ...legacyStats } = defaultStatsSettings;
    const result = appSettingsSchema.safeParse({
      ...validFull,
      stats: { ...legacyStats, dayBoundaryHour: 0 }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.version).toBe(15);
      expect(result.data.stats.subscriptionIdleDays).toBe(90);
      // 保存済みの値は既定で塗り潰さない
      expect(result.data.stats.dayBoundaryHour).toBe(0);
    }
  });

  it('stats が不正なら失敗する', () => {
    expect(
      appSettingsSchema.safeParse({ ...validFull, stats: { dayBoundaryHour: 25 } }).success
    ).toBe(false);
  });
});

describe('duplicatesSettingsSchema', () => {
  it('空オブジェクトが既定値で通る（.default() があるので旧世代クライアントの PUT を弾かない）', () => {
    const result = duplicatesSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(defaultDuplicatesSettings);
  });

  it('既定は全種別 ON（既存の取り込み動作を変えない）', () => {
    expect(defaultDuplicatesSettings.fingerprintOnUpload).toEqual({
      image: true,
      video: true,
      audio: true
    });
  });

  it('defaultDuplicatesSettings が往復で通る', () => {
    expect(duplicatesSettingsSchema.safeParse(defaultDuplicatesSettings).success).toBe(true);
  });

  it('種別ごとに OFF にできる', () => {
    const result = duplicatesSettingsSchema.safeParse({
      fingerprintOnUpload: { image: true, video: false, audio: false }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.fingerprintOnUpload).toEqual({ image: true, video: false, audio: false });
    }
  });

  // 種別キーの一部だけを送るクライアント（種別が増える前の世代）を弾かない
  it('種別キーが欠けていても既定 ON で補完される', () => {
    const result = duplicatesSettingsSchema.safeParse({ fingerprintOnUpload: { video: false } });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.fingerprintOnUpload).toEqual({ image: true, video: false, audio: true });
    }
  });

  it('boolean 以外は失敗', () => {
    expect(
      fingerprintOnUploadSchema.safeParse({ image: 'yes', video: true, audio: true }).success
    ).toBe(false);
    expect(duplicatesSettingsSchema.safeParse({ fingerprintOnUpload: true }).success).toBe(false);
  });

  it('未知の種別キーは失敗（strict）', () => {
    expect(fingerprintOnUploadSchema.safeParse({ document: true }).success).toBe(false);
  });

  it('余分なトップレベルキーは失敗（strict）', () => {
    expect(
      duplicatesSettingsSchema.safeParse({
        fingerprintOnUpload: { image: true, video: true, audio: true },
        threshold: 8
      }).success
    ).toBe(false);
  });

  // 既定値は毎回作り直す（共有すると片方の破壊的変更がもう片方を汚染する）
  it('パース結果は既定値オブジェクトを共有しない', () => {
    const a = duplicatesSettingsSchema.parse({});
    const b = duplicatesSettingsSchema.parse({});
    a.fingerprintOnUpload.image = false;
    expect(b.fingerprintOnUpload.image).toBe(true);
    expect(defaultDuplicatesSettings.fingerprintOnUpload.image).toBe(true);
  });
});

describe('appSettingsSchema（duplicates キーの追加）', () => {
  // stats と同じくキー追加だけなので version は 15 のまま。.default() が無いと、
  // duplicates を知らない既存の settings.json / PUT が parse に失敗して全体がリセットされる
  it('duplicates 無しの v15 設定が既定値で補完されて通る', () => {
    const result = appSettingsSchema.safeParse(validFull);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.version).toBe(15);
      expect(result.data.duplicates).toEqual(defaultDuplicatesSettings);
    }
  });

  it('duplicates を指定すればその値が入る', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      duplicates: { fingerprintOnUpload: { image: false, video: false, audio: true } }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.duplicates.fingerprintOnUpload).toEqual({
        image: false,
        video: false,
        audio: true
      });
    }
  });

  it('duplicates が不正なら失敗する', () => {
    expect(
      appSettingsSchema.safeParse({ ...validFull, duplicates: { fingerprintOnUpload: 1 } }).success
    ).toBe(false);
  });

  it('defaultAppSettings に duplicates が含まれ、往復で通る', () => {
    expect(defaultAppSettings.duplicates).toEqual(defaultDuplicatesSettings);
    expect(appSettingsSchema.safeParse(defaultAppSettings).success).toBe(true);
  });
});

describe('uploadsSettingsSchema', () => {
  it('空オブジェクトが既定値で通る（.default() があるので旧世代クライアントの PUT を弾かない）', () => {
    const result = uploadsSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(defaultUploadsSettings);
  });

  it('既定は 50 GiB / 予約 1 GiB / 作品ファイル全体 64 GiB', () => {
    expect(defaultUploadsSettings).toEqual({
      maxFileBytes: 50 * 1024 * 1024 * 1024,
      diskReserveBytes: 1024 * 1024 * 1024,
      inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
      inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
      inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
      taskHistoryRetentionDays: 365
    });
  });

  it('defaultUploadsSettings が往復で通る', () => {
    expect(uploadsSettingsSchema.safeParse(defaultUploadsSettings).success).toBe(true);
  });

  it('値域内なら任意の値を設定できる', () => {
    const result = uploadsSettingsSchema.safeParse({
      maxFileBytes: 10 * 1024 * 1024 * 1024,
      diskReserveBytes: 500 * 1024 * 1024,
      inboxFilesTotalBytes: 100 * 1024 * 1024 * 1024
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        maxFileBytes: 10 * 1024 * 1024 * 1024,
        diskReserveBytes: 500 * 1024 * 1024,
        inboxFilesTotalBytes: 100 * 1024 * 1024 * 1024,
        inboxMainKindOrder: defaultUploadsSettings.inboxMainKindOrder,
        inboxVariantContentTypes: defaultUploadsSettings.inboxVariantContentTypes,
        taskHistoryRetentionDays: 365
      });
    }
  });

  it('下限（1 MiB）ちょうどは通り、それ未満は失敗', () => {
    const MIN = 1024 * 1024;
    expect(
      uploadsSettingsSchema.safeParse({ maxFileBytes: MIN, diskReserveBytes: MIN }).success
    ).toBe(true);
    expect(
      uploadsSettingsSchema.safeParse({ maxFileBytes: MIN - 1, diskReserveBytes: MIN }).success
    ).toBe(false);
  });

  it('上限（1 TiB）ちょうどは通り、それ超過は失敗', () => {
    const MAX = 1024 * 1024 * 1024 * 1024;
    expect(
      uploadsSettingsSchema.safeParse({ maxFileBytes: MAX, diskReserveBytes: MAX }).success
    ).toBe(true);
    expect(
      uploadsSettingsSchema.safeParse({ maxFileBytes: MAX + 1, diskReserveBytes: MAX }).success
    ).toBe(false);
  });

  it('inboxFilesTotalBytes の値域: 1 MiB〜1 TiB ちょうどは通り、外側と小数は失敗', () => {
    const parse = (v: number) =>
      uploadsSettingsSchema.safeParse({ inboxFilesTotalBytes: v }).success;
    expect(parse(1024 * 1024)).toBe(true);
    expect(parse(1024 * 1024 - 1)).toBe(false);
    expect(parse(1024 * 1024 * 1024 * 1024)).toBe(true);
    expect(parse(1024 * 1024 * 1024 * 1024 + 1)).toBe(false);
    expect(parse(1024 * 1024 + 0.5)).toBe(false);
  });

  it('taskHistoryRetentionDays の値域: 1〜3650 日ちょうどは通り、外側と小数は失敗。既定は 365', () => {
    const parse = (v: number) =>
      uploadsSettingsSchema.safeParse({ taskHistoryRetentionDays: v }).success;
    expect(parse(1)).toBe(true);
    expect(parse(0)).toBe(false);
    expect(parse(3650)).toBe(true);
    expect(parse(3651)).toBe(false);
    expect(parse(1.5)).toBe(false);
    expect(uploadsSettingsSchema.parse({}).taskHistoryRetentionDays).toBe(365);
  });

  it('整数以外は失敗', () => {
    expect(
      uploadsSettingsSchema.safeParse({ maxFileBytes: 1.5, diskReserveBytes: 1024 * 1024 }).success
    ).toBe(false);
  });

  it('余分なトップレベルキーは失敗（strict）', () => {
    expect(
      uploadsSettingsSchema.safeParse({ ...defaultUploadsSettings, threshold: 8 }).success
    ).toBe(false);
  });

  // 既定値は毎回作り直す（共有すると片方の破壊的変更がもう片方を汚染する）
  it('パース結果は既定値オブジェクトを共有しない', () => {
    const a = uploadsSettingsSchema.parse({});
    const b = uploadsSettingsSchema.parse({});
    a.maxFileBytes = 1;
    expect(b.maxFileBytes).toBe(defaultUploadsSettings.maxFileBytes);
  });
});

describe('uploadsSettingsSchema（作品ファイルの本体の優先順・差分の作品形式）', () => {
  const ORDER = ['images', 'video', 'audio', 'text', 'other'];

  it('既定は優先順 画像 > 動画 > 音声 > 本文 > その他、差分は CG集 / 音声作品', () => {
    const parsed = uploadsSettingsSchema.parse({});
    expect(parsed.inboxMainKindOrder).toEqual(ORDER);
    expect(parsed.inboxVariantContentTypes).toEqual({ images: 'cg', audio: 'voice' });
    expect(defaultUploadsSettings.inboxMainKindOrder).toEqual(ORDER);
    expect(defaultUploadsSettings.inboxVariantContentTypes).toEqual({
      images: 'cg',
      audio: 'voice'
    });
  });

  it('パース結果は配列・オブジェクトを共有しない', () => {
    const a = uploadsSettingsSchema.parse({});
    const b = uploadsSettingsSchema.parse({});
    expect(a.inboxMainKindOrder).not.toBe(b.inboxMainKindOrder);
    expect(a.inboxVariantContentTypes).not.toBe(b.inboxVariantContentTypes);
    const c = appSettingsSchema.parse(validFull);
    const d = appSettingsSchema.parse(validFull);
    expect(c.uploads.inboxMainKindOrder).not.toBe(d.uploads.inboxMainKindOrder);
    expect(c.uploads.inboxVariantContentTypes).not.toBe(d.uploads.inboxVariantContentTypes);
    expect(c.uploads.inboxMainKindOrder).not.toBe(defaultUploadsSettings.inboxMainKindOrder);
  });

  it('優先順は並べ替えても通る。重複・未知の kind・6 個以上は失敗', () => {
    const parse = (v: unknown) =>
      uploadsSettingsSchema.safeParse({ inboxMainKindOrder: v }).success;
    expect(parse(['audio', 'images', 'video', 'text', 'other'])).toBe(true);
    expect(parse(['images', 'images'])).toBe(false);
    expect(parse(['images', 'movie'])).toBe(false);
    expect(parse([...ORDER, 'images'])).toBe(false);
  });

  it('差分の作品形式は候補内だけ。候補外は失敗', () => {
    const parse = (v: unknown) =>
      uploadsSettingsSchema.safeParse({ inboxVariantContentTypes: v }).success;
    expect(parse({ images: 'manga', audio: 'audio' })).toBe(true);
    expect(parse({ images: 'image', audio: 'voice' })).toBe(true);
    expect(parse({ images: 'voice', audio: 'voice' })).toBe(false);
    expect(parse({ images: 'cg', audio: 'manga' })).toBe(false);
    expect(parse({ images: 'cg' })).toBe(false);
  });

  // schema.ts はフロントが値として import するので collectedFilesSchema.ts（path 依存）を読めない。
  // 文字で並べた kind が元の表と食い違わないことをここで結ぶ
  it('kind の並びが COLLECTED_FILE_KIND_LIMITS のキーと一致する', () => {
    expect([...ORDER].sort()).toEqual(Object.keys(COLLECTED_FILE_KIND_LIMITS).sort());
  });

  it('差分の作品形式の候補が、フロントの COLLECTED_FILE_KIND_VARIANT_OPTIONS と一致する', () => {
    const shape = uploadsSettingsSchema.shape.inboxVariantContentTypes.unwrap().shape;
    expect([...shape.images.options]).toEqual([...COLLECTED_FILE_KIND_VARIANT_OPTIONS.images]);
    expect([...shape.audio.options]).toEqual([...COLLECTED_FILE_KIND_VARIANT_OPTIONS.audio]);
  });
});

describe('appSettingsSchema（uploads キーの追加）', () => {
  // stats / duplicates と同じくキー追加だけなので version は 15 のまま。.default() が無いと、
  // uploads を知らない既存の settings.json / PUT が parse に失敗して全体がリセットされる
  it('uploads 無しの v15 設定が既定値で補完されて通る', () => {
    const result = appSettingsSchema.safeParse(validFull);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.version).toBe(15);
      expect(result.data.uploads).toEqual(defaultUploadsSettings);
    }
  });

  it('uploads を指定すればその値が入る', () => {
    const result = appSettingsSchema.safeParse({
      ...validFull,
      uploads: { maxFileBytes: 10 * 1024 * 1024 * 1024, diskReserveBytes: 2 * 1024 * 1024 * 1024 }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      // inboxFilesTotalBytes を知らない uploads でも既定で埋まる
      expect(result.data.uploads).toEqual({
        maxFileBytes: 10 * 1024 * 1024 * 1024,
        diskReserveBytes: 2 * 1024 * 1024 * 1024,
        inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
        inboxMainKindOrder: defaultUploadsSettings.inboxMainKindOrder,
        inboxVariantContentTypes: defaultUploadsSettings.inboxVariantContentTypes,
        taskHistoryRetentionDays: 365
      });
    }
  });

  it('uploads が不正なら失敗する', () => {
    expect(
      appSettingsSchema.safeParse({ ...validFull, uploads: { maxFileBytes: 1 } }).success
    ).toBe(false);
  });

  it('defaultAppSettings に uploads が含まれ、往復で通る', () => {
    expect(defaultAppSettings.uploads).toEqual(defaultUploadsSettings);
    expect(appSettingsSchema.safeParse(defaultAppSettings).success).toBe(true);
  });
});
