import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { captureFrameFromFile } from './captureFrameFromFile';

const mockCaptureFrame = vi.fn();
vi.mock('./captureVideoFrame', () => ({
  captureVideoFrame: (...args: unknown[]) => mockCaptureFrame(...args)
}));

describe('captureFrameFromFile', () => {
  type Handler = (...args: unknown[]) => unknown;
  let handlers: Record<string, Handler[]>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let fakeVideoEl: any;

  const originalCreateElement = document.createElement.bind(document);

  beforeEach(() => {
    handlers = {};

    mockCaptureFrame.mockClear();
    mockCaptureFrame.mockResolvedValue({
      file: new File([''], 'thumbnail.jpg', { type: 'image/jpeg' }),
      url: 'blob:captured'
    });

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:source');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    fakeVideoEl = {
      src: '',
      muted: false,
      preload: '',
      duration: 60,
      currentTime: 0,
      addEventListener: vi.fn((event: string, handler: Handler) => {
        handlers[event] = handlers[event] ?? [];
        handlers[event].push(handler);
      }),
      removeEventListener: vi.fn()
    };

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'video') return fakeVideoEl as HTMLVideoElement;
      return originalCreateElement(tagName);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** loadedmetadata ハンドラを発火して seeked ハンドラも発火する */
  async function fireFullCapture() {
    // loadedmetadata 発火 → seeked 登録
    const lmHandlers = handlers['loadedmetadata'] ?? [];
    lmHandlers[lmHandlers.length - 1]?.();

    // seeked 発火（async）→ captureVideoFrame 呼び出し
    const seekedHandlers = handlers['seeked'] ?? [];
    const seekedHandler = seekedHandlers[seekedHandlers.length - 1];
    if (seekedHandler) await (seekedHandler() as Promise<unknown>);
  }

  it('loadedmetadata → seeked 後に {file, url} を返す', async () => {
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const promise = captureFrameFromFile(file, 3000);

    await fireFullCapture();

    const result = await promise;
    expect(result).not.toBeNull();
    expect(result?.file).toBeInstanceOf(File);
    expect(result?.url).toBe('blob:captured');
  });

  it('source URL はキャプチャ完了後に revoke される', async () => {
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const promise = captureFrameFromFile(file, 3000);

    await fireFullCapture();
    await promise;

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
  });

  it('短尺クリップ（duration < offsetMs * 2）では duration/2 にクランプしてシーク', async () => {
    fakeVideoEl.duration = 4; // 4秒 → durationMs=4000。offsetMs=3000 → clamp 2000ms → currentTime=2
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const promise = captureFrameFromFile(file, 3000);

    // loadedmetadata だけ発火してシークの確認（seeked は発火しない）
    const lmHandlers = handlers['loadedmetadata'] ?? [];
    lmHandlers[lmHandlers.length - 1]?.();

    expect(fakeVideoEl.currentTime).toBe(2);
    // promise は pending のままなので cleanup のため seeked を発火して完了させる
    await fireFullCapture();
    await promise;
  });

  it('captureVideoFrame が null を返す場合は null を返す', async () => {
    mockCaptureFrame.mockResolvedValue(null);
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const promise = captureFrameFromFile(file, 3000);

    await fireFullCapture();

    const result = await promise;
    expect(result).toBeNull();
  });

  it('captureVideoFrame が null のときも source URL は revoke される', async () => {
    mockCaptureFrame.mockResolvedValue(null);
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const promise = captureFrameFromFile(file, 3000);

    await fireFullCapture();
    await promise;

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
  });

  it('デコードできない動画（error 発火）では null を返し source URL を revoke する', async () => {
    // ブラウザが読めない形式（HEVC の mkv 等）は loadedmetadata が来ず error だけが来る。
    // これを待たないと Promise が永久に解決しない
    const file = new File(['data'], 'clip.mkv', { type: '' });
    const promise = captureFrameFromFile(file, 3000);

    handlers['error']?.forEach((h) => h());

    await expect(promise).resolves.toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
    expect(mockCaptureFrame).not.toHaveBeenCalled();
  });

  describe('タイムアウト', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('error も loadedmetadata も来ないまま 15 秒経つと null を返す', async () => {
      // error が発火しない環境（背面タブでの読み込み保留等）でも自動サムネの処理を終わらせる
      const file = new File(['data'], 'clip.mkv', { type: '' });
      const promise = captureFrameFromFile(file, 3000);

      await vi.advanceTimersByTimeAsync(15000);

      await expect(promise).resolves.toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
    });

    it('キャプチャに成功したらタイマーを残さない', async () => {
      const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
      const promise = captureFrameFromFile(file, 3000);

      await fireFullCapture();
      await promise;

      expect(vi.getTimerCount()).toBe(0);
    });

    it('タイムアウト後に遅れて撮れたフレームは捨てて URL を revoke する', async () => {
      // 呼び出し側は null を受け取った後なので、遅れて届いた結果の URL は誰も解放しない
      const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
      const promise = captureFrameFromFile(file, 3000);

      await vi.advanceTimersByTimeAsync(15000);
      await expect(promise).resolves.toBeNull();

      await fireFullCapture();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captured');
    });
  });
});
