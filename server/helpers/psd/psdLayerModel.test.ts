// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import type { Layer, Psd } from 'ag-psd';
import { buildPsdLayerModel } from './psdLayerModel';
import { logger } from '../logger';
import type { PsdModelGroupNode, PsdModelLayerNode } from './psdLayerModel';

function fakePsd(children: Layer[]): Psd {
  return { width: 2, height: 2, children } as Psd;
}

function fakeLayer(overrides: Partial<Layer>): Layer {
  return {
    top: 0,
    left: 0,
    bottom: 2,
    right: 2,
    blendMode: 'normal',
    opacity: 1,
    ...overrides
  } as Layer;
}

describe('buildPsdLayerModel: id（上からの先行順）', () => {
  it('children は下から上の順（ag-psd と同じ並び）で保持しつつ、id は上から先行順で振る', () => {
    // ag-psd の並び（下から上）: A, G(children=[X,Y] 下から上), B
    const x = fakeLayer({ name: 'X' });
    const y = fakeLayer({ name: 'Y' });
    const g = fakeLayer({ name: 'G', children: [x, y] });
    const a = fakeLayer({ name: 'A' });
    const b = fakeLayer({ name: 'B' });
    const model = buildPsdLayerModel(fakePsd([a, g, b]));

    // 並びは ag-psd と同じ（下から上）: [A, G, B]
    expect(model.nodes.map((n) => n.name)).toEqual(['A', 'G', 'B']);

    // id は上から先行順: B(最上位で最上段) → G → G の子（上から Y, X）→ A（最下段）
    const [nodeA, nodeG, nodeB] = model.nodes;
    expect(nodeB.id).toBe(0);
    expect(nodeG.id).toBe(1);
    const children = (nodeG as PsdModelGroupNode).children;
    expect(children.map((c) => c.name)).toEqual(['X', 'Y']); // 並びは下から上のまま
    expect(children[1].id).toBe(2); // Y（上）が先
    expect(children[0].id).toBe(3); // X（下）が後
    expect(nodeA.id).toBe(4);
  });
});

describe('buildPsdLayerModel: name（NFC 正規化）', () => {
  it('レイヤー名を NFC に正規化する', () => {
    const nfd = 'バラード'.normalize('NFD');
    const nfc = 'バラード'.normalize('NFC');
    expect(nfd).not.toBe(nfc); // 前提: NFD と NFC は異なるバイト列
    const model = buildPsdLayerModel(fakePsd([fakeLayer({ name: nfd })]));
    expect(model.nodes[0].name).toBe(nfc);
  });
});

describe('buildPsdLayerModel: renderable（調整レイヤー）', () => {
  it('adjustment を持つレイヤーは renderable:false になる', () => {
    const model = buildPsdLayerModel(
      fakePsd([fakeLayer({ name: 'adj', adjustment: { type: 'brightness/contrast' } as never })])
    );
    expect(model.nodes[0].renderable).toBe(false);
  });

  it('通常のレイヤーは renderable:true', () => {
    const model = buildPsdLayerModel(fakePsd([fakeLayer({ name: 'normal' })]));
    expect(model.nodes[0].renderable).toBe(true);
  });
});

describe('buildPsdLayerModel: clipping', () => {
  it('layer.clipping を PsdModelNode.clipping にそのまま反映する', () => {
    const psd = fakePsd([
      fakeLayer({ name: 'base', clipping: false }),
      fakeLayer({ name: 'clip', clipping: true })
    ]);
    const [base, clip] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(base.clipping).toBe(false);
    expect(clip.clipping).toBe(true);
  });
});

