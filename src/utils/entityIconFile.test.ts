import { describe, it, expect } from 'vitest';
import {
  ICON_ACCEPT_ATTR,
  ICON_ACCEPT_TYPES,
  ICON_MAX_BYTES,
  validateIconFile
} from './entityIconFile';

const file = (type: string, name = 'a', size = 10) => ({ type, name, size });

describe('validateIconFile', () => {
  it.each(['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'])(
    '%s は受け付ける',
    (mime) => {
      expect(validateIconFile(file(mime))).toBeNull();
    }
  );

  it('SVG を受け付ける（サーバーがサニタイズする。バナーとは違う）', () => {
    expect(validateIconFile(file('image/svg+xml', 'logo.svg'))).toBeNull();
  });

  it('MIME が空なら拡張子で判定する（svg / jpg を含む）', () => {
    expect(validateIconFile(file('', 'logo.SVG'))).toBeNull();
    expect(validateIconFile(file('', 'a.jpg'))).toBeNull();
    expect(validateIconFile(file('', 'a.bmp'))).not.toBeNull();
  });

  it('対応外の形式は理由を返す', () => {
    expect(validateIconFile(file('image/bmp', 'a.bmp'))).toContain('対応していない');
    expect(validateIconFile(file('application/pdf', 'a.pdf'))).not.toBeNull();
  });

  it('50MB 超は断り、ちょうど 50MB は通す', () => {
    expect(validateIconFile(file('image/png', 'a.png', ICON_MAX_BYTES + 1))).toContain('大きすぎ');
    expect(validateIconFile(file('image/png', 'a.png', ICON_MAX_BYTES))).toBeNull();
  });

  it('accept 属性は 5 形式をカンマ区切りで出す', () => {
    expect(ICON_ACCEPT_TYPES).toHaveLength(5);
    expect(ICON_ACCEPT_ATTR).toBe(ICON_ACCEPT_TYPES.join(','));
    expect(ICON_ACCEPT_ATTR).toContain('image/svg+xml');
  });
});
