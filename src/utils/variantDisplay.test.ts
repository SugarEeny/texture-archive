import { describe, it, expect } from 'vitest';
import {
  isViewerSupported,
  variantFallbackLabel,
  resolveVariantMembers,
  resolveViewerTitle,
  resolveCardVariantLabels,
  resolveCardVariantModalMembers
} from './variantDisplay';
import type { VariantGroupMember } from '../types/ui';

const base: VariantGroupMember = {
  id: 1,
  title: '本体タイトル',
  label: null,
  contentTypeId: 'manga',
  thumbnailUrl: null,
  isMain: true
};

const makeMembers = (overrides: Partial<VariantGroupMember>[] = []): VariantGroupMember[] => [
  base,
  ...overrides.map((o, i) => ({
    id: 10 + i,
    title: `バリアント${i + 1}`,
    label: null,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    isMain: false,
    ...o
  }))
];

describe('isViewerSupported', () => {
  it('manga は true', () => expect(isViewerSupported('manga')).toBe(true));
  it('cg は true', () => expect(isViewerSupported('cg')).toBe(true));
  it('image は true', () => expect(isViewerSupported('image')).toBe(true));
  it('novel は true（文章ビューアー対応）', () => expect(isViewerSupported('novel')).toBe(true));
  it('video は true', () => expect(isViewerSupported('video')).toBe(true));
  it('voice は true（音楽プレイヤー対応）', () => expect(isViewerSupported('voice')).toBe(true));
  it('audio は true（音楽プレイヤー対応）', () => expect(isViewerSupported('audio')).toBe(true));
  it('article は true（記事ビューアー対応）', () =>
    expect(isViewerSupported('article')).toBe(true));
  it('game は false', () => expect(isViewerSupported('game')).toBe(false));
  it('files は false', () => expect(isViewerSupported('files')).toBe(false));
});

describe('variantFallbackLabel', () => {
  // ビューアー・ストレージ画面で同じ表記を使うため、定義はここ 1 か所に集約する
  it('1 始まりの通し番号で "variantN"', () => {
    expect(variantFallbackLabel(1)).toBe('variant1');
    expect(variantFallbackLabel(3)).toBe('variant3');
  });
});

describe('resolveVariantMembers', () => {
  it('空配列を渡すと空配列を返す', () => {
    expect(resolveVariantMembers([], 0)).toEqual([]);
  });

  it('本体（isMain=true）の表示名は label がなければ "main"', () => {
    const members = makeMembers([{}]);
    const result = resolveVariantMembers(members, 1);
    expect(result[0].displayLabel).toBe('main');
  });

  it('本体の label がある場合はそれを優先', () => {
    const members = makeMembers([{}]);
    members[0] = { ...members[0], label: 'オリジナル' };
    const result = resolveVariantMembers(members, 1);
    expect(result[0].displayLabel).toBe('オリジナル');
  });

  it('バリアントの表示名は label がなければ "variant{N}"（1始まり）', () => {
    const members = makeMembers([{}, {}]);
    const result = resolveVariantMembers(members, 1);
    expect(result[1].displayLabel).toBe('variant1');
    expect(result[2].displayLabel).toBe('variant2');
  });

  it('バリアントの label がある場合はそれを優先', () => {
    const members = makeMembers([{ label: '修正版' }, { label: null }]);
    const result = resolveVariantMembers(members, 1);
    expect(result[1].displayLabel).toBe('修正版');
    expect(result[2].displayLabel).toBe('variant2');
  });

  it('label があっても番号は位置（全メンバー内順序）でカウント', () => {
    const members = makeMembers([{ label: 'A' }, { label: null }, { label: 'C' }]);
    const result = resolveVariantMembers(members, 1);
    expect(result[1].displayLabel).toBe('A');
    expect(result[2].displayLabel).toBe('variant2');
    expect(result[3].displayLabel).toBe('C');
  });

  it('activeId と一致するメンバーの isActive が true', () => {
    const members = makeMembers([{}]);
    const result = resolveVariantMembers(members, 10);
    expect(result[0].isActive).toBe(false);
    expect(result[1].isActive).toBe(true);
  });

  it('isViewerSupported が反映される', () => {
    const members = makeMembers([{ contentTypeId: 'game' }]);
    const result = resolveVariantMembers(members, 1);
    expect(result[0].isViewerSupported).toBe(true);
    expect(result[1].isViewerSupported).toBe(false);
  });
});

