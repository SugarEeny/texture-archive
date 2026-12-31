import { describe, it, expect } from 'vitest';
import { makeImportRun } from '../../test-utils/folderImportFixtures';
import { previewRows, runFailuresText, runHeadline } from './importRunView';

describe('previewRows', () => {
  it('新規は元の区分によらず 1 行にまとめ、決まった順に並べる', () => {
    expect(
      previewRows([
        { decision: 'new', matchKind: 'none', count: 1, bytes: 10 },
        { decision: 'new', matchKind: 'waiting', count: 2, bytes: 20 },
        { decision: 'target', matchKind: 'none', count: 4, bytes: 40 },
        { decision: 'target', matchKind: 'similar', count: 5, bytes: 50 },
        { decision: 'target', matchKind: 'id', count: 6, bytes: 60 }
      ])
    ).toEqual([
      { label: 'ID が一致', count: 6, bytes: 60 },
      { label: '似ている（確定したもの）', count: 5, bytes: 50 },
      { label: '相手を自分で選んだもの', count: 4, bytes: 40 },
      { label: '新規の作品として登録', count: 3, bytes: 30 }
    ]);
  });
});

describe('runHeadline', () => {
  it('残りが無ければ完了。残っていれば、止まった理由を出す', () => {
    expect(runHeadline(makeImportRun({ done: 1200 }))).toEqual({
      badge: '完了',
      title: '1,200 件を取り込みました',
      reason: null
    });
    expect(
      runHeadline(
        makeImportRun({ status: 'stopped', done: 3, remaining: 7, errorMessage: '空き不足' })
      )
    ).toEqual({
      badge: '途中で停止',
      title: '3 件まで取り込みました（残り 7 件）',
      reason: '空き不足'
    });
    expect(runHeadline(makeImportRun({ status: 'interrupted', remaining: 1 })).reason).toContain(
      '再起動'
    );
    expect(runHeadline(makeImportRun({ status: 'canceled', remaining: 1 }))).toMatchObject({
      badge: '中止',
      reason: null
    });
  });
});

it('runFailuresText は 1 行に場所と理由を書く', () => {
  expect(
    runFailuresText([{ id: 1, sourcePath: '購入/a', unitKey: '', message: '壊れています' }])
  ).toBe('購入/a\t壊れています\n');
});
