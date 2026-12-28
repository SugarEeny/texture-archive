// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildClipArgs, buildClipVideoEncodeArgs, clipTargetBitrateKbps } from './clipArgs';
import { CLIP_KEYFRAME_SEC } from './clipWindow';

function indexOf(args: string[], flag: string): number {
  return args.indexOf(flag);
}

describe('buildClipArgs', () => {
  const common = {
    inputPath: '/in/v.mp4',
    window: { startSec: 7, endSec: 19 },
    audioTrackIndex: 1,
    videoEncodeArgs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18'],
    outPath: '/out/clip.mp4.tmp'
  };

  it('videoInputArgs は -i の直前に置く（GPU での読み解きは入力の指定）', () => {
    const inputArgs = ['-hwaccel', 'vaapi'];
    const args = buildClipArgs({ ...common, videoInputArgs: inputArgs });
    const i = args.indexOf('-i');
    expect(args.slice(i - 2, i)).toEqual(inputArgs);
  });

  it('-ss が -i より前（入力シーク）', () => {
    const args = buildClipArgs(common);
    const ssIndex = indexOf(args, '-ss');
    const iIndex = indexOf(args, '-i');
    expect(ssIndex).toBeGreaterThanOrEqual(0);
    expect(ssIndex).toBeLessThan(iIndex);
    expect(args[ssIndex + 1]).toBe('7');
    expect(args[iIndex + 1]).toBe('/in/v.mp4');
  });

  it('-t で A-B の長さだけ切り、-to は使わない', () => {
    const args = buildClipArgs(common);
    expect(args[indexOf(args, '-t') + 1]).toBe('12');
    expect(args).not.toContain('-to');
  });

  it('コマ数が分かる窓は -frames:v と N/fps ちょうどの -t で切る', () => {
    const args = buildClipArgs({
      ...common,
      window: { startSec: 67.333, endSec: 70.6, frameCount: 98, fps: 30 }
    });
    expect(args[indexOf(args, '-frames:v') + 1]).toBe('98');
    expect(args[indexOf(args, '-t') + 1]).toBe('3.266667');
  });

  it('コマ数が無い窓は -frames:v を付けない', () => {
    expect(buildClipArgs(common)).not.toContain('-frames:v');
  });

  it('-copyts を含まない（出力を 0 始まりにする）', () => {
    expect(buildClipArgs(common)).not.toContain('-copyts');
  });

  it('-map 0:V:0 と -map 0:a:<track>? を含む', () => {
    const args = buildClipArgs(common);
    const mapIndexes = args.reduce<number[]>((acc, v, i) => {
      if (v === '-map') acc.push(i);
      return acc;
    }, []);
    expect(args[mapIndexes[0] + 1]).toBe('0:V:0');
    expect(args[mapIndexes[1] + 1]).toBe('0:a:1?');
  });

  it('-force_key_frames の式に CLIP_KEYFRAME_SEC を使う', () => {
    const args = buildClipArgs(common);
    const idx = indexOf(args, '-force_key_frames');
    expect(args[idx + 1]).toBe(`expr:gte(t,n_forced*${CLIP_KEYFRAME_SEC})`);
  });

  it('映像に -c copy が無い（再エンコード必須。同一 GOP を保証できないため）', () => {
    const args = buildClipArgs(common);
    // "-c" 単体（映像・音声共通指定）が無いことを確認する
    expect(args).not.toContain('-c');
  });

  it('音声は -c:a copy を使わず再エンコードする（-c:a aac -b:a 192k -ac 2）', () => {
    // 回帰防止: -ss(入力シーク) + -c:a copy は、映像は正確な窓開始まで補正されるのに
    // 音声（無デコード）には補正が掛からず直前キーフレーム側から始まる実測バグがあった
    // （8秒間隔キーフレームで最大7秒ズレ）。二度と -c:a copy へ戻さないための固定テスト
    const args = buildClipArgs(common);
    expect(args).not.toContain('copy');
    const idx = indexOf(args, '-c:a');
    expect(args[idx + 1]).toBe('aac');
    expect(args[indexOf(args, '-b:a') + 1]).toBe('192k');
    expect(args[indexOf(args, '-ac') + 1]).toBe('2');
  });

  it('出力パスが末尾', () => {
    const args = buildClipArgs(common);
    expect(args[args.length - 1]).toBe('/out/clip.mp4.tmp');
  });

  it('断片 MP4 の -movflags と -f mp4 を含み、+faststart は無い', () => {
    const args = buildClipArgs(common);
    expect(args[indexOf(args, '-movflags') + 1]).toBe('frag_keyframe+empty_moov+default_base_moof');
    expect(args.join(' ')).not.toContain('faststart');
    expect(args[indexOf(args, '-f') + 1]).toBe('mp4');
  });
});

