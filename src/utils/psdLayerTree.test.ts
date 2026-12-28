import { describe, it, expect } from 'vitest';
import {
  buildChipGroups,
  countLayers,
  findPsdPageNumbers,
  isEffectivelyVisible,
  pendingIds,
  toggleFlip,
  type PsdCandidateFile
} from './psdLayerTree';
import type { PsdLayerNodeDto } from '../types/psdLayers';

function layer(id: number, overrides: Partial<PsdLayerNodeDto> = {}): PsdLayerNodeDto {
  return {
    id,
    name: `layer-${id}`,
    kind: 'layer',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: id,
    ...overrides
  };
}

function group(
  id: number,
  children: PsdLayerNodeDto[],
  overrides: Partial<PsdLayerNodeDto> = {}
): PsdLayerNodeDto {
  return {
    id,
    name: `group-${id}`,
    kind: 'group',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: id,
    children,
    ...overrides
  };
}

describe('findPsdPageNumbers', () => {
  const file = (fileIndex: number, fileName: string | null): PsdCandidateFile => ({
    fileIndex,
    fileName
  });

  it('image 作品で拡張子が .psd（大文字含む）のファイルのページ番号を返す（fileIndex 順の n 番目 = n ページ目）', () => {
    const files = [file(0, 'a.psd'), file(1, 'b.png'), file(2, 'c.PSD')];
    expect(findPsdPageNumbers(files, 'image')).toEqual(new Set([1, 3]));
  });

  it('fileIndex の順序に依存しない（渡された配列の順ではなく fileIndex でソートする）', () => {
    const files = [file(2, 'c.psd'), file(0, 'a.png'), file(1, 'b.psd')];
    expect(findPsdPageNumbers(files, 'image')).toEqual(new Set([2, 3]));
  });

  it('.clip は対象外', () => {
    const files = [file(0, 'a.clip'), file(1, 'b.psd')];
    expect(findPsdPageNumbers(files, 'image')).toEqual(new Set([2]));
  });

  it('image 以外の作品形式（manga/cg 等）は対象外', () => {
    const files = [file(0, 'a.psd')];
    expect(findPsdPageNumbers(files, 'manga')).toEqual(new Set());
    expect(findPsdPageNumbers(files, 'cg')).toEqual(new Set());
  });

  it('先頭ファイルが .pdf の PDF コンテナは対象外', () => {
    const files = [file(0, 'a.pdf')];
    expect(findPsdPageNumbers(files, 'image')).toEqual(new Set());
  });

  it('fileName が null のファイルは無視する', () => {
    const files = [file(0, null), file(1, 'b.psd')];
    expect(findPsdPageNumbers(files, 'image')).toEqual(new Set([2]));
  });
});

describe('buildChipGroups', () => {
  it('第1階層のグループごとに直下のノードをチップにする（clipped は除く）', () => {
    const g1 = group(1, [
      layer(2),
      layer(3, { clipped: true }),
      group(4, [layer(5)]) // サブフォルダもチップになる（孫は展開しない）
    ]);
    const result = buildChipGroups([g1]);
    expect(result).toHaveLength(1);
    expect(result[0].group).toBe(g1);
    expect(result[0].chips.map((c) => c.id)).toEqual([2, 4]);
  });

  it('第1階層の単独レイヤーはチップグループを作らない', () => {
    const g1 = group(1, [layer(2)]);
    const soloLayer = layer(10);
    const result = buildChipGroups([soloLayer, g1]);
    expect(result).toHaveLength(1);
    expect(result[0].group.id).toBe(1);
  });

  it('空のグループはチップ 0 件で返す', () => {
    const g1 = group(1, []);
    expect(buildChipGroups([g1])).toEqual([{ group: g1, chips: [] }]);
  });
});

describe('isEffectivelyVisible', () => {
  it('flips に無ければ保存時の visible をそのまま返す', () => {
    const tree = [layer(1, { visible: true }), layer(2, { visible: false })];
    expect(isEffectivelyVisible(1, new Set(), tree)).toBe(true);
    expect(isEffectivelyVisible(2, new Set(), tree)).toBe(false);
  });

  it('flips に含まれていれば反転する', () => {
    const tree = [layer(1, { visible: true })];
    expect(isEffectivelyVisible(1, new Set([1]), tree)).toBe(false);
  });

  it('renderable:false のノードは反転を無視する', () => {
    const tree = [layer(1, { visible: true, renderable: false })];
    expect(isEffectivelyVisible(1, new Set([1]), tree)).toBe(true);
  });

  it('祖先グループが非表示なら、子が visible:true でも実効的には見えない', () => {
    const tree = [group(1, [layer(2, { visible: true })], { visible: false })];
    expect(isEffectivelyVisible(2, new Set(), tree)).toBe(false);
  });

  it('祖先グループを flips で表示に戻すと、子は再び見える', () => {
    const tree = [group(1, [layer(2, { visible: true })], { visible: false })];
    expect(isEffectivelyVisible(2, new Set([1]), tree)).toBe(true);
  });

  it('未知の id は false（安全側）', () => {
    const tree = [layer(1)];
    expect(isEffectivelyVisible(999, new Set(), tree)).toBe(false);
  });
});

describe('countLayers', () => {
  it('グループを除いたレイヤー数を数える（clipped / renderable:false も含む）', () => {
    const tree = [
      layer(1),
      group(2, [layer(3), layer(4, { clipped: true }), layer(5, { renderable: false })]),
      group(6, [])
    ];
    expect(countLayers(tree)).toBe(4);
  });

  it('空配列は 0', () => {
    expect(countLayers([])).toBe(0);
  });
});

describe('toggleFlip', () => {
  it('id が無ければ追加する', () => {
    const tree = [layer(1)];
    const next = toggleFlip(new Set(), 1, tree);
    expect(next).toEqual(new Set([1]));
  });

  it('id があれば取り除く', () => {
    const tree = [layer(1)];
    const next = toggleFlip(new Set([1]), 1, tree);
    expect(next).toEqual(new Set());
  });

  it('元の Set は変更しない', () => {
    const tree = [layer(1)];
    const original = new Set<number>();
    toggleFlip(original, 1, tree);
    expect(original).toEqual(new Set());
  });

  it('renderable:false の id は変えない', () => {
    const tree = [layer(1, { renderable: false })];
    const next = toggleFlip(new Set(), 1, tree);
    expect(next).toEqual(new Set());
  });

  it('木に無い id は変えない', () => {
    const tree = [layer(1)];
    const next = toggleFlip(new Set([2]), 999, tree);
    expect(next).toEqual(new Set([2]));
  });

  it('毎回新しい Set インスタンスを返す', () => {
    const tree = [layer(1)];
    const original = new Set<number>();
    const next = toggleFlip(original, 1, tree);
    expect(next).not.toBe(original);
  });
});

describe('pendingIds', () => {
  it('desired にしかない id を返す', () => {
    expect(pendingIds(new Set([1, 2]), new Set([1]))).toEqual(new Set([2]));
  });

  it('applied にしかない id も返す（対称差）', () => {
    expect(pendingIds(new Set([1]), new Set([1, 2]))).toEqual(new Set([2]));
  });

  it('一致していれば空集合', () => {
    expect(pendingIds(new Set([1, 2]), new Set([2, 1]))).toEqual(new Set());
  });
});
