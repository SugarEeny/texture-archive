import { describe, it, expect } from 'vitest';
import {
  RENDERED_IMAGE_EXTENSIONS,
  isRenderedImageFileName,
  isPageImageFileName
} from './renderedImageKinds';

describe('RENDERED_IMAGE_EXTENSIONS', () => {
  it('psd と clip のみを含む', () => {
    expect([...RENDERED_IMAGE_EXTENSIONS].sort()).toEqual(['clip', 'psd']);
  });
});

describe('isRenderedImageFileName', () => {
  it('psd / clip を true にする（大文字拡張子も）', () => {
    expect(isRenderedImageFileName('foo.psd')).toBe(true);
    expect(isRenderedImageFileName('foo.PSD')).toBe(true);
    expect(isRenderedImageFileName('foo.clip')).toBe(true);
    expect(isRenderedImageFileName('foo.CLIP')).toBe(true);
  });

  it('sharp で直接読める画像・拡張子無しは false にする', () => {
    expect(isRenderedImageFileName('foo.jpg')).toBe(false);
    expect(isRenderedImageFileName('foo.png')).toBe(false);
    expect(isRenderedImageFileName('foo')).toBe(false);
  });
});

describe('isPageImageFileName', () => {
  it('sharp 直読み画像・psd・clip はすべて true', () => {
    expect(isPageImageFileName('foo.jpg')).toBe(true);
    expect(isPageImageFileName('foo.psd')).toBe(true);
    expect(isPageImageFileName('foo.clip')).toBe(true);
  });

  it('画像でも psd/clip でもない拡張子は false', () => {
    expect(isPageImageFileName('foo.mp4')).toBe(false);
    expect(isPageImageFileName('foo.txt')).toBe(false);
  });
});
