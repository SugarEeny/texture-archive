import { describe, it, expect } from 'vitest';
import { computeAddModalLayout } from './viewerBookmarkAddLayout';

describe('computeAddModalLayout', () => {
  it('空配列を返す（pages 空）', () => {
    expect(computeAddModalLayout([], 800, 500, 16)).toEqual([]);
  });

  it('空配列を返す（コンテナ幅 0）', () => {
    expect(computeAddModalLayout([{ width: 400, height: 600 }], 0, 500, 16)).toEqual([]);
  });

  it('空配列を返す（コンテナ高さ 0）', () => {
    expect(computeAddModalLayout([{ width: 400, height: 600 }], 800, 0, 16)).toEqual([]);
  });

  describe('単ページ', () => {
    it('縦長: 高さ基準でスケール、幅は containerW 以内', () => {
      // w=400 h=600, container 800x500
      // scale = min(800/400, 500/600) = min(2, 0.833) = 0.833
      const [box] = computeAddModalLayout([{ width: 400, height: 600 }], 800, 500, 16);
      expect(box.height).toBeCloseTo(500 * (400 / 600) * (600 / 400), 1);
      expect(box.height).toBeCloseTo(500, 1);
      expect(box.width).toBeCloseTo((400 / 600) * 500, 1);
    });

    it('横長: 幅基準でスケール、高さは containerH 以内', () => {
      // w=800 h=300, container 600x500
      // scale = min(600/800, 500/300) = min(0.75, 1.667) = 0.75
      const [box] = computeAddModalLayout([{ width: 800, height: 300 }], 600, 500, 16);
      expect(box.width).toBeCloseTo(600, 1);
      expect(box.height).toBeCloseTo(300 * 0.75, 1);
    });
  });

  describe('見開き 2 枚', () => {
    it('高さ基準で収まる場合: 両方 height = containerH', () => {
      // 2 枚とも w=400 h=600 (ratio 0.667)
      // widthAtFullH = 0.667*500 + 0.667*500 = 667, container 800x500
      // 667 + 16 = 683 <= 800 → displayH = 500
      const boxes = computeAddModalLayout(
        [
          { width: 400, height: 600 },
          { width: 400, height: 600 }
        ],
        800,
        500,
        16
      );
      expect(boxes).toHaveLength(2);
      expect(boxes[0].height).toBeCloseTo(500, 1);
      expect(boxes[1].height).toBeCloseTo(500, 1);
    });

    it('横幅オーバーの場合: 合計幅 + gap ≒ containerW', () => {
      // 2 枚とも w=600 h=400 (ratio 1.5)
      // widthAtFullH = 1.5*500 + 1.5*500 = 1500, container 800x500
      // 1500 + 16 > 800 → displayH = (800 - 16) / (1.5 + 1.5) = 784/3 ≈ 261.3
      const boxes = computeAddModalLayout(
        [
          { width: 600, height: 400 },
          { width: 600, height: 400 }
        ],
        800,
        500,
        16
      );
      expect(boxes).toHaveLength(2);
      const totalWidth = boxes[0].width + boxes[1].width;
      expect(totalWidth + 16).toBeCloseTo(800, 1);
      expect(boxes[0].height).toBeCloseTo(boxes[1].height, 1);
    });

    it('縦横混在: 高さが揃い outline が各画像に合う', () => {
      // p1: w=400 h=600 (ratio 0.667), p2: w=800 h=400 (ratio 2.0)
      // widthAtFullH = 0.667*500 + 2.0*500 = 333 + 1000 = 1333, container 1200x500
      // 1333 + 16 > 1200 → displayH = (1200 - 16) / (0.667 + 2.0) ≈ 1184 / 2.667 ≈ 444
      const boxes = computeAddModalLayout(
        [
          { width: 400, height: 600 },
          { width: 800, height: 400 }
        ],
        1200,
        500,
        16
      );
      expect(boxes).toHaveLength(2);
      expect(boxes[0].height).toBeCloseTo(boxes[1].height, 1);
      const ratio0 = boxes[0].width / boxes[0].height;
      const ratio1 = boxes[1].width / boxes[1].height;
      expect(ratio0).toBeCloseTo(400 / 600, 2);
      expect(ratio1).toBeCloseTo(800 / 400, 2);
    });
  });
});
