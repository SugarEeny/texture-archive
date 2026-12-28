import { describe, it, expect, vi } from 'vitest';
import { triggerUrlDownload } from './triggerUrlDownload';

describe('triggerUrlDownload', () => {
  it('download 属性付きのアンカーをクリックする', () => {
    const clicked: HTMLAnchorElement[] = [];
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicked.push(this);
    });

    triggerUrlDownload('/api/contents/1/download');

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(clicked[0].getAttribute('href')).toBe('/api/contents/1/download');
    // ファイル名はサーバーの Content-Disposition に任せるため空にする
    expect(clicked[0].download).toBe('');
    clickSpy.mockRestore();
  });

  it('アンカーを DOM に残さない', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    triggerUrlDownload('/api/contents/1/download');

    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    clickSpy.mockRestore();
  });

  it('click が throw してもアンカーを残さない', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('click failed');
    });

    expect(() => triggerUrlDownload('/api/contents/1/download')).toThrow('click failed');

    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    clickSpy.mockRestore();
  });
});
