import { describe, it, expect } from 'vitest';
import {
  resolveColumnCount,
  resolveViewVars,
  resolveTier,
  resolveSizeConfig,
  resolveEffectiveGapPx,
  isSameView,
  CONTENTS_VIEW_GAP_PX,
  TILE_RADIUS_PX,
  DEFAULT_CONTENTS_VIEW
} from './contentsView';
import type { ContentsViewSettings } from '../types/contentsView';

const GAP = CONTENTS_VIEW_GAP_PX;
const DEFAULT_TILE = DEFAULT_CONTENTS_VIEW.tile;

/**
 * 期待値の独立検算用。列数 n のときのカード実幅を求める。
 * テスト側はこの定義（仕様）から手で導いた正解を書き、resolveColumnCount の式は使わない。
 */
function cardWidth(containerWidth: number, columns: number): number {
  return (containerWidth - (columns - 1) * GAP) / columns;
}

describe('CONTENTS_VIEW_GAP_PX', () => {
  it('グリッドの gap は 16px（Tailwind gap-4 と一致）', () => {
    expect(CONTENTS_VIEW_GAP_PX).toBe(16);
  });
});

describe('resolveColumnCount: 最小幅モード', () => {
  it('カード幅が最小値を下回らない範囲で最大の列数を返す', () => {
    // W=1000 / 最小280: 3列なら 322.67px で満たすが、4列だと 238px で下回る
    expect(cardWidth(1000, 3)).toBeCloseTo(322.67, 1);
    expect(cardWidth(1000, 4)).toBe(238);
    expect(resolveColumnCount(1000, 'min', 280, GAP)).toBe(3);
  });

  it('列数が切り替わる境界（W=872 で 3列 / W=871 で 2列）', () => {
    // 3列が成立する下限は (W-32)/3 >= 280 すなわち W >= 872
    expect(cardWidth(872, 3)).toBe(280);
    expect(cardWidth(871, 3)).toBeLessThan(280);
    expect(resolveColumnCount(872, 'min', 280, GAP)).toBe(3);
    expect(resolveColumnCount(871, 'min', 280, GAP)).toBe(2);
  });

  it('スマホ幅では 1 列になる', () => {
    expect(cardWidth(390, 2)).toBe(187);
    expect(resolveColumnCount(390, 'min', 280, GAP)).toBe(1);
  });

  it('コンテナが最小幅より狭くても 1 列を下回らない', () => {
    expect(resolveColumnCount(100, 'min', 280, GAP)).toBe(1);
    expect(resolveColumnCount(0, 'min', 280, GAP)).toBe(1);
  });
});

describe('resolveColumnCount: 最大幅モード', () => {
  it('カード幅が最大値を超えない範囲で最小の列数を返す', () => {
    // W=1000 / 最大320: 3列だと 322.67px で超えるため 4列が必要
    expect(cardWidth(1000, 3)).toBeGreaterThan(320);
    expect(cardWidth(1000, 4)).toBeLessThanOrEqual(320);
    expect(resolveColumnCount(1000, 'max', 320, GAP)).toBe(4);
  });

  it('ちょうど収まる場合は列数を増やさない', () => {
    // W=990 / 最大320: 3列で 319.33px（<=320）なので 3列
    expect(cardWidth(990, 3)).toBeLessThanOrEqual(320);
    expect(cardWidth(990, 2)).toBeGreaterThan(320);
    expect(resolveColumnCount(990, 'max', 320, GAP)).toBe(3);
  });

  it('大画面では列数が増える', () => {
    // W=1880 / 最大400: 4列は 458px で超過、5列で 363.2px
    expect(cardWidth(1880, 4)).toBeGreaterThan(400);
    expect(cardWidth(1880, 5)).toBeLessThanOrEqual(400);
    expect(resolveColumnCount(1880, 'max', 400, GAP)).toBe(5);
  });

  it('コンテナが最大幅より狭ければ 1 列', () => {
    expect(resolveColumnCount(300, 'max', 320, GAP)).toBe(1);
  });
});

describe('resolveTier', () => {
  it('SP / TB / PC の境界は 640 と 1024', () => {
    expect(resolveTier(639)).toBe('sp');
    expect(resolveTier(640)).toBe('tb');
    expect(resolveTier(1023)).toBe('tb');
    expect(resolveTier(1024)).toBe('pc');
  });
});

