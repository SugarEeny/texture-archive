import { describe, it, expect } from 'vitest';
import { createViewSessionAccumulator } from './viewSessionAccumulator';

const T0 = 1_000_000;

describe('createViewSessionAccumulator', () => {
  it('アクティブな区間だけ activeMs を積む', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.tick(T0 + 10_000);
    acc.setActive(false, T0 + 10_000);
    // 非アクティブの区間は数えない
    acc.tick(T0 + 60_000);

    expect(acc.drain()?.activeMsDelta).toBe(10_000);
  });

  it('drain するとカウンタが空になる（次の差分だけ送る）', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.tick(T0 + 5_000);
    expect(acc.drain()?.activeMsDelta).toBe(5_000);
    // 溜まっていなければ null（無駄な PATCH を出さない）
    expect(acc.drain()).toBeNull();
  });

  it('操作が途絶えたら上限で打ち切る（寝落ち対策）', () => {
    // 8時間開いたままでも「5分読んだ」までしか数えない
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.notifyActivity(T0);
    acc.tick(T0 + 8 * 60 * 60 * 1000);

    expect(acc.drain()?.activeMsDelta).toBe(300_000);
  });

  it('細かく tick しても、操作が無ければ上限で止まる', () => {
    // 実運用は30秒ごとのハートビートで tick する。1区間ごとに頭打ちする実装だと
    // 「30秒ずつ無限に積む」ことになり、寝落ち対策が全く効かない
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.notifyActivity(T0);
    for (let i = 1; i <= 60; i++) {
      acc.tick(T0 + i * 30_000); // 合計30分ぶん tick する
    }

    expect(acc.drain()?.activeMsDelta).toBe(300_000);
  });

  it('操作が続いていれば上限に掛からない', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    for (let i = 1; i <= 20; i++) {
      const now = T0 + i * 60_000;
      acc.notifyActivity(now);
      acc.tick(now);
    }
    expect(acc.drain()?.activeMsDelta).toBe(20 * 60_000);
  });

  it('再生中はアイドル判定を掛けない（動画・音声）', () => {
    // ノーカット視聴では操作が一切無い。ページ系と同じ扱いにすると視聴時間が5分で頭打ちになる
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000, applyIdleTimeout: false });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.tick(T0 + 60 * 60 * 1000);

    expect(acc.drain()?.activeMsDelta).toBe(60 * 60 * 1000);
  });

  it('滞在時間に応じたバケットへ消費量を積む', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);

    // 0.5秒しか見ずにめくった → 流し見バケット(B0)
    acc.commitUnits(T0 + 500, 1);
    // 5秒見た → B2 (3-10s)
    acc.commitUnits(T0 + 5_500, 1);
    // 40秒見た → B4 (30s+)
    acc.commitUnits(T0 + 45_500, 2);

    expect(acc.drain()?.unitDeltas).toEqual([1, 0, 1, 0, 2]);
  });

  it('滞在時間は commit のたびにリセットされる', () => {
    // リセットし忘れると2ページ目以降が実際より長い滞在に見え、全部「じっくり読んだ」になる
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.commitUnits(T0 + 20_000, 1); // B3 (10-30s)
    acc.commitUnits(T0 + 20_500, 1); // 0.5秒 → B0

    expect(acc.drain()?.unitDeltas).toEqual([1, 0, 0, 1, 0]);
  });

  it('非アクティブだった時間は滞在時間に数えない', () => {
    // タブを裏に置いていた1時間を「じっくり読んでいた」に化けさせない
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.tick(T0 + 2_000);
    acc.setActive(false, T0 + 2_000);
    acc.tick(T0 + 3_600_000);
    acc.setActive(true, T0 + 3_600_000);
    acc.commitUnits(T0 + 3_600_500, 1);

    // 実際に見ていたのは 2.0 + 0.5 = 2.5秒 → B1 (1-3s)
    expect(acc.drain()?.unitDeltas).toEqual([0, 1, 0, 0, 0]);
  });

  it('作品尺の進みは正かつ想定内の増分だけ受け付ける', () => {
    // 画質切替は src を外して currentTime が一度 0 に落ちるため、
    // 大きな負→正の往復が来る。そのまま足すと視聴時間が倍増する
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000, applyIdleTimeout: false });
    acc.start(T0);
    acc.addContentMs(1_000);
    acc.addContentMs(-5_000);
    acc.addContentMs(600_000);
    acc.addContentMs(2_000);

    expect(acc.drain()?.contentMsDelta).toBe(3_000);
  });

  it('位置は最後の値だけ送る', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setPos(3);
    acc.setPos(7);
    expect(acc.drain()?.endPos).toBe(7);
  });

  it('何も起きていなければ null を返す', () => {
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.tick(T0 + 10_000);
    expect(acc.drain()).toBeNull();
  });

  it('時刻が巻き戻っても負の値を積まない', () => {
    // 端末の時刻補正やスリープ復帰で Date.now() が戻ることがある
    const acc = createViewSessionAccumulator({ idleLimitMs: 300_000 });
    acc.start(T0);
    acc.setActive(true, T0);
    acc.tick(T0 - 50_000);
    expect(acc.drain()).toBeNull();
  });
});
