import { describe, it, expect } from 'vitest';
import { makeCleanupScan, makeKeptSource } from '../../test-utils/folderImportFixtures';
import type { TaskSnapshot } from '../../types/backgroundTasks';
import {
  cleanupHeadline,
  cleanupTotals,
  confirmLines,
  keptReasonOptions,
  keptSourcesText
} from './sourceCleanupView';

const GB = 1024 ** 3;

describe('cleanupTotals', () => {
  it('選んだフォルダだけを合計し、まだ確かめていない件も数える', () => {
    const scans = [
      makeCleanupScan({ scanId: 1, count: 10, bytes: 2 * GB, keptCount: 3 }),
      makeCleanupScan({ scanId: 2, count: 5, bytes: GB }),
      makeCleanupScan({ scanId: 3, count: 99, bytes: 99 * GB })
    ];
    expect(cleanupTotals(scans, new Set([1, 2]))).toEqual({
      folders: 2,
      count: 15,
      bytes: 3 * GB,
      unchecked: 12
    });
  });
});

describe('confirmLines', () => {
  it('フォルダが 1 つなら名前を、多ければ 3 つまで出す', () => {
    const scans = ['購入', 'まとめ', '絵', '本'].map((rootPath, i) =>
      makeCleanupScan({ scanId: i + 1, rootPath, count: 1, bytes: GB })
    );
    expect(confirmLines(scans, new Set([1]), 'full')[0]).toBe(
      '/import/購入 の 1 件（1.00 GB）が対象です'
    );
    expect(confirmLines(scans, new Set([1, 2, 3, 4]), 'full')[0]).toBe(
      '/import/購入、/import/まとめ、/import/絵 ほか 1 フォルダ の 4 件（4.00 GB）が対象です'
    );
  });
});

describe('confirmLines の比べ方', () => {
  it('中身を読まないときは、そのことを書く', () => {
    const scans = [makeCleanupScan({ count: 1 })];
    expect(confirmLines(scans, new Set([1]), 'full')[1]).toContain('中身が全部一致');
    expect(confirmLines(scans, new Set([1]), 'size')[1]).toContain('「同じ中身」のファイルだけ');
    expect(confirmLines(scans, new Set([1]), 'size-all')[1]).toContain('中身は比べません');
  });
});

describe('keptReasonOptions', () => {
  it('理由ごとの件数を、多い順に出す。先頭は「すべて」', () => {
    const rows = [
      makeKeptSource({ id: 1, reason: '中身が保存先と違います' }),
      makeKeptSource({ id: 2, reason: '作品がゴミ箱にあります' }),
      makeKeptSource({ id: 3, reason: '作品がゴミ箱にあります' })
    ];
    expect(keptReasonOptions(rows)).toEqual([
      { value: '', label: 'すべて 3' },
      { value: '作品がゴミ箱にあります', label: '作品がゴミ箱にあります 2' },
      { value: '中身が保存先と違います', label: '中身が保存先と違います 1' }
    ]);
  });
});

describe('keptSourcesText', () => {
  it('1 行に 1 件、場所と理由をタブで区切る', () => {
    const rows = [makeKeptSource({ sourcePath: '購入/a.zip', reason: '理由' })];
    expect(keptSourcesText(rows)).toBe('購入/a.zip\t理由\n');
  });
});

describe('cleanupHeadline', () => {
  const task = (over: Partial<TaskSnapshot>) =>
    ({
      status: 'succeeded',
      summary: '2 件の元ファイルを消しました（1.0 GB）',
      counters: [{ key: 'deleted', label: '消去済み（1.0 GB）', count: 2 }],
      ...over
    }) as TaskSnapshot;

  it('終わったときと、中止したとき', () => {
    expect(cleanupHeadline(task({}))).toEqual({
      badge: '完了',
      title: '2 件の元ファイルを消しました',
      deletedLabel: '消去済み（1.0 GB）',
      reason: null
    });
    expect(cleanupHeadline(task({ status: 'canceled' })).badge).toBe('途中で止めました');
  });

  it('途中で失敗したときは、止まった理由を出す。1 件も消していなければ 0 件', () => {
    const failed = task({ status: 'failed', summary: '移行元が読み取り専用です', counters: [] });
    expect(cleanupHeadline(failed)).toEqual({
      badge: '途中で停止',
      title: '0 件の元ファイルを消しました',
      deletedLabel: null,
      reason: '移行元が読み取り専用です'
    });
  });
});
