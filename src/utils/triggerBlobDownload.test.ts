import { describe, it, expect, beforeEach, vi } from 'vitest';
import { triggerBlobDownload } from './triggerBlobDownload';

describe('triggerBlobDownload', () => {
  beforeEach(() => {
    vi.mocked(URL.createObjectURL).mockClear();
    vi.mocked(URL.revokeObjectURL).mockClear();
  });

  it('download 属性付きのアンカーをクリックする', () => {
    const clicked: HTMLAnchorElement[] = [];
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicked.push(this);
    });

    triggerBlobDownload(new Blob(['x']), 'ta-backup-20260812-090503.db');

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(clicked[0].download).toBe('ta-backup-20260812-090503.db');
    expect(clicked[0].href).toContain('blob:mock-url');
    clickSpy.mockRestore();
  });

  it('生成した object URL を必ず解放し、アンカーを DOM に残さない', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    triggerBlobDownload(new Blob(['x']), 'a.json');

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    clickSpy.mockRestore();
  });

  it('click が throw しても object URL を解放する', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('click failed');
    });

    expect(() => triggerBlobDownload(new Blob(['x']), 'a.json')).toThrow('click failed');

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    clickSpy.mockRestore();
  });
});
