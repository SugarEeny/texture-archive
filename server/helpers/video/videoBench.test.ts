import { describe, expect, it } from 'vitest';
import {
  BENCH_SOURCES,
  benchEncoders,
  buildBenchArgs,
  formatBenchTable,
  parseBenchmark,
  usedSoftwareDecode
} from './videoBench';

describe('benchEncoders', () => {
  it('h264 / hevc それぞれで GPU と CPU のエンコーダを並べる', () => {
    expect(benchEncoders(['libx264', 'libx265', 'h264_vaapi', 'hevc_vaapi'])).toEqual([
      'h264_vaapi',
      'libx264',
      'hevc_vaapi',
      'libx265'
    ]);
  });

  it('GPU が無ければ CPU だけ（同じ名前を二度測らない）', () => {
    expect(benchEncoders(['libx264'])).toEqual(['libx264']);
  });
});

describe('buildBenchArgs', () => {
  it('本番の HLS と同じ引数の先頭に -benchmark を足す（VAAPI は -i の前で GPU の読み解き）', () => {
    const args = buildBenchArgs({
      inputPath: '/t/in.mp4',
      encoder: 'h264_vaapi',
      height: 720,
      outDir: '/t/out'
    });
    expect(args[0]).toBe('-benchmark');
    const i = args.indexOf('-i');
    expect(args.slice(0, i)).toContain('-hwaccel');
    expect(args.join(' ')).toContain('scale_vaapi=w=-2:h=720:format=nv12');
    expect(args).toContain('-hls_segment_filename');
  });

  it('CPU のエンコーダには GPU の指定を付けない', () => {
    const args = buildBenchArgs({
      inputPath: '/t/in.mp4',
      encoder: 'libx264',
      height: 720,
      outDir: '/t/out'
    });
    expect(args).not.toContain('-hwaccel');
    expect(args).toContain('scale=-2:720');
  });
});

describe('parseBenchmark', () => {
  it('ffmpeg の bench 行から CPU 時間と実時間を読む', () => {
    const stderr =
      'frame=300\nbench: utime=1.980s stime=0.120s rtime=1.105s\nbench: maxrss=1234KiB\n';
    expect(parseBenchmark(stderr)).toEqual({ cpuSec: 2.1, realSec: 1.105 });
  });

  it('bench 行が無ければ null（ffmpeg が途中で落ちた）', () => {
    expect(parseBenchmark('Error opening output\n')).toBeNull();
  });
});

describe('usedSoftwareDecode', () => {
  it('VAAPI の読み解きを用意できなかった印があれば CPU で読み解いた', () => {
    expect(
      usedSoftwareDecode(
        'h264_vaapi',
        '[mpeg4 @ 0x1] Failed setup for format vaapi: hwaccel initialisation returned error.\n'
      )
    ).toBe(true);
  });

  it('印が無ければ GPU で読み解いた', () => {
    expect(usedSoftwareDecode('h264_vaapi', 'frame=300\n')).toBe(false);
  });

  it('CPU のエンコーダは読み解きも CPU', () => {
    expect(usedSoftwareDecode('libx264', '')).toBe(true);
  });
});

describe('formatBenchTable', () => {
  it('形式・エンコーダ・CPU 時間・実時間・倍速・読み解きを 1 行ずつ出す', () => {
    const text = formatBenchTable([
      {
        source: 'h264 1080p',
        encoder: 'h264_vaapi',
        result: { cpuSec: 0.07, realSec: 1.1 },
        softwareDecode: false
      },
      { source: 'h264 1080p', encoder: 'libx264', result: null, softwareDecode: true }
    ]);
    const lines = text.split('\n');
    expect(lines[0]).toContain('読み解き');
    expect(lines[1]).toMatch(/h264 1080p.*h264_vaapi.*0\.07.*1\.10.*9\.1x.*GPU/);
    expect(lines[2]).toMatch(/libx264.*失敗/);
  });
});

describe('BENCH_SOURCES', () => {
  it('1080p の h264・hevc 10bit と、GPU が読めない形式の代表 mpeg4 を作る', () => {
    expect(BENCH_SOURCES.map((s) => s.name)).toEqual([
      'h264 1080p',
      'hevc 10bit 1080p',
      'mpeg4 1080p'
    ]);
    for (const s of BENCH_SOURCES) {
      expect(s.args.join(' ')).toContain('testsrc2=size=1920x1080');
    }
  });
});
