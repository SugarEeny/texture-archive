// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { resolvedFfmpegPath } from './ffmpegConfig';
import { buildExactFrameArgs, extractExactFrame, planExactFrameWindow } from './exactFrame';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

describe('planExactFrameWindow', () => {
  it('at: 窓の終わりは t+0.5ms、幅は 2/fps + 0.5ms', () => {
    const p = planExactFrameWindow(1000, 'at', 10)!;
    expect(p.startSec).toBeCloseTo(0.8, 6);
    expect(p.durationSec).toBeCloseTo(0.2005, 6);
  });

  it('before: 窓の終わりは t-0.5ms', () => {
    const p = planExactFrameWindow(1000, 'before', 10)!;
    expect(p.startSec).toBeCloseTo(0.8, 6);
    expect(p.startSec + p.durationSec).toBeCloseTo(0.9995, 6);
  });

  it('fps 不明は 0.25 秒の窓', () => {
    const p = planExactFrameWindow(1000, 'at', null)!;
    expect(p.startSec).toBeCloseTo(0.75, 6);
  });

  it('t が窓幅より小さい時は 0 から始める', () => {
    const p = planExactFrameWindow(50, 'at', 10)!;
    expect(p.startSec).toBe(0);
    expect(p.durationSec).toBeCloseTo(0.0505, 6);
  });

  it('t=0 の before は窓が空（null）', () => {
    expect(planExactFrameWindow(0, 'before', 10)).toBeNull();
  });
});

describe('buildExactFrameArgs', () => {
  it('-ss は -i の前・窓の終わりは trim・passthrough・長辺 480 への縮小・HW デコード無し', () => {
    const args = buildExactFrameArgs('/in.mp4', { startSec: 0.8, durationSec: 0.2005 }, '/out.jpg');
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'));
    expect(args.join(' ')).toContain('trim=end=0.200500');
    expect(args).not.toContain('-t');
    expect(args).toContain('passthrough');
    expect(args).toContain('-update');
    expect(args).not.toContain('-hwaccel');
    expect(args.join(' ')).toContain('min(480,iw)');
    expect(args[args.length - 1]).toBe('/out.jpg');
  });
});

// コマ N の輝度を 30 + 12N にした動画。JPEG（フルレンジ化）後の灰色の平均から N を逆算する
function gen(out: string, size: string, vf: string): void {
  execFileSync(
    FFMPEG,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `nullsrc=s=${size}:r=10,geq=lum='30+12*N':cb=128:cr=128`,
      '-frames:v',
      '15',
      '-vf',
      vf,
      '-fps_mode',
      'passthrough',
      '-enc_time_base',
      '1/1000',
      '-video_track_timescale',
      '1000',
      '-c:v',
      'libx264',
      '-bf',
      '0',
      '-pix_fmt',
      'yuv420p',
      out
    ],
    { stdio: 'ignore' }
  );
}

async function frameNo(jpeg: Buffer | null): Promise<number | null> {
  if (!jpeg) return null;
  const { channels } = await sharp(jpeg).stats();
  const gray = channels[0].mean;
  return Math.round(((gray * 219) / 255 + 16 - 30) / 12) + 0;
}

describe('extractExactFrame（実 ffmpeg）', () => {
  let dir: string;
  let cfr: string;
  let vfr: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exact_frame_test_'));
    cfr = path.join(dir, 'cfr.mp4');
    vfr = path.join(dir, 'vfr.mp4');
    gen(cfr, '640x360', 'null');
    // コマ N の時刻 = 100N + 40(N が奇数) ms → 0,140,200,340,400,540,...
    gen(vfr, '64x64', 'settb=1/1000,setpts=(N*0.1+0.04*mod(N\\,2))/TB');
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('CFR: at は t に表示中のコマ', async () => {
    expect(await frameNo(await extractExactFrame(cfr, 250, 'at', 10))).toBe(2);
    expect(await frameNo(await extractExactFrame(cfr, 200, 'at', 10))).toBe(2);
    expect(await frameNo(await extractExactFrame(cfr, 199, 'at', 10))).toBe(1);
    expect(await frameNo(await extractExactFrame(cfr, 0, 'at', 10))).toBe(0);
  });

  it('CFR: before は B の直前のコマ', async () => {
    expect(await frameNo(await extractExactFrame(cfr, 200, 'before', 10))).toBe(1);
    expect(await frameNo(await extractExactFrame(cfr, 250, 'before', 10))).toBe(2);
    expect(await frameNo(await extractExactFrame(cfr, 0, 'before', 10))).toBeNull();
  });

  it('長辺 480px に縮小する', async () => {
    const jpeg = (await extractExactFrame(cfr, 250, 'at', 10))!;
    const meta = await sharp(jpeg).metadata();
    expect([meta.width, meta.height]).toEqual([480, 270]);
  });

  it('VFR（fps 不明）: at / before が不均一な間隔でも合う', async () => {
    expect(await frameNo(await extractExactFrame(vfr, 150, 'at', null))).toBe(1);
    expect(await frameNo(await extractExactFrame(vfr, 339, 'at', null))).toBe(2);
    expect(await frameNo(await extractExactFrame(vfr, 340, 'at', null))).toBe(3);
    expect(await frameNo(await extractExactFrame(vfr, 340, 'before', null))).toBe(2);
    expect(await frameNo(await extractExactFrame(vfr, 341, 'before', null))).toBe(3);
  });

  it('abort 済みなら ffmpeg を走らせず reject し、一時ファイルを残さない', async () => {
    const before = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('ta-exact-frame-'));
    const ac = new AbortController();
    ac.abort();
    await expect(extractExactFrame(cfr, 250, 'at', 10, ac.signal)).rejects.toThrow();
    const after = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('ta-exact-frame-'));
    expect(after.length).toBe(before.length);
  });
});
