// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { buildClipArgs, buildClipVideoEncodeArgs } from './clipArgs';
import { resolveClipWindow } from './clipWindow';
import { readFmp4Index } from './fmp4Index';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH ?? ffprobeInstaller.path;
const FPS = 30;
/** AAC 1 フレーム（1024 サンプル / 48kHz）。音声の長さはこの刻みでしか切れない */
const AAC_FRAME_SEC = 1024 / 48000;

let dir: string;
let src: string;

function streamDuration(file: string, kind: 'v' | 'a'): number {
  const out = execFileSync(
    FFPROBE,
    [
      '-v',
      'error',
      '-select_streams',
      kind,
      '-show_entries',
      'stream=duration',
      '-of',
      'csv=p=0',
      file
    ],
    { encoding: 'utf8' }
  );
  return parseFloat(out.trim());
}

/** 実際の経路（resolveClipWindow → buildClipArgs）でクリップを作り、映像・音声の長さと periodSec を返す */
async function makeClip(startMs: number, endMs: number, name: string) {
  const window = resolveClipWindow(startMs, endMs, 75_000, FPS)!;
  const out = path.join(dir, name);
  execFileSync(
    FFMPEG,
    buildClipArgs({
      inputPath: src,
      window,
      audioTrackIndex: 0,
      videoEncodeArgs: buildClipVideoEncodeArgs('libx264', FPS, 8000),
      outPath: out
    }),
    { stdio: 'ignore' }
  );
  const index = await readFmp4Index(out);
  const frames = Math.round((window.endSec - window.startSec) * FPS);
  return {
    frames,
    expectedSec: frames / FPS,
    video: streamDuration(out, 'v'),
    audio: streamDuration(out, 'a'),
    periodSec: index.periodSec
  };
}

describe('クリップの映像と音声の長さ（継ぎ目なしループの前提）', () => {
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-align-'));
    src = path.join(dir, 'src.mp4');
    execFileSync(
      FFMPEG,
      [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `testsrc2=s=320x180:r=${FPS}:d=75`,
        '-f',
        'lavfi',
        '-i',
        'sine=f=440:sample_rate=48000:d=75',
        '-c:v',
        'libx264',
        '-g',
        '240',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        src
      ],
      { stdio: 'ignore' }
    );
  }, 60_000);

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // 1 コマ違いの窓。ms 丸め（67.333 < 67.3333…）や -t の境界でコマが 1 つ余計に入ると映像だけ伸びる
  const cases: [number, number][] = [
    [67_334, 70_600],
    [67_334, 70_633],
    [10_000, 12_700],
    [20_100, 23_400],
    [66_667, 70_000]
  ];

  it.each(cases)(
    '%i→%i: 映像はコマ数ちょうど・音声と AAC 1 フレーム以内・periodSec は窓の長さ',
    async (a, b) => {
      const r = await makeClip(a, b, `c_${a}_${b}.mp4`);
      // 映像の長さは窓のコマ数 / fps（先頭を音声の遅延ぶん伸ばす最大 1 AAC フレーム + 少々を許す）
      expect(r.periodSec).toBeGreaterThanOrEqual(r.expectedSec - 1e-3);
      expect(r.periodSec - r.expectedSec).toBeLessThan(AAC_FRAME_SEC * 1.5);
      expect(Math.abs(r.video - r.periodSec)).toBeLessThan(1e-3);
      expect(Math.abs(r.video - r.audio)).toBeLessThanOrEqual(AAC_FRAME_SEC * 1.2);
    },
    60_000
  );

  it('B を 1 コマ戻すと periodSec がちょうど 1 コマぶん短くなる', async () => {
    const long = await makeClip(67_334, 70_633, 'long.mp4');
    const short = await makeClip(67_334, 70_600, 'short.mp4');
    expect(long.periodSec - short.periodSec).toBeCloseTo(1 / FPS, 3);
  }, 60_000);
});
