import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ffmpeg from 'fluent-ffmpeg';
import { mkdtemp, readdir, rm, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { getVideoAudioLength } from '../../server/helpers/fileLength';
import { collectAudioTracks } from '../../server/helpers/video/audioTracks';
import { findFfmpeg, generateAudio, generateVideo } from './avGenerate';

let dir: string;
let bin: string;
let bg: string;

function probe(file: string): Promise<ffmpeg.FfprobeData> {
  return new Promise((resolve, reject) =>
    ffmpeg.ffprobe(file, (err, data) => (err ? reject(err) : resolve(data)))
  );
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'seed-av-'));
  const found = await findFfmpeg();
  if (!found) throw new Error('ffmpeg-static が使えない');
  bin = found;
  bg = path.join(dir, 'bg.png');
  await sharp({ create: { width: 640, height: 360, channels: 3, background: '#3a5a8a' } })
    .png()
    .toFile(bg);
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('findFfmpeg', () => {
  it('存在しないパスは null', async () => {
    expect(await findFfmpeg('/no/such/ffmpeg')).toBeNull();
    expect(await findFfmpeg(null)).toBeNull();
  });
});

describe('実生成', () => {
  it('音声: 長さが ±100ms で ID3 が入り、一時ファイルが残らない', async () => {
    const out = path.join(dir, 'sub', 't1.mp3');
    await generateAudio(bin, {
      outPath: out,
      durationMs: 1000,
      seed: 'x',
      channels: 1,
      bitrateKbps: 64,
      tags: { title: 'タイトル', album: 'アルバム', track: 2 }
    });
    const length = await getVideoAudioLength(out);
    expect(Math.abs((length ?? 0) - 1000)).toBeLessThanOrEqual(100);
    const tags = (await probe(out)).format.tags as Record<string, string>;
    expect(tags.title).toBe('タイトル');
    expect(tags.album).toBe('アルバム');
    expect(tags.track).toBe('2');
    expect(await readdir(path.dirname(out))).toEqual(['t1.mp3']);
  });

  it('動画: dualAudio は 2 本で名前が「声あり」「声なし」、長さ ±100ms', async () => {
    const out = path.join(dir, 'v.mp4');
    await generateVideo(bin, {
      outPath: out,
      durationMs: 1000,
      backgroundPng: bg,
      seed: 'v',
      dualAudio: true
    });
    const length = await getVideoAudioLength(out);
    expect(Math.abs((length ?? 0) - 1000)).toBeLessThanOrEqual(100);
    const data = await probe(out);
    const video = data.streams.find((s) => s.codec_type === 'video');
    expect(video?.codec_name).toBe('h264');
    expect(video?.width).toBe(1280);
    expect(collectAudioTracks(data.streams).map((t) => t.title)).toEqual(['声あり', '声なし']);
    expect((await stat(out)).size).toBeGreaterThan(0);
  });

  it('失敗時は一時ファイルを残さず reject', async () => {
    const out = path.join(dir, 'bad', 'v.mp4');
    await expect(
      generateVideo(bin, {
        outPath: out,
        durationMs: 1000,
        backgroundPng: path.join(dir, 'missing.png'),
        seed: 'v',
        dualAudio: false
      })
    ).rejects.toThrow(/ffmpeg/);
    expect(await readdir(path.dirname(out))).toEqual([]);
  });
});
