import { describe, it, expect } from 'vitest';
import { defaultOpenIds, flattenLayerRows } from './layerTreeRows';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';

const LAYERS: PsdLayerNodeDto[] = [
  {
    id: 1,
    name: '表情',
    kind: 'group',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: 0,
    children: [
      {
        id: 2,
        name: '笑顔',
        kind: 'layer',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 1
      },
      {
        id: 3,
        name: 'サブ',
        kind: 'group',
        visible: true,
        renderable: true,
        clipped: false,
        thumb: 2,
        children: [
          {
            id: 4,
            name: '深い子',
            kind: 'layer',
            visible: true,
            renderable: true,
            clipped: false,
            thumb: 3
          }
        ]
      }
    ]
  },
  {
    id: 5,
    name: '効果_汗',
    kind: 'layer',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: 4
  }
];

describe('defaultOpenIds', () => {
  it('第1階層のグループ id だけを含む', () => {
    expect(defaultOpenIds(LAYERS)).toEqual(new Set([1]));
  });

  it('第1階層の単独レイヤーやネストしたグループは含まない', () => {
    const ids = defaultOpenIds(LAYERS);
    expect(ids.has(3)).toBe(false); // サブ（depth1のグループ）
    expect(ids.has(5)).toBe(false); // 効果_汗（depth0のレイヤー）
  });

  it('layers が null なら空集合', () => {
    expect(defaultOpenIds(null)).toEqual(new Set());
  });
});

describe('flattenLayerRows', () => {
  it('開いているグループの子だけを含める（閉じたグループの子は含めない）', () => {
    const rows = flattenLayerRows(LAYERS, new Set([1])); // 表情だけ開く、サブは閉じる
    const names = rows.map((r) => r.node.name);
    expect(names).toEqual(['表情', '笑顔', 'サブ', '効果_汗']); // 深い子は含まれない
  });

  it('サブも開けば深い子が現れる（depth=2）', () => {
    const rows = flattenLayerRows(LAYERS, new Set([1, 3]));
    const deepChild = rows.find((r) => r.node.id === 4);
    expect(deepChild?.depth).toBe(2);
  });

  it('depth は木の深さどおり（第1階層=0・子=1）', () => {
    const rows = flattenLayerRows(LAYERS, new Set([1]));
    const byId = new Map(rows.map((r) => [r.node.id, r.depth]));
    expect(byId.get(1)).toBe(0); // 表情
    expect(byId.get(2)).toBe(1); // 笑顔
    expect(byId.get(5)).toBe(0); // 効果_汗
  });

  it('第1階層でグループの並びの後に単独レイヤーが続く境目にだけ showDivider を立てる', () => {
    const rows = flattenLayerRows(LAYERS, new Set([1]));
    const dividers = rows.filter((r) => r.showDivider).map((r) => r.node.id);
    expect(dividers).toEqual([5]); // 効果_汗（表情グループの直後）の手前だけ
  });

  it('全て開いた集合でも深い子（第1階層ではない）には showDivider を立てない', () => {
    const rows = flattenLayerRows(LAYERS, new Set([1, 3]));
    const deepChild = rows.find((r) => r.node.id === 4);
    expect(deepChild?.showDivider).toBe(false);
  });

  it('openIds が空なら第1階層だけを返す', () => {
    const rows = flattenLayerRows(LAYERS, new Set());
    expect(rows.map((r) => r.node.id)).toEqual([1, 5]);
  });
});
