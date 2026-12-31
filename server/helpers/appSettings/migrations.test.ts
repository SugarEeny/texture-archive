// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { migrate, migrateToV14 } from './migrations';

/** migrateToV14 は zod を通す前の生オブジェクトを返す。viewer / views を見るための薄い型 */
type LegacyShape = {
  viewer: {
    text: Record<'pc' | 'sp', Record<string, unknown>>;
    manga: Record<'pc' | 'sp', Record<string, unknown>>;
  };
  views?: unknown;
  video: { preferredCodec: string };
};
import { defaultContentsView, defaultTextViewerSurface, defaultStatsSettings } from './schema';

const viewerV8 = {
  manga: {
    pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  cg: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  text: { pc: { ...defaultTextViewerSurface }, sp: { ...defaultTextViewerSurface } }
};

const settingsV8 = {
  version: 8,
  viewer: viewerV8,
  video: { preferredCodec: 'h264' },
  completionLists: []
};

// v8 は最新版まで連鎖して昇格する
describe('migrate v8 → 最新', () => {
  it('v8 の settings.json が最新版として読める', () => {
    const result = migrate(settingsV8);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('新キー（本文レイアウト・区切り線）は既定で補完される', () => {
    const result = migrateToV14(settingsV8) as LegacyShape;
    expect(result?.viewer.text.pc.layout).toBe('single');
    expect(result?.viewer.text.pc.spreadDivider).toBe(true);
    expect(result?.viewer.text.sp.layout).toBe('single');
  });

  it('既存のユーザー設定は保持される', () => {
    const customized = {
      ...settingsV8,
      viewer: {
        ...viewerV8,
        text: {
          pc: { ...defaultTextViewerSurface, writingMode: 'vertical', fontSize: 22 },
          sp: { ...defaultTextViewerSurface }
        }
      }
    };
    const result = migrateToV14(customized) as LegacyShape;
    expect(result?.viewer.text.pc.writingMode).toBe('vertical');
    expect(result?.viewer.text.pc.fontSize).toBe(22);
  });

  it('昇格済みをそのまま渡しても通る（migrate は冪等）', () => {
    const latest = migrate(settingsV8);
    expect(migrate(latest)?.version).toBe(15);
  });

  it('不正な raw は null', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate('not an object')).toBeNull();
    expect(migrate({ version: 8 })).toBeNull(); // viewer が無い
  });
});

// v9 は viewer の形を変えていない（v8→v9 は version スタンプのみ）ため viewerV8 をそのまま使う
const settingsV9 = { ...settingsV8, version: 9 };

// v9→v10 で追加された作品一覧の設定は v10→v11 で contentsGrid → contentsView へ改名されているため、
// v9 入力を最新版まで通した結果は（v10 のキー名ではなく）現行の contentsView で検証する
describe('migrate v9 → 最新（作品一覧の表示設定が追加される）', () => {
  it('v9 の settings.json が最新版として読める', () => {
    const result = migrate(settingsV9);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('作品一覧の表示設定が出荷時既定で補完される', () => {
    const result = migrate(settingsV9);
    expect(result?.contentsView).toEqual({
      viewMode: 'card',
      mode: 'columns',
      columns: { sp: 1, tb: 2, pc: 3 },
      width: { basis: 'min', px: 280 },
      thumbnailFit: 'cover',
      thumbnailPosition: 'center',
      tile: {
        mode: 'columns',
        columns: { sp: 3, tb: 4, pc: 6 },
        width: { basis: 'min', px: 160 },
        gapPx: 8,
        radius: 'md',
        showTitle: true,
        showBadge: true
      }
    });
  });

  it('既存のユーザー設定は保持される', () => {
    const customized = {
      ...settingsV9,
      viewer: {
        ...viewerV8,
        text: {
          pc: { ...defaultTextViewerSurface, writingMode: 'vertical' },
          sp: { ...defaultTextViewerSurface }
        }
      },
      video: { preferredCodec: 'av1' }
    };
    const result = migrateToV14(customized) as LegacyShape;
    expect(result?.viewer.text.pc.writingMode).toBe('vertical');
    expect(result?.video.preferredCodec).toBe('av1');
  });

  it('最新版をそのまま渡しても通る（migrate は冪等）', () => {
    const latest = migrate(settingsV9);
    expect(migrate(latest)?.version).toBe(15);
  });
});

describe('migrate v10 → v11（contentsGrid → contentsView へ改名）', () => {
  const settingsV10 = {
    version: 10,
    viewer: viewerV8,
    video: { preferredCodec: 'h264' },
    contentsGrid: {
      mode: 'width',
      columns: { sp: 2, tb: 3, pc: 5 },
      width: { basis: 'max', px: 320 }
    },
    completionLists: []
  };

  it('v10 の contentsGrid が v11 として読める', () => {
    const result = migrate(settingsV10);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('contentsGrid の値がそのまま contentsView へ移る（viewMode は新設のため既定で補完）', () => {
    const result = migrate(settingsV10);
    expect(result?.contentsView).toEqual({
      ...settingsV10.contentsGrid,
      viewMode: 'card',
      thumbnailFit: 'cover',
      thumbnailPosition: 'center',
      tile: {
        mode: 'columns',
        columns: { sp: 3, tb: 4, pc: 6 },
        width: { basis: 'min', px: 160 },
        gapPx: 8,
        radius: 'md',
        showTitle: true,
        showBadge: true
      }
    });
  });

  it('v10 の contentsGrid に viewMode が無くても card で補完される', () => {
    const result = migrate(settingsV10);
    expect(result?.contentsView.viewMode).toBe('card');
  });

  it('旧 contentsGrid キーは残らない（.strict() のため残っていると parse に失敗し既定へ落ちる）', () => {
    const result = migrate(settingsV10);
    expect(result && 'contentsGrid' in result).toBe(false);
  });

  it('contentsGrid が無い v10 も通り、出荷時既定の contentsView で補完される', () => {
    const withoutGrid: Record<string, unknown> = { ...settingsV10 };
    delete withoutGrid.contentsGrid;
    const result = migrate(withoutGrid);
    expect(result?.contentsView).toEqual({
      viewMode: 'card',
      mode: 'columns',
      columns: { sp: 1, tb: 2, pc: 3 },
      width: { basis: 'min', px: 280 },
      thumbnailFit: 'cover',
      thumbnailPosition: 'center',
      tile: {
        mode: 'columns',
        columns: { sp: 3, tb: 4, pc: 6 },
        width: { basis: 'min', px: 160 },
        gapPx: 8,
        radius: 'md',
        showTitle: true,
        showBadge: true
      }
    });
  });

  it('v11 をそのまま渡しても通る（migrate は冪等）', () => {
    const v11 = migrate(settingsV10);
    expect(migrate(v11)?.version).toBe(15);
  });
});

describe('migrate v11 → v12（サムネイルの表示方法が追加される）', () => {
  const settingsV11 = {
    version: 11,
    viewer: viewerV8,
    video: { preferredCodec: 'h264' },
    contentsView: {
      viewMode: 'list',
      mode: 'width',
      columns: { sp: 2, tb: 3, pc: 5 },
      width: { basis: 'max', px: 320 }
    },
    completionLists: []
  };

  it('v11 の settings.json が最新版として読める', () => {
    const result = migrate(settingsV11);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('サムネイルの表示方法が出荷時既定（cover）で補完される', () => {
    const result = migrate(settingsV11);
    expect(result?.contentsView.thumbnailFit).toBe('cover');
  });

  it('既存の contentsView（表示形式・列数・幅）は保持される', () => {
    const result = migrate(settingsV11);
    expect(result?.contentsView).toEqual({
      ...settingsV11.contentsView,
      thumbnailFit: 'cover',
      thumbnailPosition: 'center',
      tile: {
        mode: 'columns',
        columns: { sp: 3, tb: 4, pc: 6 },
        width: { basis: 'min', px: 160 },
        gapPx: 8,
        radius: 'md',
        showTitle: true,
        showBadge: true
      }
    });
  });

  it('最新版をそのまま渡しても通る（migrate は冪等）', () => {
    const v12 = migrate(settingsV11);
    expect(migrate(v12)?.version).toBe(15);
  });
});

describe('migrate v12 → v13（タイル表示が追加される）', () => {
  const settingsV12 = {
    version: 12,
    viewer: viewerV8,
    video: { preferredCodec: 'h264' },
    contentsView: {
      viewMode: 'list',
      mode: 'width',
      columns: { sp: 2, tb: 3, pc: 5 },
      width: { basis: 'max', px: 320 },
      thumbnailFit: 'contain'
    },
    completionLists: []
  };

  it('v12 の settings.json が v13 として読める', () => {
    const result = migrate(settingsV12);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('タイル表示の設定が出荷時既定で補完される', () => {
    const result = migrate(settingsV12);
    expect(result?.contentsView.tile).toEqual({
      mode: 'columns',
      columns: { sp: 3, tb: 4, pc: 6 },
      width: { basis: 'min', px: 160 },
      gapPx: 8,
      radius: 'md',
      showTitle: true,
      showBadge: true
    });
  });

  it('既存の contentsView（表示形式・列数・幅・サムネ表示方法）は保持される', () => {
    const result = migrate(settingsV12);
    expect(result?.contentsView).toMatchObject(settingsV12.contentsView);
  });

  it('v13 をそのまま渡しても通る（migrate は冪等）', () => {
    const v13 = migrate(settingsV12);
    expect(migrate(v13)?.version).toBe(15);
  });
});

describe('migrate v13 → v14（カスタムビューが追加される）', () => {
  const settingsV13 = {
    version: 13,
    viewer: viewerV8,
    video: { preferredCodec: 'h264' },
    contentsView: { ...defaultContentsView },
    completionLists: []
  };

  it('v13 の settings.json が v14 として読める', () => {
    const result = migrate(settingsV13);
    expect(result).not.toBeNull();
    expect(result?.version).toBe(15);
  });

  it('カスタムビューは空配列で補完される', () => {
    expect((migrateToV14(settingsV13) as LegacyShape)?.views).toBeUndefined();
  });

  it('保存済みのカスタムビューはそのまま残る', () => {
    const view = {
      id: 'v1',
      name: '未読の漫画',
      icon: 'list-filter',
      query: 'ct=manga&sort=rating:desc',
      view: { ...defaultContentsView }
    };
    const result = migrateToV14({ ...settingsV13, version: 14, views: [view] }) as LegacyShape;
    expect(result?.views).toEqual([view]);
  });

  it('v14 をそのまま渡しても通る（migrate は冪等）', () => {
    const v14 = migrate(settingsV13);
    expect(migrate(v14)?.version).toBe(15);
  });
});

describe('migrate v14 → v15（viewer / views をユーザー設定へ分離）', () => {
  const v14 = {
    version: 14,
    viewer: viewerV8,
    video: { preferredCodec: 'h264' },
    contentsView: { ...defaultContentsView },
    completionLists: [],
    views: []
  };

  it('version が 15 になる', () => {
    expect(migrate(v14)?.version).toBe(15);
  });

  // appSettingsSchema は .strict() なので、旧キーが残ったままだと未知キー扱いで
  // parse に失敗し、store.ts の recover() が走って **設定全体が既定へリセット**される。
  // v10→v11 の contentsGrid、v7→v8 の scrollProgressDisplay で既に踏んだ罠
  it('viewer / views キーを削除する（残すと設定全体が既定へリセットされる）', () => {
    const result = migrate(v14) as unknown as Record<string, unknown>;
    expect(result).not.toBeNull();
    expect('viewer' in result).toBe(false);
    expect('views' in result).toBe(false);
  });

  it('サーバー設定（video / completionLists / contentsView）は残る', () => {
    const result = migrate(v14);
    expect(result?.video).toBeDefined();
    expect(result?.completionLists).toBeDefined();
    expect(result?.contentsView).toBeDefined();
  });

  it('v15 をそのまま渡しても通る（migrate は冪等）', () => {
    const v15 = migrate(v14);
    expect(migrate(v15)?.version).toBe(15);
  });

  it('viewer / views を持つ v15 相当を渡しても旧キーを落として通る', () => {
    const dirty = { ...(migrate(v14) as object), viewer: {}, views: [] };
    const result = migrate(dirty) as unknown as Record<string, unknown> | null;
    expect(result).not.toBeNull();
    expect('viewer' in (result as object)).toBe(false);
  });
});

/**
 * 統計設定（stats）は **version を上げずに** 追加した。
 *
 * 既定値の変更・キー名の変更なら migrateVxtoVy が要る（v6→v7 の情報帯上書き / v7→v8 の
 * scrollProgressDisplay 改名 / v10→v11 の contentsGrid 改名）が、新キーの追加は
 * v8→v9・v9→v10・v11→v12・v12→v13・v13→v14 と同じく zod の .default() が補完するため
 * version スタンプすら不要になる。ここではその前提が実際に成り立つことを固定する。
 */
describe('stats キー追加（version は 15 のまま）', () => {
  it('stats 無しの v15 をそのまま渡すと既定値で補完される', () => {
    const v15 = {
      version: 15,
      video: { preferredCodec: 'h264' },
      contentsView: { ...defaultContentsView },
      completionLists: []
    };
    expect(migrate(v15)?.stats).toEqual(defaultStatsSettings);
  });

  it('旧バージョン（v13）からの連鎖でも stats が既定値で入る', () => {
    const v13 = {
      version: 13,
      viewer: viewerV8,
      video: { preferredCodec: 'h264' },
      contentsView: { ...defaultContentsView },
      completionLists: []
    };
    expect(migrate(v13)?.stats).toEqual(defaultStatsSettings);
  });

  it('保存済みの stats は上書きされない', () => {
    const v15 = {
      version: 15,
      video: { preferredCodec: 'h264' },
      contentsView: { ...defaultContentsView },
      completionLists: [],
      stats: { ...defaultStatsSettings, dayBoundaryHour: 0 }
    };
    expect(migrate(v15)?.stats.dayBoundaryHour).toBe(0);
  });

  // 放置サブスクの判定日数も同じ理屈で version を上げずに足す。
  // 新キーを知らない stats が弾かれると設定全体が既定へ落ちるため、ここで固定する
  it('subscriptionIdleDays 無しの stats は既定 90 で補完され、他のキーは保たれる', () => {
    const { subscriptionIdleDays: _omit, ...legacyStats } = defaultStatsSettings;
    const v15 = {
      version: 15,
      video: { preferredCodec: 'h264' },
      contentsView: { ...defaultContentsView },
      completionLists: [],
      stats: { ...legacyStats, dayBoundaryHour: 0 }
    };
    const result = migrate(v15);

    expect(result?.version).toBe(15);
    expect(result?.stats.subscriptionIdleDays).toBe(90);
    expect(result?.stats.dayBoundaryHour).toBe(0);
  });
});

/**
 * 「同じ出版社」→「同じパブリッシャー」は既定値だけ直していたため、保存済みの settings.json に
 * 旧名が残り読了画面に出続けた。version は上げず、読み込み時に旧既定名のままの行だけ読み替える
 */
describe('読了リスト名の読み替え（version は 15 のまま）', () => {
  const publisherList = (name: string) => ({
    id: 'default-publisher',
    name,
    relation: 'publisher',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  });
  const v15With = (lists: unknown[]) => ({
    version: 15,
    video: { preferredCodec: 'h264' },
    contentsView: { ...defaultContentsView },
    completionLists: lists
  });

  it('旧既定名「同じ出版社」のままなら「同じパブリッシャー」へ読み替える', () => {
    const result = migrate(v15With([publisherList('同じ出版社')]));
    expect(result?.completionLists[0]?.name).toBe('同じパブリッシャー');
  });

  it('ユーザーが付けた名前と、既定以外の行の同名は変えない', () => {
    const custom = { ...publisherList('同じ出版社'), id: 'user-1' };
    const result = migrate(v15With([publisherList('サークルの他作品'), custom]));
    expect(result?.completionLists.map((l) => l.name)).toEqual(['サークルの他作品', '同じ出版社']);
  });
});
