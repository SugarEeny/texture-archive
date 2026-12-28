// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  classifyEncoders,
  selectEncoder,
  hardwareEncoderCandidates,
  buildVideoEncodeArgs,
  selectSoftwareEncoder,
  targetBitrateKbps,
  videoInputArgs
} from './encoderStrategy';

describe('classifyEncoders', () => {
  it('libx264 のみ → h264 のみ対応・HWなし', () => {
    expect(classifyEncoders(['libx264', 'aac'])).toEqual({
      codecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
  });

  it('videotoolbox 一式 → h264/hevc 対応・hwAccel に videotoolbox', () => {
    const caps = classifyEncoders(['libx264', 'h264_videotoolbox', 'hevc_videotoolbox']);
    expect(caps.codecs).toEqual({ h264: true, hevc: true, av1: false });
    expect(caps.hwAccel).toContain('videotoolbox');
  });

  it('av1 は libsvtav1 / libaom-av1 / av1_* を検出', () => {
    expect(classifyEncoders(['libsvtav1']).codecs.av1).toBe(true);
    expect(classifyEncoders(['libaom-av1']).codecs.av1).toBe(true);
    expect(classifyEncoders(['av1_nvenc']).codecs.av1).toBe(true);
  });

  it('nvenc / qsv を hwAccel に列挙', () => {
    expect(classifyEncoders(['h264_nvenc', 'hevc_qsv']).hwAccel.sort()).toEqual(['nvenc', 'qsv']);
  });

  it('空配列 → 全 false・HWなし', () => {
    expect(classifyEncoders([])).toEqual({
      codecs: { h264: false, hevc: false, av1: false },
      hwAccel: []
    });
  });
});

describe('selectEncoder', () => {
  it('HW があれば HW を優先（h264_nvenc > libx264）', () => {
    expect(selectEncoder('h264', ['libx264', 'h264_nvenc'])).toBe('h264_nvenc');
  });

  // VAAPI だけが読み解きと縮小も GPU で通す（videoInputArgs）。Intel の GPU は両方が通りうるので VAAPI を選ぶ
  it('VAAPI と QSV の両方が使えるなら VAAPI を選ぶ', () => {
    expect(selectEncoder('h264', ['h264_qsv', 'h264_vaapi', 'libx264'])).toBe('h264_vaapi');
    expect(selectEncoder('hevc', ['hevc_qsv', 'hevc_vaapi', 'libx265'])).toBe('hevc_vaapi');
    expect(selectEncoder('av1', ['av1_qsv', 'av1_vaapi', 'libsvtav1'])).toBe('av1_vaapi');
  });

  it('HW が無ければ SW フォールバック', () => {
    expect(selectEncoder('h264', ['libx264'])).toBe('libx264');
  });

  it('該当コーデックのエンコーダが無ければ null', () => {
    expect(selectEncoder('av1', ['libx264'])).toBeNull();
  });
});

describe('selectSoftwareEncoder', () => {
  it('HW を飛ばして、使える SW のうち候補表で先のものを返す', () => {
    expect(selectSoftwareEncoder('h264', ['h264_vaapi', 'libx264'])).toBe('libx264');
    expect(selectSoftwareEncoder('av1', ['libaom-av1', 'libsvtav1', 'av1_vaapi'])).toBe(
      'libsvtav1'
    );
  });

  it('SW が無ければ null', () => {
    expect(selectSoftwareEncoder('hevc', ['hevc_vaapi'])).toBeNull();
  });
});

describe('buildVideoEncodeArgs', () => {
  it('libx264 + 高さ指定 → scale とプリセット/crf/pix_fmt', () => {
    expect(buildVideoEncodeArgs('libx264', 720)).toEqual([
      '-c:v',
      'libx264',
      '-vf',
      'scale=-2:720',
      '-preset',
      'veryfast',
      '-crf',
      '21',
      '-pix_fmt',
      'yuv420p'
    ]);
  });

  it('高さ null は scale を付けない', () => {
    expect(buildVideoEncodeArgs('libx264', null)).toEqual([
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '21',
      '-pix_fmt',
      'yuv420p'
    ]);
  });

  it('HW エンコーダは明示ビットレートを付ける（480p → 2000k）', () => {
    expect(buildVideoEncodeArgs('h264_videotoolbox', 480)).toEqual([
      '-c:v',
      'h264_videotoolbox',
      '-vf',
      'scale=-2:480',
      '-b:v',
      '2000k',
      '-maxrate',
      '3000k',
      '-bufsize',
      '4000k'
    ]);
  });

  // 読み解き・縮小・圧縮を GPU で通す。GPU が読めない形式は ffmpeg が CPU の読み解きへ落とし、
  // format=nv12|vaapi,hwupload がどちらの経路でも GPU へ渡す（NAS の実機で確かめた）
  describe('VAAPI', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('GPU へ渡してから scale_vaapi で縮小し nv12 にそろえる（装置の指定は -i の前の引数へ）', () => {
      expect(buildVideoEncodeArgs('h264_vaapi', 720)).toEqual([
        '-c:v',
        'h264_vaapi',
        '-vf',
        'format=nv12|vaapi,hwupload,scale_vaapi=w=-2:h=720:format=nv12',
        '-b:v',
        '4000k',
        '-maxrate',
        '6000k',
        '-bufsize',
        '8000k'
      ]);
    });

    it('高さ null でも nv12 にそろえる（10bit の入力を 8bit の圧縮へ渡すため）', () => {
      const args = buildVideoEncodeArgs('hevc_vaapi', null);
      expect(args[args.indexOf('-vf') + 1]).toBe(
        'format=nv12|vaapi,hwupload,scale_vaapi=format=nv12'
      );
    });
  });
});

describe('videoInputArgs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('VAAPI は装置を開き、読み解きを GPU で行い、フィルターにも同じ装置を使わせる', () => {
    vi.stubEnv('TA_VAAPI_DEVICE', '');
    expect(videoInputArgs('h264_vaapi')).toEqual([
      '-init_hw_device',
      'vaapi=va:/dev/dri/renderD128',
      '-hwaccel',
      'vaapi',
      '-hwaccel_device',
      'va',
      '-hwaccel_output_format',
      'vaapi',
      '-filter_hw_device',
      'va'
    ]);
  });

  it('装置のパスは TA_VAAPI_DEVICE で変えられる', () => {
    vi.stubEnv('TA_VAAPI_DEVICE', '/dev/dri/renderD129');
    expect(videoInputArgs('hevc_vaapi')[1]).toBe('vaapi=va:/dev/dri/renderD129');
  });

  it('VAAPI 以外は何も付けない', () => {
    expect(videoInputArgs('h264_videotoolbox')).toEqual([]);
    expect(videoInputArgs('libx264')).toEqual([]);
  });
});

describe('targetBitrateKbps', () => {
  it('高さに応じたビットレート（null/1080→6000, 720→4000, 480→2000, 360→1000）', () => {
    expect(targetBitrateKbps(null)).toBe(6000);
    expect(targetBitrateKbps(1080)).toBe(6000);
    expect(targetBitrateKbps(720)).toBe(4000);
    expect(targetBitrateKbps(480)).toBe(2000);
    expect(targetBitrateKbps(360)).toBe(1000);
  });
});

describe('hardwareEncoderCandidates', () => {
  it('候補表にある HW エンコーダだけを返す（SW と候補外は除く）', () => {
    expect(
      hardwareEncoderCandidates([
        'libx264',
        'h264_vaapi',
        'hevc_vaapi',
        'h264_v4l2m2m',
        'h264_vulkan',
        'av1_vaapi',
        'libsvtav1',
        'aac'
      ])
    ).toEqual(['h264_vaapi', 'hevc_vaapi', 'av1_vaapi']);
  });

  it('HW が無ければ空', () => {
    expect(hardwareEncoderCandidates(['libx264', 'libx265', 'aac'])).toEqual([]);
  });
});
