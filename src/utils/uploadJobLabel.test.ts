import { describe, it, expect } from 'vitest';
import { buildJobLabel, isDeterminate } from './uploadJobLabel';
import type { JobLabelInput, StepCode } from './uploadJobLabel';

// ---- buildJobLabel ----

describe('buildJobLabel - キュー状態', () => {
  it('pending → "待機中"', () => {
    expect(buildJobLabel({ status: 'pending', progress: 0 })).toBe('待機中');
  });

  it('uploading → "アップロード中 {progress}%…"', () => {
    expect(buildJobLabel({ status: 'uploading', progress: 73 })).toBe('アップロード中 73%…');
  });

  it('paused → "一時停止中"', () => {
    expect(buildJobLabel({ status: 'paused', progress: 50 })).toBe('一時停止中');
  });

  it('awaiting_resume → "ファイル再選択待ち"', () => {
    expect(buildJobLabel({ status: 'awaiting_resume', progress: 0 })).toBe('ファイル再選択待ち');
  });

  it('failed → "失敗"', () => {
    expect(buildJobLabel({ status: 'failed', progress: 0 })).toBe('失敗');
  });

  it('finalizing で finalizeProgress 未設定 → "仕上げ中…"', () => {
    expect(buildJobLabel({ status: 'finalizing', progress: 100 })).toBe('仕上げ中…');
  });
});

describe('buildJobLabel - finalize 工程ラベル (slotCount=1)', () => {
  const fp = (step: string, done?: number, total?: number): JobLabelInput['finalizeProgress'] => ({
    step: step as never,
    done,
    total,
    slotOrdinal: 1,
    slotCount: 1
  });

  it('saving → "ファイル保存中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('saving') })
    ).toBe('ファイル保存中…');
  });

  it('archiving → "アーカイブ中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('archiving') })
    ).toBe('アーカイブ中…');
  });

  it('diff_grouping → "差分グループ作成中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('diff_grouping') })
    ).toBe('差分グループ作成中…');
  });

  it('hashing 12/40 → "ハッシュ計算中 12/40…"', () => {
    expect(
      buildJobLabel({
        status: 'finalizing',
        progress: 100,
        finalizeProgress: fp('hashing', 12, 40)
      })
    ).toBe('ハッシュ計算中 12/40…');
  });

  it('hashing done/total どちらも未定義 → "ハッシュ計算中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('hashing') })
    ).toBe('ハッシュ計算中…');
  });

  it('pdf_saving → "PDF 保存中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('pdf_saving') })
    ).toBe('PDF 保存中…');
  });

  it('pdf_analyzing → "ページ解析中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('pdf_analyzing') })
    ).toBe('ページ解析中…');
  });

  it('thumbnail → "サムネイル作成中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('thumbnail') })
    ).toBe('サムネイル作成中…');
  });

  it('rebuilding → "ページ再構築中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('rebuilding') })
    ).toBe('ページ再構築中…');
  });

  it('finalizing (step) → "仕上げ中…"', () => {
    expect(
      buildJobLabel({ status: 'finalizing', progress: 100, finalizeProgress: fp('finalizing') })
    ).toBe('仕上げ中…');
  });
});

describe('buildJobLabel - 複数スロット接頭辞', () => {
  it('slotCount=1 → 接頭辞なし', () => {
    const label = buildJobLabel({
      status: 'finalizing',
      progress: 100,
      finalizeProgress: { step: 'hashing', done: 5, total: 20, slotOrdinal: 1, slotCount: 1 }
    });
    expect(label).toBe('ハッシュ計算中 5/20…');
    expect(label.startsWith('スロット')).toBe(false);
  });

  it('slotCount=3 → "スロット 2/3 · {工程ラベル}"', () => {
    const label = buildJobLabel({
      status: 'finalizing',
      progress: 100,
      finalizeProgress: { step: 'hashing', done: 12, total: 40, slotOrdinal: 2, slotCount: 3 }
    });
    expect(label).toBe('スロット 2/3 · ハッシュ計算中 12/40…');
  });

  it('slotCount=2, saving → "スロット 1/2 · ファイル保存中…"', () => {
    const label = buildJobLabel({
      status: 'finalizing',
      progress: 100,
      finalizeProgress: { step: 'saving', slotOrdinal: 1, slotCount: 2 }
    });
    expect(label).toBe('スロット 1/2 · ファイル保存中…');
  });
});

// ---- isDeterminate ----

describe('isDeterminate', () => {
  it('uploading → false (バイト% は別途扱う)', () => {
    expect(isDeterminate({ status: 'uploading', progress: 50 })).toBe(false);
  });

  it('finalizing + hashing + total あり → true', () => {
    expect(
      isDeterminate({
        status: 'finalizing',
        progress: 100,
        finalizeProgress: { step: 'hashing', done: 10, total: 40, slotOrdinal: 1, slotCount: 1 }
      })
    ).toBe(true);
  });

  it('finalizing + hashing + total=undefined → false', () => {
    expect(
      isDeterminate({
        status: 'finalizing',
        progress: 100,
        finalizeProgress: { step: 'hashing', slotOrdinal: 1, slotCount: 1 }
      })
    ).toBe(false);
  });

  it('finalizing + saving → false', () => {
    expect(
      isDeterminate({
        status: 'finalizing',
        progress: 100,
        finalizeProgress: { step: 'saving', slotOrdinal: 1, slotCount: 1 }
      })
    ).toBe(false);
  });

  it('finalizing で finalizeProgress なし → false', () => {
    expect(isDeterminate({ status: 'finalizing', progress: 100 })).toBe(false);
  });
});

describe('finalize の進捗ラベル', () => {
  const fp = (step: string): JobLabelInput => ({
    status: 'finalizing',
    progress: 100,
    finalizeProgress: { step: step as StepCode, slotOrdinal: 1, slotCount: 1 }
  });

  it('指紋計算のラベルを出す', () => {
    expect(buildJobLabel(fp('fingerprinting'))).toBe('指紋計算中…');
  });

  it('知らない step が来ても落ちない（一覧が丸ごとエラー画面になるため）', () => {
    // このラベルは ContentCard のレンダリング中に組み立てられる。undefined を
    // 呼ぶと TypeError で描画が止まり、アップロード中は一覧全体が見えなくなる
    expect(() => buildJobLabel(fp('some_future_step'))).not.toThrow();
    expect(buildJobLabel(fp('some_future_step'))).toBe('仕上げ中…');
  });
});
