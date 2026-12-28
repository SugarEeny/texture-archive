import { describe, expect, it } from 'vitest';
import {
  firstRenderedFormatLabel,
  previewIndexOf,
  renderedFormatLabelOf
} from './collectedFilePreview';

describe('previewIndexOf', () => {
  it('ファイル名が不明（undefined）なら 0 とみなす', () => {
    expect(previewIndexOf(undefined)).toBe(0);
  });
  it('<img> で出せる画像の先頭の位置を返す', () => {
    expect(previewIndexOf(['0001.psd', '0002.clip', '0003.png'])).toBe(2);
    expect(previewIndexOf(['0001.JPG'])).toBe(0);
  });
  it('出せる画像が無ければ null（空でも null）', () => {
    expect(previewIndexOf(['0001.psd', '0002.clip'])).toBeNull();
    expect(previewIndexOf([])).toBeNull();
  });
});

describe('renderedFormatLabelOf', () => {
  it('psd / clip は大文字ラベル、それ以外は null', () => {
    expect(renderedFormatLabelOf('0001.psd')).toBe('PSD');
    expect(renderedFormatLabelOf('0001.CLIP')).toBe('CLIP');
    expect(renderedFormatLabelOf('0001.png')).toBeNull();
    expect(renderedFormatLabelOf('noext')).toBeNull();
  });
});

describe('firstRenderedFormatLabel', () => {
  it('先頭にある psd / clip のラベル。無い・不明なら null', () => {
    expect(firstRenderedFormatLabel(['0001.png', '0002.clip', '0003.psd'])).toBe('CLIP');
    expect(firstRenderedFormatLabel(['0001.png'])).toBeNull();
    expect(firstRenderedFormatLabel(undefined)).toBeNull();
  });
});
