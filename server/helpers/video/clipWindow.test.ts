// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  resolveClipWindow,
  windowCovers,
  clipFileName,
  CLIP_FORMAT_TAG,
  CLIP_MIN_SEC,
  CLIP_MAX_SEC,
  CLIP_KEYFRAME_SEC
} from './clipWindow';

describe('resolveClipWindow', () => {
  it('余白なしで A-B ちょうどの窓にする（frameRate 無し）', () => {
    const w = resolveClipWindow(10_000, 20_000, 60_000);
    expect(w).toEqual({ startSec: 10, endSec: 20 });
  });

  it('frameRate が無ければコマ境界へ合わせず ms のまま使う', () => {
    const w = resolveClipWindow(10_123, 20_456, 60_000, null);
    expect(w).toEqual({ startSec: 10.123, endSec: 20.456 });
  });

  it('コマ境界へ合わせる（開始は下・終了は上。30fps）', () => {
    // 1 コマ = 33.33ms。10_010ms は 300 コマ目(10000ms)の中 → 10000ms、20_010ms は 20_033ms へ
    const w = resolveClipWindow(10_010, 20_010, 60_000, 30);
    expect(w).toEqual({ startSec: 10, endSec: 20.033, frameCount: 301, fps: 30 });
  });

  it('ちょうどコマ境界の値は動かない（浮動小数誤差で 1 コマ外へ出ない）', () => {
    // 23.976fps の 240 コマ目 = 10010ms
    const w = resolveClipWindow(10_010, 20_020, 60_000, 24000 / 1001);
    expect(w).toMatchObject({ startSec: 10.01, endSec: 20.02, frameCount: 240 });
  });

  it('開始 ms はコマの時刻を超えない（四捨五入で先頭コマを落とさない）', () => {
    // 2000 コマ目 = 66666.67ms。四捨五入の 66667 だと -ss がそのコマを飛ばす
    const w = resolveClipWindow(66_667, 70_000, 120_000, 30)!;
    expect(w.startSec).toBe(66.666);
    expect(w.frameCount).toBe(100);
  });

  it('コマ数は窓のコマ境界の差（1 コマ戻せば 1 つ減る）', () => {
    const a = resolveClipWindow(67_334, 70_633, 120_000, 30)!;
    const b = resolveClipWindow(67_334, 70_600, 120_000, 30)!;
    expect(a.frameCount! - b.frameCount!).toBe(1);
  });

  it('開始が 0 を下回る場合は 0 でクランプする', () => {
    expect(resolveClipWindow(-500, 20_000, 60_000, 30)!.startSec).toBe(0);
  });

  it('終了が尺を超える場合は尺でクランプする（コマ丸めも尺を超えない）', () => {
    const w = resolveClipWindow(10_000, 59_990, 60_000, 30);
    expect(w!.endSec).toBe(60);
  });

  it('尺が CLIP_MIN_SEC ちょうどは許可・未満は null', () => {
    expect(resolveClipWindow(1000, 1000 + CLIP_MIN_SEC * 1000, 60_000)).not.toBeNull();
    expect(resolveClipWindow(1000, 1000 + CLIP_MIN_SEC * 1000 - 1, 60_000)).toBeNull();
  });

  it('尺が CLIP_MAX_SEC ちょうどは許可・超過は null', () => {
    const durationMs = (CLIP_MAX_SEC + 10) * 1000;
    expect(resolveClipWindow(0, CLIP_MAX_SEC * 1000, durationMs)).not.toBeNull();
    expect(resolveClipWindow(0, CLIP_MAX_SEC * 1000 + 1, durationMs)).toBeNull();
  });

  it('end <= start や尺 0 以下は null', () => {
    expect(resolveClipWindow(5000, 5000, 60_000)).toBeNull();
    expect(resolveClipWindow(0, 1000, 0)).toBeNull();
  });
});

describe('windowCovers', () => {
  const w = { startSec: 5, endSec: 20 };

  it('境界と一致する場合も覆っている扱い', () => {
    expect(windowCovers(w, 5000, 20000)).toBe(true);
  });

  it('窓の内側なら true', () => {
    expect(windowCovers(w, 6000, 19000)).toBe(true);
  });

  it('開始が窓より前なら false', () => {
    expect(windowCovers(w, 4999, 20000)).toBe(false);
  });

  it('終了が窓より後なら false', () => {
    expect(windowCovers(w, 5000, 20001)).toBe(false);
  });
});

describe('clipFileName', () => {
  it('パス区切りや .. を含まない', () => {
    const name = clipFileName({
      contentId: 42,
      fileIndex: 1,
      window: { startSec: 8, endSec: 22.5 },
      audioTrackIndex: 0,
      version: '../../etc/passwd'
    });
    expect(name).not.toMatch(/[/\\]/);
    expect(name).not.toContain('..');
    expect(name.endsWith('.mp4')).toBe(true);
  });

  it('version の英数字以外を落とす', () => {
    const name = clipFileName({
      contentId: 1,
      fileIndex: 0,
      window: { startSec: 0, endSec: 10 },
      audioTrackIndex: 0,
      version: 'v1.2-3_あ'
    });
    expect(name).toContain('v123');
    expect(name).not.toContain('あ');
  });

  it('末尾に形式の印（旧形式と同名にならない）', () => {
    const name = clipFileName({
      contentId: 1,
      fileIndex: 0,
      window: { startSec: 0, endSec: 10 },
      audioTrackIndex: 0,
      version: '1'
    });
    expect(name.endsWith(`_${CLIP_FORMAT_TAG}.mp4`)).toBe(true);
    expect(CLIP_FORMAT_TAG).toBe('f3');
  });

  it('contentId/fileIndex/窓/audioTrackIndex が反映される', () => {
    const name = clipFileName({
      contentId: 7,
      fileIndex: 2,
      window: { startSec: 8, endSec: 22.5 },
      audioTrackIndex: 3,
      version: 'abc123'
    });
    expect(name).toBe(`7_2_8000_22500_a3_abc123_f3.mp4`);
  });
});

// 意図せぬ変更検知
describe('定数', () => {
  it('CLIP_MIN_SEC は 0.5 秒', () => {
    expect(CLIP_MIN_SEC).toBe(0.5);
  });
  it('CLIP_KEYFRAME_SEC は 0.5 秒', () => {
    expect(CLIP_KEYFRAME_SEC).toBe(0.5);
  });
});
