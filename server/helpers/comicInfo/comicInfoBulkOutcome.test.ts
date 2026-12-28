import { describe, it, expect } from 'vitest';
import { classifyBulkOutcome } from './comicInfoBulkOutcome';
import type { ApplyComicInfoWriteResult } from './applyComicInfoWrite';

describe('classifyBulkOutcome', () => {
  it('written', () => {
    const result: ApplyComicInfoWriteResult = {
      ok: true,
      status: 'written',
      writtenHash: 'abc',
      writtenAt: new Date(),
      fileSize: 100,
      existingBefore: 'none'
    };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'written',
      label: '書き込み',
      isWriteFailure: false
    });
  });

  it('skipped-up-to-date', () => {
    const result: ApplyComicInfoWriteResult = { ok: true, status: 'skipped-up-to-date' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'skip:up-to-date',
      label: '最新のまま',
      isWriteFailure: false
    });
  });

  it('skipped-foreign', () => {
    const result: ApplyComicInfoWriteResult = { ok: true, status: 'skipped-foreign' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'skip:foreign',
      label: '他ツール製（スキップ）',
      isWriteFailure: false
    });
  });

  it('reason: processing', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'processing' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'skip:processing',
      label: '処理中（スキップ）',
      isWriteFailure: false
    });
  });

  it('reason: busy', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'busy' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'skip:processing',
      label: '処理中（スキップ）',
      isWriteFailure: false
    });
  });

  it('reason: not-found', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'not-found' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'skip:gone',
      label: '見つからない（スキップ）',
      isWriteFailure: false
    });
  });

  it('reason: unsupported', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'unsupported' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: 'この作品には ComicInfo.xml を書き込めません',
      isWriteFailure: false
    });
  });

  it('reason: multi-file', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'multi-file' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: '複数ファイルの作品には書き込めません',
      isWriteFailure: false
    });
  });

  it('reason: no-pages', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'no-pages' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: 'ページがありません',
      isWriteFailure: false
    });
  });

  it('reason: page-count-mismatch', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'page-count-mismatch' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: 'DB のページ数と実体の画像枚数が一致しません',
      isWriteFailure: false
    });
  });

  it('reason: write-failed（message があればそれを使う）', () => {
    const result: ApplyComicInfoWriteResult = {
      ok: false,
      reason: 'write-failed',
      message: 'ディスクがいっぱいです'
    };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: 'ディスクがいっぱいです',
      isWriteFailure: true
    });
  });

  it('reason: write-failed（message が無ければ既定文言）', () => {
    const result: ApplyComicInfoWriteResult = { ok: false, reason: 'write-failed' };
    expect(classifyBulkOutcome(result)).toEqual({
      key: 'failed',
      label: '失敗',
      reason: 'ComicInfo.xml の書き込みに失敗しました',
      isWriteFailure: true
    });
  });
});
