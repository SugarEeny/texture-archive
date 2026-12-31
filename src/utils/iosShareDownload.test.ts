import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  copyTextFallback,
  toAbsoluteUrl,
  MAX_IOS_SHARE_BYTES,
  DOWNLOAD_TOO_LARGE_MESSAGE,
  SHARE_NOT_SUPPORTED_MESSAGE,
  isDownloadSizeExceeded,
  filenameFromUrl,
  resolveShareFilename,
  readResponseWithLimit,
  responseToShareFile,
  shareFile
} from './iosShareDownload';

/** ストリーミング応答の double。chunks を順に読み出し、最後は done: true を返す */
function makeStreamResponse(chunks: Uint8Array[], headers: Record<string, string> = {}): Response {
  let i = 0;
  const cancel = vi.fn(async () => {});
  const reader = {
    read: vi.fn(async () => {
      if (i < chunks.length) {
        const value = chunks[i];
        i += 1;
        return { done: false, value };
      }
      return { done: true, value: undefined };
    }),
    cancel
  };
  return {
    ok: true,
    status: 200,
    headers: new Headers(headers),
    body: { getReader: () => reader }
  } as unknown as Response;
}

describe('isDownloadSizeExceeded', () => {
  it('size が上限を超えていれば true', () => {
    expect(isDownloadSizeExceeded(MAX_IOS_SHARE_BYTES + 1)).toBe(true);
  });

  it('上限ちょうどは超えていない扱い', () => {
    expect(isDownloadSizeExceeded(MAX_IOS_SHARE_BYTES)).toBe(false);
  });

  it('不明（null）は false を返す（読みながら判定するため）', () => {
    expect(isDownloadSizeExceeded(null)).toBe(false);
  });
});

describe('filenameFromUrl', () => {
  it('URL の末尾セグメントをデコードして返す', () => {
    expect(filenameFromUrl('/api/contents/1/download/%E4%BD%9C%E5%93%81.cbz')).toBe('作品.cbz');
  });

  it('末尾セグメントが無ければ既定名を返す', () => {
    expect(filenameFromUrl('/')).toBe('download');
  });
});

describe('resolveShareFilename', () => {
  it('filename* (RFC 5987) を優先する', () => {
    expect(
      resolveShareFilename(
        'attachment; filename="fallback.txt"; filename*=UTF-8\'\'%E4%BD%9C%E5%93%81.cbz',
        '/api/contents/1/download'
      )
    ).toBe('作品.cbz');
  });

  it('filename しか無ければそれを使う', () => {
    expect(resolveShareFilename('attachment; filename="a.zip"', '/x')).toBe('a.zip');
  });

  it('ヘッダーが無ければ URL の末尾から取る', () => {
    expect(resolveShareFilename(null, '/api/contents/1/download/entry?name=page.jpg')).toBe(
      'entry'
    );
  });
});

describe('readResponseWithLimit', () => {
  it('上限以内なら受信した Blob を返す', async () => {
    const res = makeStreamResponse([new Uint8Array([1, 2, 3])], { 'Content-Type': 'text/plain' });
    const blob = await readResponseWithLimit(res, 10);
    expect(blob.size).toBe(3);
    expect(blob.type).toBe('text/plain');
  });

  it('size 不明のまま読みながら上限を超えたら reader を cancel して中断する', async () => {
    const res = makeStreamResponse([new Uint8Array(5), new Uint8Array(5), new Uint8Array(5)]);
    const reader = (res.body as unknown as { getReader: () => { cancel: () => void } }).getReader();

    await expect(readResponseWithLimit(res, 8)).rejects.toThrow(DOWNLOAD_TOO_LARGE_MESSAGE);
    expect(reader.cancel).toHaveBeenCalled();
  });
});

describe('responseToShareFile', () => {
  it('Content-Disposition のファイル名と Content-Type を使って File を作る', async () => {
    const res = makeStreamResponse([new Uint8Array([1, 2])], {
      'Content-Disposition': 'attachment; filename="a.cbz"',
      'Content-Type': 'application/vnd.comicbook+zip'
    });

    const file = await responseToShareFile(res, '/api/contents/1/download');

    expect(file.name).toBe('a.cbz');
    expect(file.type).toBe('application/vnd.comicbook+zip');
    expect(file.size).toBe(2);
  });

  it('Content-Disposition が無ければ URL の末尾をファイル名にする', async () => {
    const res = makeStreamResponse([new Uint8Array([1])]);

    const file = await responseToShareFile(res, '/api/contents/1/download/report.pdf');

    expect(file.name).toBe('report.pdf');
  });
});

