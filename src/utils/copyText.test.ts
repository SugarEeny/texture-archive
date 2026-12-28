import { describe, it, expect, vi, afterEach } from 'vitest';
import { copyText } from './copyText';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubClipboard(clipboard: unknown) {
  vi.stubGlobal('navigator', { ...navigator, clipboard });
}

describe('copyText', () => {
  it('navigator.clipboard があればそれで写す', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard({ writeText });
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    expect(await copyText('abc')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('abc');
    expect(execCommand).not.toHaveBeenCalled();
  });

  // LAN の HTTP は安全なオリジンでないため navigator.clipboard が無い。そのまま呼ぶと TypeError で
  // 何も起きなかった（ComicInfo の XML のコピー）
  it('navigator.clipboard が無ければ古い方式（execCommand）で写す', async () => {
    stubClipboard(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    expect(await copyText('abc')).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });

  it('navigator.clipboard が拒んだら古い方式を試す', async () => {
    stubClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    document.execCommand = vi.fn().mockReturnValue(true);

    expect(await copyText('abc')).toBe(true);
  });

  it('どちらも失敗したら false（投げない）', async () => {
    stubClipboard(undefined);
    document.execCommand = vi.fn().mockReturnValue(false);

    expect(await copyText('abc')).toBe(false);
  });
});
