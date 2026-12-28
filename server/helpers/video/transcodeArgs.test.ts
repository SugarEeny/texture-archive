// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildHlsArgs, SEGMENT_SECONDS } from './transcodeArgs';

function pairIndex(args: string[], flag: string): number {
  return args.indexOf(flag);
}

describe('buildHlsArgs', () => {
  const common = {
    inputPath: '/in/v.mp4',
    segmentSeconds: SEGMENT_SECONDS,
    videoEncodeArgs: ['-c:v', 'libx264', '-preset', 'veryfast'],
    outDir: '/out'
  };

  it('videoInputArgs は -i の直前に置く（シークの -ss より後でもよい入力の指定）', () => {
    const inputArgs = ['-hwaccel', 'vaapi'];
    const args = buildHlsArgs({ ...common, startIndex: 3, videoInputArgs: inputArgs });
    const i = args.indexOf('-i');
    expect(args.slice(i - 2, i)).toEqual(inputArgs);
    expect(args.indexOf('-ss')).toBeLessThan(i);
  });

  it('fMP4 HLS の主要フラグを含む', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    expect(args).toContain('-i');
    expect(args[pairIndex(args, '-i') + 1]).toBe('/in/v.mp4');
    expect(args[pairIndex(args, '-hls_segment_type') + 1]).toBe('fmp4');
    expect(args[pairIndex(args, '-f') + 1]).toBe('hls');
    expect(args[pairIndex(args, '-hls_time') + 1]).toBe(String(SEGMENT_SECONDS));
    expect(args).toContain('-c:v');
    // セグメント番号は開始インデックスから
    expect(args[pairIndex(args, '-start_number') + 1]).toBe('0');
    // プレイリストパスが末尾
    expect(args[args.length - 1]).toBe('/out/index.m3u8');
  });

  it('startIndex>0 はシーク(-ss)と -copyts を付け、start_number を反映', () => {
    const args = buildHlsArgs({ ...common, startIndex: 5 });
    expect(args).toContain('-ss');
    expect(args[pairIndex(args, '-ss') + 1]).toBe(String(5 * SEGMENT_SECONDS));
    expect(args).toContain('-copyts');
    expect(args[pairIndex(args, '-start_number') + 1]).toBe('5');
  });

  it('startIndex=0 はシークを付けない', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    expect(args).not.toContain('-ss');
  });

  it('セグメントファイル名パターンに outDir と %d を含む', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    const segArg = args[pairIndex(args, '-hls_segment_filename') + 1];
    expect(segArg).toBe('/out/seg_%d.m4s');
  });

  it('映像は attached pic を除く 0:V:0 を明示 map する', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    const mapIndexes = args.reduce<number[]>((acc, v, i) => {
      if (v === '-map') acc.push(i);
      return acc;
    }, []);
    expect(args[mapIndexes[0] + 1]).toBe('0:V:0');
  });

  it('audioTrackIndex=2 は -map 0:a:2? を出す（範囲外でも ffmpeg が落ちないよう ? 付き）', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0, audioTrackIndex: 2 });
    expect(args).toContain('0:a:2?');
  });

  it('audioTrackIndex 省略時は -map 0:a:0? になる', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    expect(args).toContain('0:a:0?');
  });

  it('-map は -i <input> より後・videoEncodeArgs の先頭要素より前に来る', () => {
    const args = buildHlsArgs({ ...common, startIndex: 0 });
    const inputPathIndex = args.indexOf(common.inputPath);
    const firstMapIndex = args.indexOf('-map');
    const firstVideoEncodeArgIndex = args.indexOf(common.videoEncodeArgs[0]);
    expect(inputPathIndex).toBeLessThan(firstMapIndex);
    expect(firstMapIndex).toBeLessThan(firstVideoEncodeArgIndex);
  });
});
