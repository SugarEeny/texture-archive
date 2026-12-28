// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import {
  readPsd,
  _createCanvasCallCountForTest,
  _resetCreateCanvasCallCountForTest
} from './agPsd';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';

beforeEach(() => {
  _resetCreateCanvasCallCountForTest();
});

describe('agPsd', () => {
  it('useImageData を渡さずに読むと canvas 経路に入り、注入した createCanvas スタブが呼ばれて例外になる', () => {
    const buffer = buildPsdBuffer({ width: 2, height: 2 });

    expect(() => readPsd(buffer, {})).toThrow(/createCanvas/);
    expect(_createCanvasCallCountForTest()).toBeGreaterThan(0);
  });

  it('useImageData を渡して読むと createCanvas スタブは呼ばれない', () => {
    const buffer = buildPsdBuffer({ width: 2, height: 2 });

    const psd = readPsd(buffer, { useImageData: true, skipThumbnail: true });

    expect(psd.imageData).toBeDefined();
    expect(_createCanvasCallCountForTest()).toBe(0);
  });
});
