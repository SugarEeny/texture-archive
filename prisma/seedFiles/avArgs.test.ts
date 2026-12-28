import { describe, expect, it } from 'vitest';
import { buildAudioArgs, buildVideoArgs } from './avArgs';

const audio = {
  outPath: '/o/a.mp3',
  durationMs: 90_000,
  seed: 's1',
  channels: 1 as const,
  bitrateKbps: 64,
  tags: { title: '第1曲', album: 'アルバム', track: 3 }
};

describe('buildAudioArgs', () => {
  it('長さ・ビットレート・タグ・出力先が入る', () => {
    const args = buildAudioArgs(audio);
    expect(args).toContain('-map');
    expect(args[args.indexOf('-t') + 1]).toBe('90.000');
    expect(args[args.indexOf('-b:a') + 1]).toBe('64k');
    expect(args).toContain('title=第1曲');
    expect(args).toContain('album=アルバム');
    expect(args).toContain('track=3');
    expect(args.some((a) => a.startsWith('artist='))).toBe(false);
    expect(args.at(-1)).toBe('/o/a.mp3');
  });

  it('artist を渡すと入る / channels でレイアウトが変わる', () => {
    const args = buildAudioArgs({ ...audio, channels: 2, tags: { ...audio.tags, artist: 'X' } });
    expect(args).toContain('artist=X');
    expect(args.join(' ')).toContain('channel_layouts=stereo');
  });

  it('seed が違えば音源が変わり、同じなら同一', () => {
    expect(buildAudioArgs({ ...audio, seed: 'a' })).not.toEqual(
      buildAudioArgs({ ...audio, seed: 'b' })
    );
    expect(buildAudioArgs(audio)).toEqual(buildAudioArgs(audio));
  });
});

describe('buildVideoArgs', () => {
  const video = {
    outPath: '/o/v.mp4',
    durationMs: 30_000,
    backgroundPng: '/o/bg.png',
    seed: 'v',
    dualAudio: false
  };
  const mapsOf = (args: string[]) => args.flatMap((a, i) => (a === '-map' ? [args[i + 1]] : []));

  it('720p30 h264 + aac + faststart、音声 1 本を map で明示する', () => {
    const args = buildVideoArgs(video);
    expect(mapsOf(args)).toEqual(['[v]', '[a0]']);
    expect(args).toContain('libx264');
    expect(args).toContain('yuv420p');
    expect(args).toContain('+faststart');
    expect(args.join(' ')).toContain('scale=1280:720');
    expect(args.join(' ')).toContain('testsrc2=size=320x180');
    expect(args.some((a) => a.startsWith('handler_name='))).toBe(false);
    expect(args.at(-1)).toBe('/o/v.mp4');
  });

  it('dualAudio は音声 2 本を map し handler_name を声あり / 声なしにする', () => {
    const args = buildVideoArgs({ ...video, dualAudio: true });
    expect(mapsOf(args)).toEqual(['[v]', '[a0]', '[a1]']);
    expect(args).toContain('handler_name=声あり');
    expect(args).toContain('handler_name=声なし');
    expect(args[args.indexOf('-t') + 1]).toBe('30.000');
  });

  it('hevc は HEVC（hvc1）+ Opus の mkv。どちらも直接再生できず必ず変換（HLS）を通る', () => {
    const args = buildVideoArgs({ ...video, outPath: '/o/v.mkv', hevc: true });
    expect(args).toContain('libx265');
    expect(args).toContain('hvc1');
    expect(args).toContain('libopus');
    expect(args).not.toContain('libx264');
    expect(args).not.toContain('aac');
    expect(args).not.toContain('+faststart');
    expect(args.at(-1)).toBe('/o/v.mkv');
  });

  it('既定（height なし）はビットレートを固定せず、ノイズもかけない（既存の動画の出力を変えない）', () => {
    const args = buildVideoArgs(video);
    expect(args).not.toContain('-b:v');
    expect(args.join(' ')).not.toContain('noise=');
  });

  it.each([
    [1080, 'scale=1920:1080', 'testsrc2=size=480x270', '8M'],
    [2160, 'scale=3840:2160', 'testsrc2=size=960x540', '25M']
  ] as const)(
    'height %i は背景と時刻表示を拡大し、ノイズで決めたビットレートまで出す',
    (height, scale, overlay, rate) => {
      // 背景が止まっているとビットレートが出ず、quota やメモリの確認にならない
      const args = buildVideoArgs({ ...video, height });
      const joined = args.join(' ');
      expect(joined).toContain(scale);
      expect(joined).toContain(overlay);
      expect(joined).toContain('noise=');
      expect(args[args.indexOf('-b:v') + 1]).toBe(rate);
      expect(args[args.indexOf('-maxrate') + 1]).toBe(rate);
      expect(args).not.toContain('-crf');
    }
  );
});
