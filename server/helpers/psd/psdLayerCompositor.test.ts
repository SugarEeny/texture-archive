// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  compositeLayerTree,
  type CompositorNode,
  type CompositorLayerNode,
  type CompositorGroupNode,
  type CompositorMask
} from './psdLayerCompositor';
import type { StraightRegionRaster } from './psdPixelOps';

/**
 * 単色・不透明の `StraightRegionRaster` を作る（既定は 1x1、(0,0)）。手順7c-3で
 * 葉は straight 8bit になったため、`r/g/b/a`（0..1 の指定）は `Math.round(x*255)`
 * で 8bit に量子化してから保存する（実物の decode 結果と同じ丸め）。0.5 のように
 * 255 で割り切れない値は 128/255≈0.50196 のような誤差が乗る —
 * 個々のテストの許容誤差（`expectClose` の precision）はそれを踏まえて選んでいる
 */
function solid(
  r: number,
  g: number,
  b: number,
  a = 1,
  opts: { left?: number; top?: number; width?: number; height?: number } = {}
): StraightRegionRaster {
  const width = opts.width ?? 1;
  const height = opts.height ?? 1;
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data[p * 4] = Math.round(r * 255);
    data[p * 4 + 1] = Math.round(g * 255);
    data[p * 4 + 2] = Math.round(b * 255);
    data[p * 4 + 3] = Math.round(a * 255);
  }
  return { left: opts.left ?? 0, top: opts.top ?? 0, width, height, data };
}

/** 1x1（既定は(0,0)）のマスク値（0..1 を指定、8bit に量子化して保存）を作る */
function maskValue(
  v: number,
  opts: { left?: number; top?: number; outsideValue?: number } = {}
): CompositorMask {
  return {
    left: opts.left ?? 0,
    top: opts.top ?? 0,
    width: 1,
    height: 1,
    values: new Uint8Array([Math.round(v * 255)]),
    outsideValue: opts.outsideValue
  };
}

function layer(
  opts: Partial<CompositorLayerNode> & Pick<CompositorLayerNode, 'raster'>
): CompositorLayerNode {
  return {
    kind: 'layer',
    visible: true,
    opacity: 1,
    blendMode: 'normal',
    clipping: false,
    ...opts
  };
}

function group(
  opts: Partial<CompositorGroupNode> & Pick<CompositorGroupNode, 'children'>
): CompositorGroupNode {
  return {
    kind: 'group',
    visible: true,
    opacity: 1,
    blendMode: 'normal',
    clipping: false,
    isPassThrough: false,
    ...opts
  };
}

// 手順7c-3: 葉は straight 8bit（solid ヘルパー参照）なので、0.5 のような非境界値は
// 1/255 規模の丸め誤差を持つ。既定 precision はそれを吸収できる値にしている
function expectClose(actual: Float32Array, expected: number[], precision = 2): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) {
    expect(actual[i]).toBeCloseTo(expected[i], precision);
  }
}