describe('buildPsdLayerModel: blendClippendElements', () => {
  it('直後に clipping された兄弟が無ければ blendClippendElements=false でもログを出さない', () => {
    const spy = vi.spyOn(logger, 'info');
    const psd = fakePsd([
      fakeLayer({ name: 'solo', clipping: false, blendClippendElements: false })
    ]);
    buildPsdLayerModel(psd);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('blendClippendElements=false かつ直後にクリップされた兄弟があれば v1 は ON 扱いとしてログを出す', () => {
    const spy = vi.spyOn(logger, 'info');
    const psd = fakePsd([
      fakeLayer({ name: 'base-off', clipping: false, blendClippendElements: false }),
      fakeLayer({ name: 'clip', clipping: true })
    ]);
    buildPsdLayerModel(psd);
    expect(spy).toHaveBeenCalledWith(
      'psdLayerModel',
      expect.stringContaining('blendClippendElements'),
      expect.objectContaining({ name: 'base-off' })
    );
    spy.mockRestore();
  });

  it('blendClippendElements=true（既定）なら直後にクリップがあってもログを出さない', () => {
    const spy = vi.spyOn(logger, 'info');
    const psd = fakePsd([
      fakeLayer({ name: 'base-on', clipping: false, blendClippendElements: true }),
      fakeLayer({ name: 'clip', clipping: true })
    ]);
    buildPsdLayerModel(psd);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('グループでも同じ判定になる（グループ自身が土台になれる）', () => {
    const spy = vi.spyOn(logger, 'info');
    const groupLayer = fakeLayer({
      name: 'group-off',
      clipping: false,
      blendClippendElements: false,
      children: [fakeLayer({ name: 'inner' })]
    });
    const psd = fakePsd([groupLayer, fakeLayer({ name: 'clip', clipping: true })]);
    buildPsdLayerModel(psd);
    expect(spy).toHaveBeenCalledWith(
      'psdLayerModel',
      expect.any(String),
      expect.objectContaining({ name: 'group-off' })
    );
    spy.mockRestore();
  });
});

describe('buildPsdLayerModel: maskPlan', () => {
  it('mask.disabled のレイヤーは maskPlan:null になる', () => {
    const psd = fakePsd([fakeLayer({ name: 'l', mask: { disabled: true, defaultColor: 255 } })]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(node.maskPlan).toBeNull();
  });

  it('mask が無い（layer.mask 未定義）レイヤーは maskPlan:null', () => {
    const psd = fakePsd([fakeLayer({ name: 'l' })]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(node.maskPlan).toBeNull();
  });

  it('defaultColor・density を 0..1 に正規化する', () => {
    const psd = fakePsd([
      fakeLayer({ name: 'l', mask: { disabled: false, defaultColor: 128, userMaskDensity: 0.5 } })
    ]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(node.maskPlan!.defaultValue).toBeCloseTo(128 / 255, 6);
    expect(node.maskPlan!.density).toBe(0.5);
  });

  it('density 未指定は 1（素通し）', () => {
    const psd = fakePsd([fakeLayer({ name: 'l', mask: { disabled: false, defaultColor: 0 } })]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(node.maskPlan!.density).toBe(1);
  });

  it('positionRelativeToLayer:false は保存範囲をそのまま絶対座標として使う', () => {
    const psd = fakePsd([
      fakeLayer({
        name: 'l',
        left: 100,
        top: 100,
        mask: {
          disabled: false,
          defaultColor: 0,
          positionRelativeToLayer: false,
          left: 10,
          top: 20,
          right: 30,
          bottom: 40
        }
      })
    ]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    expect(node.maskPlan).toEqual({
      defaultValue: 0,
      density: 1,
      left: 10,
      top: 20,
      width: 20,
      height: 20
    });
  });

  it('positionRelativeToLayer:true はレイヤー座標系とみなし layer.left/top を足す', () => {
    const psd = fakePsd([
      fakeLayer({
        name: 'l',
        left: 100,
        top: 100,
        mask: {
          disabled: false,
          defaultColor: 0,
          positionRelativeToLayer: true,
          left: 10,
          top: 20,
          right: 30,
          bottom: 40
        }
      })
    ]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelLayerNode[];
    // 絶対座標 = layer.left/top(100,100) + mask.left/top(10,20) = (110,120)
    expect(node.maskPlan).toEqual({
      defaultValue: 0,
      density: 1,
      left: 110,
      top: 120,
      width: 20,
      height: 20
    });
  });

  it('グループの maskPlan も同じ変換を通る', () => {
    const psd = fakePsd([
      fakeLayer({
        name: 'g',
        children: [fakeLayer({ name: 'inner' })],
        mask: { disabled: false, defaultColor: 255 }
      })
    ]);
    const [node] = buildPsdLayerModel(psd).nodes as PsdModelGroupNode[];
    expect(node.kind).toBe('group');
    expect(node.maskPlan!.defaultValue).toBeCloseTo(1, 6);
  });
});
