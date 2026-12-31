import { describe, it, expect } from 'vitest';
import { makeImportItem, makeImportTarget } from '../../test-utils/folderImportFixtures';
import {
  importItemBadge,
  importItemDestination,
  importItemSummary,
  toggleActionOf
} from './importItemView';

const target = makeImportTarget();
const HINT = { message: '「星見ストア」に同じ ID の採録があります', action: '選び直してください' };

describe('toggleActionOf', () => {
  it.each([
    ['ID が一致・対象', { matchKind: 'id', decision: 'target', target }, 'none'],
    ['題名が一致・まだ', { matchKind: 'title', target }, 'target'],
    ['似ている・まだ', { matchKind: 'similar', candidates: [target] }, 'pick'],
    ['似ている・確定を外した', { matchKind: 'similar', target }, 'target'],
    ['採録待ち', { matchKind: 'waiting' }, 'pick'],
    ['新規にした', { matchKind: 'none', decision: 'new' }, 'none'],
    ['取り込めない', { matchKind: 'blocked' }, null],
    ['取り込み済み', { state: 'done', decision: 'target', target }, null],
    ['実行待ち', { state: 'queued', decision: 'target', target }, null],
    // 作品を作る前の失敗は選び直せる。作った後は再試行だけ
    ['作る前に失敗', { state: 'failed', decision: 'target', target }, 'none'],
    ['作った後で失敗', { state: 'failed', decision: 'target', target, contentId: 4 }, null]
  ] as const)('%s', (_label, over, expected) => {
    expect(toggleActionOf(makeImportItem({ ...over } as never))).toBe(expected);
  });
});

describe('importItemBadge', () => {
  it.each([
    [{ matchKind: 'id', decision: 'target' }, 'ID が一致', 'normal'],
    [{ matchKind: 'id', reviewReason: '同じ相手が 2 件' }, 'ID が一致・要確認', 'warning'],
    [{ matchKind: 'similar' }, '似ている・要確認', 'warning'],
    [{ matchKind: 'similar', decision: 'target' }, '似ている', 'normal'],
    [{ matchKind: 'waiting' }, '採録待ち', 'waiting'],
    [{ matchKind: 'waiting', waitingHint: HINT }, '採録待ち・要確認', 'warning'],
    [{ matchKind: 'waiting', decision: 'skip' }, '飛ばす', 'normal'],
    [{ matchKind: 'id', state: 'done' }, '取り込み済み', 'normal'],
    [{ matchKind: 'id', state: 'failed' }, '失敗', 'error']
  ] as const)('%o → %s', (over, label, tone) => {
    expect(importItemBadge(makeImportItem({ ...over } as never))).toEqual({ label, tone });
  });
});

describe('importItemDestination', () => {
  it('似ているものは最初の候補と、残りの数を出す', () => {
    const item = makeImportItem({ matchKind: 'similar', candidates: [target, target, target] });
    expect(importItemDestination(item)).toMatchObject({
      title: '星屑の図書館',
      detail: '月灯り工房 ほか 2 候補',
      isEmpty: false
    });
  });

  it('新規・採録待ち・取り込めない・失敗', () => {
    const title = (over: object) => importItemDestination(makeImportItem(over as never));
    expect(title({ decision: 'new', newTitle: '直した題名' })).toMatchObject({
      title: '新規の作品として登録',
      detail: '直した題名'
    });
    expect(title({ matchKind: 'waiting', externalId: '98765702' }).detail).toBe('ID 98765702');
    expect(title({ matchKind: 'waiting', waitingHint: HINT }).title).toBe(HINT.message);
    expect(title({ matchKind: 'blocked', reviewReason: '書庫が 2 つあります' }).title).toBe(
      '書庫が 2 つあります'
    );
    expect(title({ state: 'failed', errorMessage: '壊れています' }).title).toBe('壊れています');
  });
});

it('importItemSummary は、名前と重ならないよう親フォルダを出す', () => {
  const size = { fileCount: 1200, totalBytes: 2048 };
  const summary = (sourcePath: string, name: string) =>
    importItemSummary(makeImportItem({ sourcePath, name, ...size }));
  expect(summary('購入/夜空', '夜空')).toBe('購入/ ・ 1,200 ファイル ・ 2.0 KB');
  // ID でまとめたもの
  expect(summary('購入/星見ストア', '98765432')).toBe(
    '購入/星見ストア/ ・ 1,200 ファイル ・ 2.0 KB'
  );
  expect(summary('夜空', '夜空')).toBe('1,200 ファイル ・ 2.0 KB');
});