describe('compositeLayerTree（手順6a: 骨格）', () => {
  it('単一レイヤー: 半透明の青を透明な backdrop に乗せると premultiplied のまま出る', async () => {
    const node = layer({ opacity: 0.5, raster: solid(0, 0, 1, 1) });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0.5, 0.5]);
  });

  it('children は下から上の順: 配列の先頭（下）に後続（上）が normal で重なる', async () => {
    const bottom = layer({ raster: solid(1, 0, 0, 1) });
    const top = layer({ raster: solid(0, 0, 1, 1) });
    // bottom が先（index 0）→ top が後に乗る。結果は不透明な青（bottom は完全に隠れる）
    expectClose(await compositeLayerTree([bottom, top], 1, 1), [0, 0, 1, 1]);
  });

  it('非表示レイヤーは合成に含めない', async () => {
    const node = layer({ visible: false, raster: solid(1, 0, 0, 1) });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0, 0]);
  });

  it('raster が null（renderable:false）のレイヤーは合成に含めない', async () => {
    const node = layer({ raster: null });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0, 0]);
  });

  it('空グループ（children:[]）は何も合成しない', async () => {
    const node = group({ children: [] });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0, 0]);
  });

  it('非表示グループは子ごと合成に含めない', async () => {
    const child = layer({ raster: solid(1, 0, 0, 1) });
    const node = group({ visible: false, children: [child] });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0, 0]);
  });

  it('孤立グループと pass through は異なる結果になる（group の blendMode は孤立グループでのみ、外側への合成時に効く）', async () => {
    // 下敷き: 不透明な赤。グループの中身: 不透明な灰色50%（normal）
    // グループ自身の blendMode は 'multiply'
    const redBackdrop = layer({ raster: solid(1, 0, 0, 1) });
    const child = layer({ raster: solid(0.5, 0.5, 0.5, 1) });
    const isolated = group({ blendMode: 'multiply', children: [child] });
    const passThrough: CompositorNode = { ...isolated, isPassThrough: true };

    // 孤立: 子はまず透明な backdrop 上で flatten（灰色50%のまま）→ multiply(赤, 灰色50%) = (0.5,0,0)
    expectClose(await compositeLayerTree([redBackdrop, isolated], 1, 1), [0.5, 0, 0, 1]);
    // pass through: グループの blendMode は無視され、子自身の 'normal' が赤の上に直接乗る
    expectClose(await compositeLayerTree([redBackdrop, passThrough], 1, 1), [0.5, 0.5, 0.5, 1]);
  });

  it('孤立グループの不透明度は flatten 後に一度だけ効く（子には伝わらない）', async () => {
    // 子2枚（不透明な赤・不透明な青、normal）→ flatten すると青一色（上が完全に覆う）。
    // グループ opacity=0.5 → 透明な backdrop に 50% で乗るので premultiplied は青の半分
    const red = layer({ raster: solid(1, 0, 0, 1) });
    const blue = layer({ raster: solid(0, 0, 1, 1) });
    const node = group({ opacity: 0.5, children: [red, blue] });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0.5, 0.5]);
  });

  it('pass through の不透明度は乗算チェーンで子孫まで累積する（3段の入れ子）', async () => {
    const leaf = layer({ opacity: 0.8, raster: solid(1, 1, 1, 1) });
    const middle = group({ opacity: 0.5, isPassThrough: true, children: [leaf] });
    const outer = group({ opacity: 0.5, isPassThrough: true, children: [middle] });
    // 実効不透明度 = 0.8 * 0.5 * 0.5 = 0.2（premultiplied 白なので全チャンネル同値）
    expectClose(await compositeLayerTree([outer], 1, 1), [0.2, 0.2, 0.2, 0.2]);
  });
});