describe('clipTargetBitrateKbps', () => {
  it('ソースの平均ビットレート×1.5 を返す', () => {
    // 実測サンプル: 9,354,701B / 19,583ms = 3,821kbps（ffprobe の format.bit_rate と一致）
    expect(clipTargetBitrateKbps(9_354_701, 19_583)).toBe(5732);
  });

  it('低ビットレートなソースでも下限 2000kbps を下回らない', () => {
    // 500kbps 相当（×1.5 でも 750kbps）
    expect(clipTargetBitrateKbps(1_250_000, 20_000)).toBe(2000);
  });

  it('高ビットレートなソースは上限 24000kbps で頭打ちになる（キャッシュ保護）', () => {
    // 40Mbps 相当
    expect(clipTargetBitrateKbps(100_000_000, 20_000)).toBe(24000);
  });

  it('fileSize / durationMs が欠けていたら劣化させない側の既定へ倒す', () => {
    expect(clipTargetBitrateKbps(null, 19_583)).toBe(8000);
    expect(clipTargetBitrateKbps(9_354_701, null)).toBe(8000);
    expect(clipTargetBitrateKbps(0, 19_583)).toBe(8000);
    expect(clipTargetBitrateKbps(9_354_701, 0)).toBe(8000);
  });
});

describe('buildClipVideoEncodeArgs', () => {
  it('libx264 は CRF 18 固定（配信用の buildVideoEncodeArgs の CRF 21 とは異なる）', () => {
    const args = buildClipVideoEncodeArgs('libx264', 30, 5732);
    expect(args).toEqual([
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-bf',
      '0',
      '-pix_fmt',
      'yuv420p'
    ]);
  });

  it('HW エンコーダはビットレートを必ず明示する（無指定だと静かに劣化する回帰防止）', () => {
    // 回帰防止: -b:v を渡し忘れていた頃は videotoolbox の既定で回り、
    // ソース 3,821kbps の素材が 833kbps / PSNR 31.3dB まで落ちていた（実機で目視確認）
    const args = buildClipVideoEncodeArgs('h264_videotoolbox', 30, 5732);
    expect(args[args.indexOf('-b:v') + 1]).toBe('5732k');
    expect(args[args.indexOf('-maxrate') + 1]).toBe('8598k');
    expect(args[args.indexOf('-bufsize') + 1]).toBe('11464k');
  });

  it('HW エンコーダは -g <round(fps*CLIP_KEYFRAME_SEC)> を付ける', () => {
    const args = buildClipVideoEncodeArgs('h264_videotoolbox', 30, 5732);
    expect(args[args.indexOf('-g') + 1]).toBe(String(Math.round(30 * CLIP_KEYFRAME_SEC)));
  });

  it('fps が不明な HW エンコーダは -g を付けない（ビットレートは付ける）', () => {
    const args = buildClipVideoEncodeArgs('h264_videotoolbox', null, 8000);
    expect(args).not.toContain('-g');
    expect(args[args.indexOf('-b:v') + 1]).toBe('8000k');
  });

  it('VAAPI は nv12 にそろえて GPU へ渡す（ビットレートと -g も付ける）', () => {
    const args = buildClipVideoEncodeArgs('h264_vaapi', 30, 5732);
    expect(args[args.indexOf('-vf') + 1]).toBe(
      'format=nv12|vaapi,hwupload,scale_vaapi=format=nv12'
    );
    expect(args[args.indexOf('-b:v') + 1]).toBe('5732k');
    expect(args).toContain('-g');
  });

  it.each([
    'libx264',
    'libx265',
    'h264_videotoolbox',
    'h264_vaapi',
    'h264_qsv',
    'h264_nvenc',
    'h264_amf'
  ])('%s に -bf 0 を付ける（B フレーム無し）', (enc) => {
    const args = buildClipVideoEncodeArgs(enc, 30, 5732);
    expect(args[args.indexOf('-bf') + 1]).toBe('0');
  });
});