describe('isSameView', () => {
  const base: ContentsViewSettings = {
    viewMode: 'card',
    mode: 'columns',
    columns: { sp: 1, tb: 2, pc: 3 },
    width: { basis: 'min', px: 280 },
    thumbnailFit: 'cover',
    thumbnailPosition: 'center',
    tile: { ...DEFAULT_TILE }
  };

  it('別インスタンスでも中身が同じなら true（未保存判定に参照比較を使わない）', () => {
    expect(
      isSameView(base, {
        ...base,
        columns: { ...base.columns },
        width: { ...base.width },
        tile: { ...base.tile, columns: { ...base.tile.columns }, width: { ...base.tile.width } }
      })
    ).toBe(true);
  });

  it.each([
    ['viewMode', { ...base, viewMode: 'list' as const }],
    ['mode', { ...base, mode: 'width' as const }],
    ['columns.sp', { ...base, columns: { ...base.columns, sp: 2 } }],
    ['columns.tb', { ...base, columns: { ...base.columns, tb: 3 } }],
    ['columns.pc', { ...base, columns: { ...base.columns, pc: 4 } }],
    ['width.basis', { ...base, width: { ...base.width, basis: 'max' as const } }],
    ['width.px', { ...base, width: { ...base.width, px: 300 } }],
    ['thumbnailFit', { ...base, thumbnailFit: 'contain' as const }],
    ['thumbnailPosition', { ...base, thumbnailPosition: 'top' as const }],
    ['tile.mode', { ...base, tile: { ...base.tile, mode: 'width' as const } }],
    [
      'tile.columns.sp',
      { ...base, tile: { ...base.tile, columns: { ...base.tile.columns, sp: 5 } } }
    ],
    [
      'tile.columns.tb',
      { ...base, tile: { ...base.tile, columns: { ...base.tile.columns, tb: 5 } } }
    ],
    [
      'tile.columns.pc',
      { ...base, tile: { ...base.tile, columns: { ...base.tile.columns, pc: 5 } } }
    ],
    [
      'tile.width.basis',
      { ...base, tile: { ...base.tile, width: { ...base.tile.width, basis: 'max' as const } } }
    ],
    ['tile.width.px', { ...base, tile: { ...base.tile, width: { ...base.tile.width, px: 200 } } }],
    ['tile.gapPx', { ...base, tile: { ...base.tile, gapPx: 16 } }],
    ['tile.radius', { ...base, tile: { ...base.tile, radius: 'lg' as const } }],
    ['tile.showTitle', { ...base, tile: { ...base.tile, showTitle: false } }],
    ['tile.showBadge', { ...base, tile: { ...base.tile, showBadge: false } }]
  ])('%s が違えば false（どのフィールドの変更も見落とさない）', (_label, other) => {
    expect(isSameView(base, other)).toBe(false);
  });
});