describe('compositeLayerTree（手順6b: クリッピング）', () => {
  it('クリップされたレイヤーは土台に normal で乗る（Blend Clipped Layers as Group）', async () => {
    const base = layer({ raster: solid(1, 0, 0, 1) }); // 不透明な赤
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 1) }); // 不透明な青
    // 土台+クリップを flatten すると青一色（normal が上に乗るので土台の赤は隠れる）
    expectClose(await compositeLayerTree([base, clip], 1, 1), [0, 0, 1, 1]);
  });

  it('土台の blendMode・不透明度が run 全体の外側への合成に使われる', async () => {
    // 土台: 不透明な灰色50%、blendMode='multiply'。クリップ: 不透明な白（normal, 変化なし）
    // 下敷き: 不透明な赤
    const redBackdrop = layer({ raster: solid(1, 0, 0, 1) });
    const base = layer({ blendMode: 'multiply', raster: solid(0.5, 0.5, 0.5, 1) });
    const clip = layer({ clipping: true, raster: solid(1, 1, 1, 1) });
    // flatten(土台+クリップ) = 白（クリップが normal で完全に覆う）。
    // それを土台の blendMode='multiply' で赤に合成 → multiply(赤, 白) = 赤のまま
    expectClose(await compositeLayerTree([redBackdrop, base, clip], 1, 1), [1, 0, 0, 1]);
  });

  it('クリップされたレイヤーは土台の alpha の内側だけに効く（土台が半透明なら追随も按分される）', async () => {
    // 土台: 半透明50%の赤。クリップ: 不透明な青（normal）
    const base = layer({ raster: solid(1, 0, 0, 0.5) });
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 1) });
    // クリップは土台の alpha(0.5) でクリップされてから土台に normal で乗る:
    // クリップ後の青 premultiplied = (0,0,0.5,0.5)。土台(0.5,0,0,0.5)への over:
    // inv=1-0.5=0.5 → r=0+0.5*0.5=0.25, g=0, b=0.5+0*0.5=0.5, a=0.5+0.5*0.5=0.75
    expectClose(await compositeLayerTree([base, clip], 1, 1), [0.25, 0, 0.5, 0.75]);
  });

  it('土台が非表示なら、クリップされたレイヤーごと合成に含めない', async () => {
    const base = layer({ visible: false, raster: solid(1, 0, 0, 1) });
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 1) });
    expectClose(await compositeLayerTree([base, clip], 1, 1), [0, 0, 0, 0]);
  });

  it('run 内の個々のクリップは非表示ならそのノードだけ飛ばす（土台・他の追随は残る）', async () => {
    const base = layer({ raster: solid(1, 0, 0, 1) });
    const hiddenClip = layer({ clipping: true, visible: false, raster: solid(0, 0, 1, 1) });
    const visibleClip = layer({ clipping: true, opacity: 0.5, raster: solid(0, 1, 0, 1) });
    // hiddenClip は無視され、土台(赤)の上に visibleClip(緑50%)だけが乗る
    // → 実際は premultiplied over 計算: esr=0,esg=0.5,esb=0,esa=0.5、
    //   inv=0.5 → r=0+1*0.5=0.5, g=0.5+0=0.5, b=0, a=0.5+1*0.5=1
    expectClose(await compositeLayerTree([base, hiddenClip, visibleClip], 1, 1), [0.5, 0.5, 0, 1]);
  });

  it('配列の先頭で土台の無い孤立クリップは通常ノードとして扱う（クラッシュしない）', async () => {
    const orphanClip = layer({ clipping: true, raster: solid(0, 1, 0, 1) });
    expectClose(await compositeLayerTree([orphanClip], 1, 1), [0, 1, 0, 1]);
  });

  it('グループも土台・クリップ対象になれる（グループは孤立合成してから扱う）', async () => {
    // 土台グループ（中身: 不透明な赤1枚の孤立グループ）。クリップ: 半透明50%の青
    const redChild = layer({ raster: solid(1, 0, 0, 1) });
    const baseGroup = group({ children: [redChild] });
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 0.5) });
    // flatten(baseGroup) = 赤そのもの（グループ自身の opacity は run 全体の外側への
    // 合成でまとめて1回だけ効く — 通常レイヤーが土台の場合と同じ扱い）。
    // local = 赤の上に半透明50%の青を normal で over:
    // inv=0.5 → r=0+1*0.5=0.5, b=0.5+0*0.5=0.5, a=0.5+1*0.5=1 → (0.5,0,0.5,1)
    // baseGroup.opacity=1 なのでそのまま外側へ
    expectClose(await compositeLayerTree([baseGroup, clip], 1, 1), [0.5, 0, 0.5, 1]);
  });
});

