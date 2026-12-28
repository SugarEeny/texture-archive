// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./ffmpegConfig', () => ({
  ffmpeg: { getAvailableEncoders: vi.fn() }
}));

import { ffmpeg } from './ffmpegConfig';
import {
  probeVideoCapabilities,
  getCachedVideoCapabilities,
  getCachedEncoderNames,
  __resetVideoCapabilitiesCacheForTest
} from './videoCapabilities';

const getEncodersMock = (ffmpeg as unknown as { getAvailableEncoders: ReturnType<typeof vi.fn> })
  .getAvailableEncoders;

// getAvailableEncoders コールバック: (err, encoders) 形式
type EncodersCb = (err: Error | null, encoders?: Record<string, unknown> | null) => void;

/** 試し変換の差し替え。既定は全部通す */
const allUsable = vi.fn(async () => true);

beforeEach(() => {
  __resetVideoCapabilitiesCacheForTest();
  vi.clearAllMocks();
});

describe('probeVideoCapabilities', () => {
  it('成功時はエンコーダ一覧を分類して返す', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, h264_videotoolbox: {}, hevc_videotoolbox: {} })
    );
    const caps = await probeVideoCapabilities(allUsable);
    expect(caps.codecs).toEqual({ h264: true, hevc: true, av1: false });
    expect(caps.hwAccel).toContain('videotoolbox');
  });

  it('エラー時は h264(SW) のみにフォールバック', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) => cb(new Error('boom'), null));
    const caps = await probeVideoCapabilities(allUsable);
    expect(caps).toEqual({ codecs: { h264: true, hevc: false, av1: false }, hwAccel: [] });
  });

  it('プローブ結果をキャッシュし、2回目は ffmpeg を呼ばない', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) => cb(null, { libx264: {} }));
    await probeVideoCapabilities(allUsable);
    await probeVideoCapabilities(allUsable);
    expect(getEncodersMock).toHaveBeenCalledTimes(1);
  });

  it('試し変換は HW エンコーダだけに行う（SW は試さない）', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, libx265: {}, h264_videotoolbox: {}, aac: {} })
    );
    await probeVideoCapabilities(allUsable);
    expect(allUsable.mock.calls).toEqual([['h264_videotoolbox']]);
  });

  // ffmpeg が一覧に出しても、装置の無いコンテナでは VAAPI は開けない（Docker で実際に起きた）
  it('試し変換に失敗した HW エンコーダは候補から外し、SW に落ちる', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, h264_vaapi: {}, hevc_vaapi: {}, libx265: {} })
    );
    const caps = await probeVideoCapabilities(async () => false);
    expect(getCachedEncoderNames()).toEqual(['libx264', 'libx265']);
    expect(caps).toEqual({ codecs: { h264: true, hevc: true, av1: false }, hwAccel: [] });
  });

  it('通った HW エンコーダだけ残す', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, h264_nvenc: {}, h264_qsv: {} })
    );
    await probeVideoCapabilities(async (name) => name === 'h264_qsv');
    expect(getCachedEncoderNames()).toEqual(['libx264', 'h264_qsv']);
    expect(getCachedVideoCapabilities().hwAccel).toEqual(['qsv']);
  });

  it('試し変換が例外を投げても使えないものとして扱う', async () => {
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, h264_nvenc: {} })
    );
    await probeVideoCapabilities(async () => {
      throw new Error('spawn failed');
    });
    expect(getCachedEncoderNames()).toEqual(['libx264']);
  });
});

describe('起動時のログ', () => {
  const infoSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const lines = (spy: typeof infoSpy | typeof warnSpy) =>
    spy.mock.calls.map((args) => args.slice(1).join(' '));

  beforeEach(() => {
    // ロガーは NODE_ENV=test の間は info / warn を出さない
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TA_VAAPI_DEVICE', '');
    getEncodersMock.mockImplementation((cb: EncodersCb) =>
      cb(null, { libx264: {}, h264_vaapi: {}, hevc_vaapi: {}, av1_vaapi: {}, h264_qsv: {} })
    );
  });

  afterEach(() => vi.unstubAllEnvs());

  // GPU が対応していない形式は異常ではないので、使えないものの一覧は出さない
  it('GPU で変換できるときは、使うエンコーダだけを出す', async () => {
    vi.stubEnv('TA_VAAPI_DEVICE', '/dev/dri/renderD128');
    await probeVideoCapabilities(async (name) => ['h264_vaapi', 'hevc_vaapi'].includes(name));
    expect(lines(infoSpy)).toEqual([
      "Video transcoding uses the GPU { encoders: [ 'h264_vaapi', 'hevc_vaapi' ] }"
    ]);
    expect(lines(warnSpy)).toEqual([]);
  });

  it('GPU が無ければ CPU で変換すると出す（警告にはしない）', async () => {
    await probeVideoCapabilities(async () => false);
    expect(lines(infoSpy)).toEqual(['Video transcoding uses the CPU (no usable GPU encoder)']);
    expect(lines(warnSpy)).toEqual([]);
  });

  // render グループの番号違いなど、GPU を渡したつもりで CPU に落ちているのに気付けるようにする
  it('VAAPI の装置を指定したのに開けなければ警告し、確かめる所を示す', async () => {
    vi.stubEnv('TA_VAAPI_DEVICE', '/dev/dri/renderD128');
    await probeVideoCapabilities(async () => false);
    expect(lines(warnSpy)).toEqual([
      "VAAPI device is set but not usable. Check the device path and the render group ID { device: '/dev/dri/renderD128' }"
    ]);
    expect(lines(infoSpy)).toEqual(['Video transcoding uses the CPU (no usable GPU encoder)']);
  });
});

describe('getCachedVideoCapabilities', () => {
  it('未プローブ時はフォールバックを返す', () => {
    expect(getCachedVideoCapabilities()).toEqual({
      codecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
  });
});
