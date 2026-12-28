import { describe, it, expect } from 'vitest';
import {
  backgroundTaskBadgeTone,
  formatEtaLabel,
  taskProgressPercent,
  taskStatusLabel
} from './backgroundTaskLabel';
import type { TaskSnapshot, TaskStatus } from '../types/backgroundTasks';

describe('taskStatusLabel', () => {
  it('状態ごとの日本語を返す', () => {
    expect(taskStatusLabel('running')).toBe('実行中');
    expect(taskStatusLabel('succeeded')).toBe('完了');
    expect(taskStatusLabel('failed')).toBe('失敗');
    expect(taskStatusLabel('canceled')).toBe('中断');
  });

  // 描画中に呼ばれるので、サーバが先に新しい状態を返しても一覧を落とさない
  it('知らない状態でも落ちない', () => {
    expect(taskStatusLabel('paused' as TaskStatus)).toBe('不明');
  });
});

describe('taskProgressPercent', () => {
  it('割合を百分率で返す', () => {
    expect(taskProgressPercent(318, 812)).toBe(39);
    expect(taskProgressPercent(0, 10)).toBe(0);
    expect(taskProgressPercent(10, 10)).toBe(100);
  });

  it('総数が分からなければ null（0% と区別する）', () => {
    expect(taskProgressPercent(0, 0)).toBeNull();
    expect(taskProgressPercent(5, -1)).toBeNull();
  });

  it('100 を超えず 0 を下回らない', () => {
    expect(taskProgressPercent(15, 10)).toBe(100);
    expect(taskProgressPercent(-3, 10)).toBe(0);
  });

  it('数値でない入力でも落ちない', () => {
    expect(taskProgressPercent(NaN, 10)).toBeNull();
    expect(taskProgressPercent(1, Infinity)).toBeNull();
  });
});

describe('formatEtaLabel', () => {
  it('推定できないときは何も出さない', () => {
    expect(formatEtaLabel(null)).toBeNull();
  });

  it('ごく短いときは「まもなく完了」', () => {
    expect(formatEtaLabel(0)).toBe('まもなく完了');
    expect(formatEtaLabel(4_999)).toBe('まもなく完了');
  });

  it('1 分未満は秒で出す', () => {
    expect(formatEtaLabel(45_000)).toBe('残り約 45 秒');
  });

  it('1 時間未満は分で出す', () => {
    expect(formatEtaLabel(14 * 60_000)).toBe('残り約 14 分');
  });

  // 60 秒ちょうどが「残り約 60 秒」ではなく分側へ落ちること
  it('1 分ちょうどは分で出す', () => {
    expect(formatEtaLabel(60_000)).toBe('残り約 1 分');
  });

  it('1 時間以上は時間と分で出す', () => {
    expect(formatEtaLabel(80 * 60_000)).toBe('残り約 1 時間 20 分');
    expect(formatEtaLabel(120 * 60_000)).toBe('残り約 2 時間');
  });

  it('負の値や数値でない入力は何も出さない', () => {
    expect(formatEtaLabel(-1)).toBeNull();
    expect(formatEtaLabel(NaN)).toBeNull();
  });
});

describe('backgroundTaskBadgeTone', () => {
  const task = (over: Partial<TaskSnapshot> = {}): TaskSnapshot => ({
    id: 'demo',
    label: 'デモ',
    status: 'running',
    done: 0,
    total: 1,
    steps: [],
    detail: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: null,
    etaMs: null,
    failures: [],
    failureCount: 0,
    summary: null,
    counters: [],
    recent: [],
    ...over
  });

  it('タスクが無ければ点を出さない', () => {
    expect(backgroundTaskBadgeTone([])).toBeNull();
  });

  it('走行中は進行中', () => {
    expect(backgroundTaskBadgeTone([task()])).toBe('progress');
  });

  it('全部成功なら成功', () => {
    expect(backgroundTaskBadgeTone([task({ status: 'succeeded' })])).toBe('success');
  });

  it('中断は警告', () => {
    expect(backgroundTaskBadgeTone([task({ status: 'canceled' })])).toBe('warning');
  });

  // 成功に紛れて失敗を見落とさないよう、悪い知らせを優先する
  it('失敗が 1 件でもあれば失敗（他が成功でも）', () => {
    expect(backgroundTaskBadgeTone([task({ status: 'failed' })])).toBe('danger');
    expect(
      backgroundTaskBadgeTone([task({ status: 'succeeded' }), task({ status: 'failed' })])
    ).toBe('danger');
  });

  // 全体としては成功でも、個々の作品が失敗していれば知らせる必要がある
  it('成功でも失敗した作品を含めば失敗', () => {
    expect(backgroundTaskBadgeTone([task({ status: 'succeeded', failureCount: 3 })])).toBe(
      'danger'
    );
  });

  it('走行中と成功が混ざれば走行中を優先する', () => {
    expect(backgroundTaskBadgeTone([task({ status: 'succeeded' }), task()])).toBe('progress');
  });
});