describe('compositeLayerTree（手順6b: マスク）', () => {
  it('レイヤーマスクは r/g/b/a 全部に mask 値を掛ける', async () => {
    const node = layer({ raster: solid(0, 0, 1, 1), mask: maskValue(0.5) });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0.5, 0.5]);
  });

  it('マスク値0は完全に隠す', async () => {
    const node = layer({ raster: solid(1, 0, 0, 1), mask: maskValue(0) });
    expectClose(await compositeLayerTree([node], 1, 1), [0, 0, 0, 0]);
  });

  it('孤立グループのマスクは flatten 後に一度だけ効く', async () => {
    const child = layer({ raster: solid(1, 1, 1, 1) });
    const node = group({ children: [child], mask: maskValue(0.5) });
    expectClose(await compositeLayerTree([node], 1, 1), [0.5, 0.5, 0.5, 0.5]);
  });

  it('pass through グループのマスクは inheritedMask として子孫まで乗算で伝わる', async () => {
    const leaf = layer({ raster: solid(1, 1, 1, 1) });
    const middle = group({ isPassThrough: true, children: [leaf], mask: maskValue(0.5) });
    const outer = group({ isPassThrough: true, children: [middle], mask: maskValue(0.5) });
    // 0.5 × 0.5 = 0.25
    expectClose(await compositeLayerTree([outer], 1, 1), [0.25, 0.25, 0.25, 0.25]);
  });

  it('マスクとクリッピングは両立する（クリップされたレイヤー自身のマスクも効く）', async () => {
    const base = layer({ raster: solid(1, 0, 0, 1) }); // 不透明な赤
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 1), mask: maskValue(0.5) });
    // クリップ自身のマスク(0.5)を先に適用 → premultiplied(0,0,0.5,0.5)。
    // 土台の alpha(1)でクリップしても変わらない。土台へ normal で over:
    // inv=0.5 → r=0+1*0.5=0.5, b=0.5+0*0.5=0.5, a=0.5+1*0.5=1
    expectClose(await compositeLayerTree([base, clip], 1, 1), [0.5, 0, 0.5, 1]);
  });

  it('土台自身（葉）がマスクを持つ場合も適用される（手順7c-3: 土台は straight → premultiplied へ変換する経路）', async () => {
    // 不透明な赤にマスク0.5を掛けるので、結果は「alpha=0.5の赤」を土台にした場合と同じになる
    const base = layer({ raster: solid(1, 0, 0, 1), mask: maskValue(0.5) });
    const clip = layer({ clipping: true, raster: solid(0, 0, 1, 1) }); // 不透明な青
    expectClose(await compositeLayerTree([base, clip], 1, 1), [0.25, 0, 0.5, 0.75]);
  });
});

describe('compositeLayerTree（手順7c: bbox 単位）', () => {
  it('葉のラスタがキャンバスより小さい bbox でも、正しい位置に合成される', async () => {
    // 3x1 のキャンバス。葉は (1,0) に 1x1 だけ存在する
    const node = layer({ raster: solid(0, 0, 1, 1, { left: 1, top: 0 }) });
    const result = await compositeLayerTree([node], 3, 1);
    // (0,0) と (2,0) は透明のまま、(1,0) だけ青
    expectClose(result, [0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
  });

  it('孤立グループの作業バッファは子の bbox の和のサイズになる（キャンバス全体ではない）', async () => {
    // キャンバス5x1。子は (1,0) と (3,0) にだけ存在する不透明レイヤー
    const left = layer({ raster: solid(1, 0, 0, 1, { left: 1, top: 0 }) });
    const right = layer({ raster: solid(0, 0, 1, 1, { left: 3, top: 0 }) });
    const node = group({ blendMode: 'multiply', children: [left, right] });
    // 子の bbox の和は (1,0)-(4,1)（幅3）。それぞれ独立した位置に描かれ、
    // 孤立グループを赤backdropの上へ multiply で合成しても各位置の色はそのまま透けて見える
    // （何もない場所どうしが重ならないため）
    const redBackdrop = layer({ raster: solid(1, 1, 1, 1, { width: 5, height: 1 }) });
    const result = await compositeLayerTree([redBackdrop, node], 5, 1);
    // (1,0)=赤 multiply 白=赤のまま、(3,0)=青
    expectClose(result.slice(4, 8), [1, 0, 0, 1]);
    expectClose(result.slice(12, 16), [0, 0, 1, 1]);
  });

  it('signal が中断済みなら AbortError で reject する', async () => {
    const controller = new AbortController();
    controller.abort();
    const node = layer({ raster: solid(1, 0, 0, 1) });
    await expect(compositeLayerTree([node], 1, 1, controller.signal)).rejects.toMatchObject({
      name: 'AbortError'
    });
  });

  it('合成の途中で中断すると AbortError で reject する（複数レイヤーの途中で abort する）', async () => {
    const controller = new AbortController();
    const nodes = Array.from({ length: 5 }, (_, i) => layer({ raster: solid(i / 5, 0, 0, 1) }));
    const promise = compositeLayerTree(nodes, 1, 1, controller.signal);
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});
