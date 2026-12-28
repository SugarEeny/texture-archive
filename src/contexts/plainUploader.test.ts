// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { computeAggregateProgress, createPlainUploader } from './plainUploader';
import type { PlainUploadTarget } from './plainUploader';

describe('computeAggregateProgress', () => {
  it('ファイルが無ければ 100', () => {
    expect(computeAggregateProgress([], [])).toBe(100);
  });

  it('単一ファイルの割合を返す', () => {
    expect(computeAggregateProgress([100], [50])).toBe(50);
  });

  it('複数ファイルはサイズ加重で合算する', () => {
    // 100バイト中20 + 300バイト中150 = 400バイト中170 = 42.5% -> round 43
    expect(computeAggregateProgress([100, 300], [20, 150])).toBe(43);
  });

  it('100 を超えない', () => {
    expect(computeAggregateProgress([100], [999])).toBe(100);
  });
});

class FakeXhr {
  static instances: FakeXhr[] = [];
  method = '';
  url = '';
  status = 200;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number }) => void) | null } = {
    onprogress: null
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  body: unknown = null;
  aborted = false;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: unknown) {
    this.body = body;
    FakeXhr.instances.push(this);
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }

  emitProgress(loaded: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded });
  }
  emitLoad(status: number) {
    this.status = status;
    this.onload?.();
  }
}

function makeFile(name: string, size: number): File {
  return new File([new Uint8Array(size)], name);
}

beforeEach(() => {
  FakeXhr.instances = [];
  vi.stubGlobal('XMLHttpRequest', FakeXhr as unknown as typeof XMLHttpRequest);
});

describe('createPlainUploader', () => {
  it('各ファイルを /api/upload-plain へ順番に POST する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 10), contentId: 1, slotIndex: 0 },
      { file: makeFile('b.txt', 20), contentId: 1, slotIndex: 1 }
    ];
    const onProgress = vi.fn();
    const uploader = createPlainUploader(targets, onProgress);

    const startPromise = uploader.start();
    await Promise.resolve();
    expect(FakeXhr.instances).toHaveLength(1);
    expect(FakeXhr.instances[0].url).toContain('/api/upload-plain');
    expect(FakeXhr.instances[0].url).toContain('contentId=1');
    expect(FakeXhr.instances[0].url).toContain('slotIndex=0');
    expect(FakeXhr.instances[0].url).toContain('filename=a.txt');

    FakeXhr.instances[0].emitLoad(200);
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeXhr.instances).toHaveLength(2);
    expect(FakeXhr.instances[1].url).toContain('slotIndex=1');
    expect(FakeXhr.instances[1].url).toContain('filename=b.txt');

    FakeXhr.instances[1].emitLoad(200);
    await startPromise;
  });

  it('進捗をバイト加重の合算パーセントで報告する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 100), contentId: 1, slotIndex: 0 }
    ];
    const onProgress = vi.fn();
    const uploader = createPlainUploader(targets, onProgress);
    const startPromise = uploader.start();
    await Promise.resolve();

    FakeXhr.instances[0].emitProgress(50);
    expect(onProgress).toHaveBeenCalledWith(50);

    FakeXhr.instances[0].emitLoad(200);
    await startPromise;
    expect(onProgress).toHaveBeenLastCalledWith(100);
  });

  it('ステータスが失敗系なら start() が reject する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 10), contentId: 1, slotIndex: 0 }
    ];
    const uploader = createPlainUploader(targets, () => {});
    const startPromise = uploader.start();
    await Promise.resolve();
    FakeXhr.instances[0].emitLoad(500);
    await expect(startPromise).rejects.toThrow();
  });

  it('pause 後 resume すると同じファイルを先頭から再送する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 100), contentId: 1, slotIndex: 0 }
    ];
    const onProgress = vi.fn();
    const uploader = createPlainUploader(targets, onProgress);
    const startPromise = uploader.start();
    await Promise.resolve();

    FakeXhr.instances[0].emitProgress(40);
    uploader.pause();
    expect(FakeXhr.instances[0].aborted).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(onProgress).toHaveBeenLastCalledWith(0);

    uploader.resume();
    await Promise.resolve();
    expect(FakeXhr.instances).toHaveLength(2);
    expect(FakeXhr.instances[1].url).toContain('filename=a.txt');

    FakeXhr.instances[1].emitLoad(200);
    await startPromise;
    expect(onProgress).toHaveBeenLastCalledWith(100);
  });

  it('cancel すると abort して start() が reject する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 10), contentId: 1, slotIndex: 0 }
    ];
    const uploader = createPlainUploader(targets, () => {});
    const startPromise = uploader.start();
    await Promise.resolve();

    uploader.cancel();
    expect(FakeXhr.instances[0].aborted).toBe(true);
    await expect(startPromise).rejects.toThrow();
  });

  it('常に expectedSize をファイルサイズで付与する', async () => {
    const targets: PlainUploadTarget[] = [
      { file: makeFile('a.txt', 123), contentId: 1, slotIndex: 0 }
    ];
    const uploader = createPlainUploader(targets, () => {});
    const startPromise = uploader.start();
    await Promise.resolve();

    expect(FakeXhr.instances[0].url).toContain('expectedSize=123');

    FakeXhr.instances[0].emitLoad(200);
    await startPromise;
  });
});