describe('resolveViewVars', () => {
  const columnsConfig: ContentsViewSettings = {
    viewMode: 'card',
    mode: 'columns',
    columns: { sp: 1, tb: 2, pc: 3 },
    width: { basis: 'min', px: 280 },
    thumbnailFit: 'cover',
    thumbnailPosition: 'center',
    tile: { ...DEFAULT_TILE }
  };

  it('カード表示の列数モードはティアごとに別々の列数を出し、gap は固定 16px', () => {
    expect(resolveViewVars(columnsConfig, null)).toEqual({
      '--ta-cols-sp': '1',
      '--ta-cols-tb': '2',
      '--ta-cols-pc': '3',
      '--ta-view-gap': '16px',
      '--ta-view-outer-pad': '0px',
      '--ta-thumb-fit': 'cover',
      '--ta-thumb-position': 'center',
      '--ta-tile-radius': '8px'
    });
  });

  it('カード表示の幅モードは実測由来の列数を全ティアに入れてメディアクエリを無効化する', () => {
    const widthConfig = { ...columnsConfig, mode: 'width' as const };
    expect(resolveViewVars(widthConfig, 4)).toEqual({
      '--ta-cols-sp': '4',
      '--ta-cols-tb': '4',
      '--ta-cols-pc': '4',
      '--ta-view-gap': '16px',
      '--ta-view-outer-pad': '0px',
      '--ta-thumb-fit': 'cover',
      '--ta-thumb-position': 'center',
      '--ta-tile-radius': '8px'
    });
  });

  it('カード表示の幅モードで未計測のときは列数モードの値へフォールバックする', () => {
    const widthConfig = { ...columnsConfig, mode: 'width' as const };
    expect(resolveViewVars(widthConfig, null)).toEqual({
      '--ta-cols-sp': '1',
      '--ta-cols-tb': '2',
      '--ta-cols-pc': '3',
      '--ta-view-gap': '16px',
      '--ta-view-outer-pad': '0px',
      '--ta-thumb-fit': 'cover',
      '--ta-thumb-position': 'center',
      '--ta-tile-radius': '8px'
    });
  });

  it.each([['list' as const], ['compact' as const]])(
    'viewMode=%s は列数設定に関わらず全ティア1列・gap 0 になる',
    (viewMode) => {
      expect(resolveViewVars({ ...columnsConfig, viewMode }, null)).toEqual({
        '--ta-cols-sp': '1',
        '--ta-cols-tb': '1',
        '--ta-cols-pc': '1',
        '--ta-view-gap': '0px',
        '--ta-view-outer-pad': '0px',
        '--ta-thumb-fit': 'cover',
        '--ta-thumb-position': 'center',
        '--ta-tile-radius': '8px'
      });
    }
  );

  it('viewMode=list は幅モード・実測列数があっても1列・gap 0 になる', () => {
    const widthConfig = { ...columnsConfig, viewMode: 'list' as const, mode: 'width' as const };
    expect(resolveViewVars(widthConfig, 4)).toEqual({
      '--ta-cols-sp': '1',
      '--ta-cols-tb': '1',
      '--ta-cols-pc': '1',
      '--ta-view-gap': '0px',
      '--ta-view-outer-pad': '0px',
      '--ta-thumb-fit': 'cover',
      '--ta-thumb-position': 'center',
      '--ta-tile-radius': '8px'
    });
  });

  it.each([['card' as const], ['list' as const], ['compact' as const]])(
    'thumbnailFit=contain は viewMode=%s でも --ta-thumb-fit として出る',
    (viewMode) => {
      const result = resolveViewVars({ ...columnsConfig, viewMode, thumbnailFit: 'contain' }, null);
      expect(result['--ta-thumb-fit']).toBe('contain');
    }
  );

  it.each([['card' as const], ['tile' as const], ['list' as const], ['compact' as const]])(
    '切り抜く位置「上」は viewMode=%s でも、切り抜いて表示のときに効く',
    (viewMode) => {
      const config = { ...columnsConfig, viewMode, thumbnailPosition: 'top' as const };
      expect(resolveViewVars(config, null)['--ta-thumb-position']).toBe('center top');
    }
  );

  // object-position は contain にも効くので、そのままだと横長の画像が枠の上に寄る
  it('全体を表示のときは、切り抜く位置が「上」でも中央に置く', () => {
    const config = {
      ...columnsConfig,
      thumbnailFit: 'contain' as const,
      thumbnailPosition: 'top' as const
    };
    expect(resolveViewVars(config, null)['--ta-thumb-position']).toBe('center');
  });

  it('幅モードで実測列数があっても thumbnailFit はそのまま出る', () => {
    const widthConfig = {
      ...columnsConfig,
      mode: 'width' as const,
      thumbnailFit: 'contain' as const
    };
    const result = resolveViewVars(widthConfig, 4);
    expect(result['--ta-thumb-fit']).toBe('contain');
  });

  describe('viewMode=tile', () => {
    const tileConfig: ContentsViewSettings = {
      ...columnsConfig,
      viewMode: 'tile',
      // トップレベルの mode/columns/width は tile では無視される（tile.* を使う）ことを示すため
      // あえてカードと異なる値にしておく
      mode: 'width',
      columns: { sp: 9, tb: 9, pc: 9 },
      width: { basis: 'max', px: 999 },
      tile: {
        mode: 'columns',
        columns: { sp: 3, tb: 4, pc: 6 },
        width: { basis: 'min', px: 160 },
        gapPx: 12,
        radius: 'lg',
        showTitle: true,
        showBadge: true
      }
    };

    it('列数モードは tile.columns をティア別に出す（トップレベルの columns は無視）', () => {
      expect(resolveViewVars(tileConfig, null)).toEqual({
        '--ta-cols-sp': '3',
        '--ta-cols-tb': '4',
        '--ta-cols-pc': '6',
        '--ta-view-gap': '12px',
        '--ta-view-outer-pad': '12px',
        '--ta-thumb-fit': 'cover',
        '--ta-thumb-position': 'center',
        '--ta-tile-radius': '16px'
      });
    });

    it('gap は tile.gapPx をそのまま px にする（card の固定16pxではない）', () => {
      const result = resolveViewVars(
        { ...tileConfig, tile: { ...tileConfig.tile, gapPx: 0 } },
        null
      );
      expect(result['--ta-view-gap']).toBe('0px');
    });

    it('幅モードは tile.width を使って実測列数を全ティアへ入れる', () => {
      const widthTile = {
        ...tileConfig,
        tile: { ...tileConfig.tile, mode: 'width' as const }
      };
      expect(resolveViewVars(widthTile, 5)).toEqual({
        '--ta-cols-sp': '5',
        '--ta-cols-tb': '5',
        '--ta-cols-pc': '5',
        '--ta-view-gap': '12px',
        '--ta-view-outer-pad': '12px',
        '--ta-thumb-fit': 'cover',
        '--ta-thumb-position': 'center',
        '--ta-tile-radius': '16px'
      });
    });

    it.each([
      ['none', '0px'],
      ['sm', '4px'],
      ['md', '8px'],
      ['lg', '16px']
    ] as const)('radius=%s は --ta-tile-radius=%s になる', (radius, expected) => {
      const result = resolveViewVars({ ...tileConfig, tile: { ...tileConfig.tile, radius } }, null);
      expect(result['--ta-tile-radius']).toBe(expected);
    });
  });
});

