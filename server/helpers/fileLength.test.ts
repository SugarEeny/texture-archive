// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

// fluent-ffmpeg をモック
vi.mock('fluent-ffmpeg', () => {
  const ffprobeMock = vi.fn();
  const ffmpeg = Object.assign(
    vi.fn(() => ({ ffprobe: ffprobeMock })),
    { setFfprobePath: vi.fn(), ffprobe: ffprobeMock }
  );
  return { default: ffmpeg };
});

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    readdirSync: vi.fn()
  };
});

vi.mock('./cbzReader', () => ({
  countCbzImagePages: vi.fn()
}));

import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import { countCbzImagePages } from './cbzReader';
import {
  getVideoAudioLength,
  getVideoFrameRate,
  getContentFrameRate,
  getCbzPageCount,
  getFolderFileCount,
  getContentLength
} from './fileLength';

// ffprobe コールバック: (err, data) 形式。data はテストごとに形が異なるため unknown
type FfprobeCb = (err: Error | null, data?: unknown) => void;

const ffprobeMock = (ffmpeg as unknown as { ffprobe: ReturnType<typeof vi.fn> }).ffprobe;
const readdirSyncMock = fs.readdirSync as ReturnType<typeof vi.fn>;
const countCbzImagePagesMock = countCbzImagePages as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getVideoAudioLength', () => {
  it('mp4 ファイルを渡すとミリ秒を返す（秒数 × 1000 の整数）', async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: { duration: 90.5 } });
    });
    const result = await getVideoAudioLength('/path/to/video.mp4');
    expect(result).toBe(90500);
  });

  it('mp3 ファイルを渡すとミリ秒を返す', async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: { duration: 180.123 } });
    });
    const result = await getVideoAudioLength('/path/to/audio.mp3');
    expect(result).toBe(180123);
  });

  it('ffprobe がエラーを返した場合は null を返す（throw しない）', async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(new Error('file not found'), null);
    });
    const result = await getVideoAudioLength('/nonexistent.mp4');
    expect(result).toBeNull();
  });

  it('duration が undefined の場合は null を返す', async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: {} });
    });
    const result = await getVideoAudioLength('/path/to/video.mp4');
    expect(result).toBeNull();
  });
});

describe('getCbzPageCount', () => {
  it('CBZ（ZIP）ファイルの画像ファイルエントリ数を返す', async () => {
    countCbzImagePagesMock.mockResolvedValue(3);
    const result = await getCbzPageCount('/path/to/archive.cbz');
    expect(result).toBe(3);
    expect(countCbzImagePagesMock).toHaveBeenCalledWith('/path/to/archive.cbz');
  });

  it('countCbzImagePages が null を返した場合は null を返す', async () => {
    countCbzImagePagesMock.mockResolvedValue(null);
    const result = await getCbzPageCount('/nonexistent.cbz');
    expect(result).toBeNull();
  });
});

describe('getFolderFileCount', () => {
  it('フォルダ内の直下ファイル数を返す', () => {
    readdirSyncMock.mockReturnValue([
      { name: 'file1.mp4', isFile: () => true, isDirectory: () => false },
      { name: 'file2.mp4', isFile: () => true, isDirectory: () => false },
      { name: 'subdir', isFile: () => false, isDirectory: () => true }
    ]);
    const result = getFolderFileCount('/path/to/folder');
    expect(result).toBe(2);
  });

  it('readdirSync がエラーをスローした場合は null を返す', () => {
    readdirSyncMock.mockImplementation(() => {
      throw new Error('ENOENT');
    });
    const result = getFolderFileCount('/nonexistent/folder');
    expect(result).toBeNull();
  });
});

describe('getContentLength', () => {
  it("contentTypeId が 'manga' なら getCbzPageCount を呼ぶ", async () => {
    countCbzImagePagesMock.mockResolvedValue(1);
    const result = await getContentLength('/path/to/file.cbz', 'manga');
    expect(result).toBe(1);
  });

  it("contentTypeId が 'cg' なら getCbzPageCount を呼ぶ", async () => {
    countCbzImagePagesMock.mockResolvedValue(2);
    const result = await getContentLength('/path/to/file.cbz', 'cg');
    expect(result).toBe(2);
  });

  it("contentTypeId が 'video' なら getVideoAudioLength を呼ぶ（ミリ秒）", async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: { duration: 60.0 } });
    });
    const result = await getContentLength('/path/to/video.mp4', 'video');
    expect(result).toBe(60000);
  });

  it("contentTypeId が 'voice' なら getVideoAudioLength を呼ぶ（ミリ秒）", async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: { duration: 120.5 } });
    });
    const result = await getContentLength('/path/to/audio.mp3', 'voice');
    expect(result).toBe(120500);
  });

  it("contentTypeId が 'audio' なら getVideoAudioLength を呼ぶ（ミリ秒）", async () => {
    ffprobeMock.mockImplementation((_path: string, cb: FfprobeCb) => {
      cb(null, { format: { duration: 200.0 } });
    });
    const result = await getContentLength('/path/to/audio.flac', 'audio');
    expect(result).toBe(200000);
  });

  it('それ以外の contentTypeId は null を返す', async () => {
    const result = await getContentLength('/path/to/game.zip', 'game');
    expect(result).toBeNull();
  });
});

describe('getVideoFrameRate', () => {
  it('動画ストリームの r_frame_rate を fps に変換して返す', async () => {
    ffprobeMock.mockImplementation((_p: string, cb: FfprobeCb) => {
      cb(null, {
        streams: [{ codec_type: 'audio' }, { codec_type: 'video', r_frame_rate: '30000/1001' }]
      });
    });
    expect(await getVideoFrameRate('/path/to/video.mp4')).toBe(29.97);
  });

  it('動画ストリームが無ければ null', async () => {
    ffprobeMock.mockImplementation((_p: string, cb: FfprobeCb) => {
      cb(null, { streams: [{ codec_type: 'audio' }] });
    });
    expect(await getVideoFrameRate('/path/to/audio.mp3')).toBeNull();
  });

  it('ffprobe エラー時は null（throw しない）', async () => {
    ffprobeMock.mockImplementation((_p: string, cb: FfprobeCb) => {
      cb(new Error('boom'), null);
    });
    expect(await getVideoFrameRate('/nonexistent.mp4')).toBeNull();
  });
});

describe('getContentFrameRate', () => {
  it('video 以外は ffprobe を呼ばず null を返す', async () => {
    expect(await getContentFrameRate('/path/to/file.cbz', 'manga')).toBeNull();
    expect(await getContentFrameRate('/path/to/audio.mp3', 'audio')).toBeNull();
    expect(await getContentFrameRate('/path/to/file', null)).toBeNull();
    expect(await getContentFrameRate('/path/to/file', undefined)).toBeNull();
    expect(ffprobeMock).not.toHaveBeenCalled();
  });

  it('video なら fps を返す', async () => {
    ffprobeMock.mockImplementation((_p: string, cb: FfprobeCb) => {
      cb(null, { streams: [{ codec_type: 'video', r_frame_rate: '25/1' }] });
    });
    expect(await getContentFrameRate('/path/to/video.mp4', 'video')).toBe(25);
  });
});