describe('shareFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('成功したら shared を返し、navigator.share にファイルを渡す', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });
    const file = new File(['x'], 'a.txt');

    await expect(shareFile(file)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });

  it('NotAllowedError（transient activation 切れ）なら pending を返す', async () => {
    const err = Object.assign(new Error('not allowed'), { name: 'NotAllowedError' });
    const share = vi.fn().mockRejectedValue(err);
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });

    await expect(shareFile(new File(['x'], 'a.txt'))).resolves.toBe('pending');
  });

  it('AbortError（ユーザーがシートを閉じた）ならエラーにせず cancelled を返す', async () => {
    const err = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const share = vi.fn().mockRejectedValue(err);
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });

    await expect(shareFile(new File(['x'], 'a.txt'))).resolves.toBe('cancelled');
  });

  it('canShare が false なら共有できない旨で throw する', async () => {
    const share = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => false });

    await expect(shareFile(new File(['x'], 'a.txt'))).rejects.toThrow(SHARE_NOT_SUPPORTED_MESSAGE);
    expect(share).not.toHaveBeenCalled();
  });

  it('navigator.share 自体が無ければ throw する', async () => {
    const nav = { ...navigator } as { share?: unknown };
    delete nav.share;
    vi.stubGlobal('navigator', nav);

    await expect(shareFile(new File(['x'], 'a.txt'))).rejects.toThrow(SHARE_NOT_SUPPORTED_MESSAGE);
  });
});

describe('copyTextFallback', () => {
  // HTTP では navigator.clipboard も無いので、選択 + execCommand('copy') の古い方式で写す
  it('execCommand でコピーし、成否を返す', () => {
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;
    expect(copyTextFallback('https://example.test/a')).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });

  // iOS は readonly の textarea を select() しても選択が成立せずコピーされない（実機で確認）。
  // 編集可能にして Range で選択する
  it('コピーの時点で textarea は編集可能で、中身が選択されている', () => {
    let seen: { readOnly: boolean; editable: string; selected: string } | null = null;
    document.execCommand = vi.fn().mockImplementation(() => {
      const ta = document.querySelector('textarea')!;
      seen = {
        readOnly: ta.readOnly,
        editable: ta.contentEditable,
        selected: ta.value.slice(ta.selectionStart, ta.selectionEnd)
      };
      return true;
    });
    copyTextFallback('https://example.test/a');
    expect(seen).toEqual({ readOnly: false, editable: 'true', selected: 'https://example.test/a' });
  });

  // ダイアログの中ではフォーカスが閉じ込められて選択が成立せず、何も写らないまま true が返っていた。
  // 選択に頼らず、copy イベントで値を直接渡す
  it('copy イベントに値を直接渡し、終わったら聞くのをやめる', () => {
    const setData = vi.fn();
    const fireCopy = () => {
      const event = new Event('copy', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { setData } });
      document.body.dispatchEvent(event);
      return event;
    };
    let fired: Event | null = null;
    document.execCommand = vi.fn().mockImplementation(() => {
      fired = fireCopy();
      return true;
    });
    expect(copyTextFallback('abc')).toBe(true);
    expect(setData).toHaveBeenCalledExactlyOnceWith('text/plain', 'abc');
    expect(fired!.defaultPrevented).toBe(true);

    // ふつうのコピー（利用者の ⌘C）は横取りしない
    expect(fireCopy().defaultPrevented).toBe(false);
    expect(setData).toHaveBeenCalledTimes(1);
  });

  it('execCommand が失敗したら false（投げない）', () => {
    document.execCommand = vi.fn().mockImplementation(() => {
      throw new Error('x');
    });
    expect(copyTextFallback('a')).toBe(false);
  });
});

describe('toAbsoluteUrl', () => {
  it('相対 URL を今のオリジンの絶対 URL にする', () => {
    expect(toAbsoluteUrl('/api/contents/1/download')).toBe(
      `${window.location.origin}/api/contents/1/download`
    );
  });
});
