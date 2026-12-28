import { describe, it, expect } from 'vitest';
import {
  applyDirectionChange,
  PAGE_MODE_OPTIONS,
  applyImageGapToAll,
  INTERPOLATION_OPTIONS,
  buildInterpolationNote
} from './viewerSettingsOptions';
import type { ViewerSurfaceSettings, ViewerSettings } from '../../types/viewer';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';

const base: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
};

describe('applyDirectionChange', () => {
  it('ttb を選ぶと direction=ttb, layout=single になる（pageMode は保持）', () => {
    const result = applyDirectionChange({ ...base, layout: 'spread' }, 'ttb');
    expect(result.direction).toBe('ttb');
    expect(result.layout).toBe('single');
    expect(result.pageMode).toBe('paged');
  });

  it('rtl を選ぶと direction=rtl, pageMode=paged に正規化される', () => {
    expect(applyDirectionChange({ ...base, direction: 'ttb', pageMode: 'scroll' }, 'rtl')).toEqual({
      ...base,
      direction: 'rtl',
      pageMode: 'paged'
    });
  });

  it('ltr を選ぶと direction=ltr, pageMode=paged に正規化される', () => {
    expect(applyDirectionChange({ ...base, direction: 'ttb', pageMode: 'scroll' }, 'ltr')).toEqual({
      ...base,
      direction: 'ltr',
      pageMode: 'paged'
    });
  });

  it('同じ方向を再選択しても変化しない', () => {
    expect(applyDirectionChange(base, 'ltr')).toEqual(base);
  });
});

describe('PAGE_MODE_OPTIONS', () => {
  it('paged と scroll の 2 択を持つ', () => {
    expect(PAGE_MODE_OPTIONS).toHaveLength(2);
    expect(PAGE_MODE_OPTIONS.map((o) => o.value)).toEqual(
      expect.arrayContaining(['paged', 'scroll'])
    );
  });

  it('各オプションに label と description がある', () => {
    for (const opt of PAGE_MODE_OPTIONS) {
      expect(typeof opt.label).toBe('string');
      expect(opt.label.length).toBeGreaterThan(0);
      expect(typeof opt.description).toBe('string');
    }
  });
});

describe('applyImageGapToAll', () => {
  const all: ViewerSettings = {
    manga: {
      pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
      sp: { direction: 'rtl', layout: 'single', imageGap: 2, pageMode: 'paged' }
    },
    cg: {
      pc: { direction: 'ltr', layout: 'single', imageGap: 4, pageMode: 'paged' },
      sp: { direction: 'ltr', layout: 'single', imageGap: 4, pageMode: 'paged' }
    },
    image: {
      pc: { direction: 'ttb', layout: 'single', imageGap: 8, pageMode: 'scroll' },
      sp: { direction: 'ttb', layout: 'single', imageGap: 8, pageMode: 'scroll' }
    },
    text: {
      pc: {
        ...DEFAULT_DOCUMENT_VIEWER_SETTINGS,
        writingMode: 'vertical',
        fontFamily: 'gothic',
        fontSize: 20,
        lineHeight: 2.0,
        pageMargin: 32,
        theme: 'sepia',
        ruby: false
      },
      sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
    },
    imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
  };

  it('surface=pc: 全タイプの pc.imageGap を一括設定し、sp と他フィールドは保持する', () => {
    const r = applyImageGapToAll(all, 'pc', 16);
    expect(r.manga.pc.imageGap).toBe(16);
    expect(r.cg.pc.imageGap).toBe(16);
    expect(r.image.pc.imageGap).toBe(16);
    // SP は変わらない
    expect(r.manga.sp.imageGap).toBe(2);
    expect(r.cg.sp.imageGap).toBe(4);
    // 他フィールドは保持
    expect(r.manga.pc.direction).toBe('rtl');
    expect(r.manga.pc.layout).toBe('spread');
    expect(r.image.pc.pageMode).toBe('scroll');
    // text 設定はそのまま保持される
    expect(r.text).toEqual(all.text);
  });

  it('surface=sp: 全タイプの sp.imageGap を一括設定し、pc と他フィールドは保持する', () => {
    const r = applyImageGapToAll(all, 'sp', 10);
    expect(r.manga.sp.imageGap).toBe(10);
    expect(r.cg.sp.imageGap).toBe(10);
    expect(r.image.sp.imageGap).toBe(10);
    // PC は変わらない
    expect(r.manga.pc.imageGap).toBe(0);
    expect(r.cg.pc.imageGap).toBe(4);
  });
});

describe('INTERPOLATION_OPTIONS', () => {
  it('滑らか / なし の2択で、保存値と対応している', () => {
    expect(INTERPOLATION_OPTIONS.map((o) => o.value)).toEqual(['auto', 'pixelated']);
  });
});

describe('buildInterpolationNote', () => {
  // 縮小時は常に滑らかになる仕様をユーザーに伝える（設定しても効かない、と誤解されるため）
  it('ルール非適用時は「拡大時だけ効く」ことを説明する', () => {
    const note = buildInterpolationNote(null);
    expect(note).toContain('縮小');
    expect(note).not.toContain('タグ');
  });

  it('ルール適用中はタグ名と、変更が一時的であることを伝える', () => {
    const note = buildInterpolationNote('ピクセルアート');
    expect(note).toContain('ピクセルアート');
    expect(note).toContain('この作品を開いている間だけ');
  });
});