describe('resolveCardVariantLabels', () => {
  it('空配列を渡すと空配列を返す', () => {
    expect(resolveCardVariantLabels([])).toEqual([]);
  });

  it('本体（isMain=true）の label は label がなければ "main"', () => {
    const members = makeMembers([{}]);
    expect(resolveCardVariantLabels(members)[0]).toBe('main');
  });

  it('本体の label がある場合はそれを優先', () => {
    const members = makeMembers([{}]);
    members[0] = { ...members[0], label: 'オリジナル' };
    expect(resolveCardVariantLabels(members)[0]).toBe('オリジナル');
  });

  it('バリアントの label は無ければ "variantN"（1始まり）', () => {
    const members = makeMembers([{}, {}]);
    const labels = resolveCardVariantLabels(members);
    expect(labels[1]).toBe('variant1');
    expect(labels[2]).toBe('variant2');
  });

  it('バリアントの label がある場合はそれを優先', () => {
    const members = makeMembers([{ label: '修正版' }, { label: null }]);
    const labels = resolveCardVariantLabels(members);
    expect(labels[1]).toBe('修正版');
    expect(labels[2]).toBe('variant2');
  });

  it('label があっても番号は位置（全メンバー内順序）でカウントする（resolveVariantMembers と同じ数え方）', () => {
    const members = makeMembers([{ label: 'A' }, { label: null }, { label: 'C' }]);
    const labels = resolveCardVariantLabels(members);
    expect(labels[1]).toBe('A');
    expect(labels[2]).toBe('variant2');
    expect(labels[3]).toBe('C');
  });
});

describe('resolveCardVariantModalMembers', () => {
  it('空配列を渡すと空配列を返す', () => {
    expect(resolveCardVariantModalMembers([])).toEqual([]);
  });

  it('表示名はビューアーと同じ "main" / "variantN"（同じモーダルなので語彙も同じ）', () => {
    const result = resolveCardVariantModalMembers(makeMembers([{}, {}]));
    expect(result.map((m) => m.displayLabel)).toEqual(['main', 'variant1', 'variant2']);
  });

  it('一覧には「開いている作品」が無いため isActive は全て false', () => {
    const result = resolveCardVariantModalMembers(makeMembers([{}]));
    expect(result.every((m) => !m.isActive)).toBe(true);
  });

  it('ビューアー非対応タイプも選択可能（詳細ページへフォールバックするため）', () => {
    const result = resolveCardVariantModalMembers(
      makeMembers([{ contentTypeId: 'voice' }, { contentTypeId: 'game' }])
    );
    expect(result.every((m) => m.isViewerSupported)).toBe(true);
  });

  it('id / title / thumbnailUrl などの元データは保持する', () => {
    const result = resolveCardVariantModalMembers(
      makeMembers([{ thumbnailUrl: '/api/media/10/thumbnail' }])
    );
    expect(result[1].id).toBe(10);
    expect(result[1].title).toBe('バリアント1');
    expect(result[1].thumbnailUrl).toBe('/api/media/10/thumbnail');
  });
});

describe('resolveViewerTitle', () => {
  it('variantGroup が空ならタイトルのみ・suffix=null・hasSwitcher=false', () => {
    const result = resolveViewerTitle('作品タイトル', [], 1, null);
    expect(result.mainTitle).toBe('作品タイトル');
    expect(result.suffix).toBeNull();
    expect(result.hasSwitcher).toBe(false);
  });

  it('バリアント有りで本体表示中: suffix="main"(label無し)', () => {
    const members = makeMembers([{}]);
    const result = resolveViewerTitle('作品タイトル', members, 1, null);
    expect(result.suffix).toBe('main');
    expect(result.hasSwitcher).toBe(true);
  });

  it('バリアント有りでバリアント表示中: suffix=displayLabel', () => {
    const members = makeMembers([{ label: '修正版' }]);
    const result = resolveViewerTitle('作品タイトル', members, 10, null);
    expect(result.suffix).toBe('修正版');
    expect(result.hasSwitcher).toBe(true);
  });

  it('バリアント有りでバリアント表示中かつ label なし: suffix="variant1"', () => {
    const members = makeMembers([{}]);
    const result = resolveViewerTitle('作品タイトル', members, 10, null);
    expect(result.suffix).toBe('variant1');
  });

  it('parentContent が提供されていれば常にそのタイトルを mainTitle として使う', () => {
    const result = resolveViewerTitle('バリアントタイトル', [], 1, {
      id: 99,
      title: '本体タイトル'
    });
    expect(result.mainTitle).toBe('本体タイトル');
  });
});