describe('resolveSizeConfig', () => {
  const base: ContentsViewSettings = {
    viewMode: 'card',
    mode: 'columns',
    columns: { sp: 1, tb: 2, pc: 3 },
    width: { basis: 'min', px: 280 },
    thumbnailFit: 'cover',
    thumbnailPosition: 'center',
    tile: { ...DEFAULT_TILE, columns: { sp: 9, tb: 9, pc: 9 } }
  };

  it('viewMode=tile のときは tile.* を返す', () => {
    expect(resolveSizeConfig({ ...base, viewMode: 'tile' })).toEqual({
      mode: base.tile.mode,
      columns: base.tile.columns,
      width: base.tile.width
    });
  });

  it.each([['card' as const], ['list' as const], ['compact' as const]])(
    'viewMode=%s のときはトップレベルの mode/columns/width を返す',
    (viewMode) => {
      expect(resolveSizeConfig({ ...base, viewMode })).toEqual({
        mode: base.mode,
        columns: base.columns,
        width: base.width
      });
    }
  );
});

describe('resolveEffectiveGapPx', () => {
  const base: ContentsViewSettings = {
    viewMode: 'card',
    mode: 'columns',
    columns: { sp: 1, tb: 2, pc: 3 },
    width: { basis: 'min', px: 280 },
    thumbnailFit: 'cover',
    thumbnailPosition: 'center',
    tile: { ...DEFAULT_TILE, gapPx: 20 }
  };

  it('card は固定 16px（tile.gapPx に関わらず）', () => {
    expect(resolveEffectiveGapPx(base)).toBe(16);
  });

  it('tile は tile.gapPx をそのまま返す', () => {
    expect(resolveEffectiveGapPx({ ...base, viewMode: 'tile' })).toBe(20);
  });

  it.each([['list' as const], ['compact' as const]])('%s は 0', (viewMode) => {
    expect(resolveEffectiveGapPx({ ...base, viewMode })).toBe(0);
  });
});

describe('TILE_RADIUS_PX', () => {
  it('4段階の角丸 px マッピング', () => {
    expect(TILE_RADIUS_PX).toEqual({ none: 0, sm: 4, md: 8, lg: 16 });
  });
});

// タイル表示のときにグリッドルート自身（.ta-view-outer-pad、index.css）へ適用する外周余白。
// 2026-08 の設計変更で ContentsPage 側の resolveTileOuterPadding（style オブジェクトを返す関数）は
// 廃止し、他の CSS 変数と同じく resolveViewVars が --ta-view-outer-pad として解決するようにした
// （タイル表示のときだけ ContentsPage の再レンダーを発生させないため）
describe('resolveViewVars: 外周余白（--ta-view-outer-pad）', () => {
  const base: ContentsViewSettings = {
    viewMode: 'tile',
    mode: 'columns',
    columns: { sp: 1, tb: 2, pc: 3 },
    width: { basis: 'min', px: 280 },
    thumbnailFit: 'cover',
    thumbnailPosition: 'center',
    tile: { ...DEFAULT_TILE, gapPx: 20 }
  };

  it('tile は tile.gapPx と同じ px 値になる', () => {
    expect(resolveViewVars(base, null)['--ta-view-outer-pad']).toBe('20px');
  });

  it('tile の gapPx=0 は 0px になる', () => {
    expect(
      resolveViewVars({ ...base, tile: { ...base.tile, gapPx: 0 } }, null)['--ta-view-outer-pad']
    ).toBe('0px');
  });

  it.each([['card' as const], ['list' as const], ['compact' as const]])(
    '%s は tile.gapPx に関わらず 0px になる',
    (viewMode) => {
      expect(resolveViewVars({ ...base, viewMode }, null)['--ta-view-outer-pad']).toBe('0px');
    }
  );
});
