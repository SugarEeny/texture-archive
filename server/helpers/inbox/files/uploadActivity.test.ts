import { describe, it, expect, beforeEach } from 'vitest';
import {
  markUploadStart,
  markUploadEnd,
  isFileSetActive,
  activeUploadsOf,
  clearUploadRecord,
  clearFileSetActivity,
  resetUploadActivityForTest,
  _uploadActivitySizeForTest,
  UPLOAD_ACTIVE_WINDOW_MS,
  UPLOAD_RECORD_STALE_MS,
  MAX_TRACKED_UPLOADS
} from './uploadActivity';

beforeEach(() => {
  resetUploadActivityForTest();
});

describe('isFileSetActive / activeUploadsOf', () => {
  it('記録が無ければ通信中ではない', () => {
    expect(isFileSetActive(1, 1_000)).toBe(false);
    expect(activeUploadsOf(1, 1_000)).toEqual([]);
  });

  it('進行中（markUploadStart のみ）は時間が経っても通信中のまま', () => {
    markUploadStart(1, 'up-a', 0, 1_000);

    expect(isFileSetActive(1, 1_000)).toBe(true);
    // 猶予（30秒）をとっくに超えても、まだ終わっていなければ通信中
    expect(isFileSetActive(1, 1_000 + UPLOAD_ACTIVE_WINDOW_MS * 10)).toBe(true);
    expect(activeUploadsOf(1, 1_000)).toEqual([{ uploadId: 'up-a', index: 0 }]);
  });

  it('終了直後は猶予（30秒）以内なら通信中、境界ちょうどでも通信中', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadEnd(1, 'up-a', 1_000);

    expect(isFileSetActive(1, 1_000 + UPLOAD_ACTIVE_WINDOW_MS)).toBe(true);
    expect(isFileSetActive(1, 1_000 + UPLOAD_ACTIVE_WINDOW_MS + 1)).toBe(false);
  });

  it('複数 uploadId のうち1つでも通信中なら束全体が通信中', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadEnd(1, 'up-a', 1_000);
    markUploadStart(1, 'up-b', 1, 1_000);

    const now = 1_000 + UPLOAD_ACTIVE_WINDOW_MS + 1;
    // up-a は猶予切れだが up-b がまだ進行中
    expect(isFileSetActive(1, now)).toBe(true);
    expect(activeUploadsOf(1, now)).toEqual([{ uploadId: 'up-b', index: 1 }]);
  });

  it('別の束の記録には影響しない', () => {
    markUploadStart(1, 'up-a', 0, 1_000);

    expect(isFileSetActive(2, 1_000)).toBe(false);
  });

  it('同じ uploadId で再度 markUploadStart すると index が更新される（送り直し）', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadEnd(1, 'up-a', 1_000);
    markUploadStart(1, 'up-a', 0, 2_000);

    expect(activeUploadsOf(1, 2_000)).toEqual([{ uploadId: 'up-a', index: 0 }]);
  });
});

describe('clearUploadRecord / clearFileSetActivity', () => {
  it('clearUploadRecord は指定した uploadId の記録だけ消す（DELETE 中断相当）', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadStart(1, 'up-b', 1, 1_000);

    clearUploadRecord(1, 'up-a');

    expect(activeUploadsOf(1, 1_000)).toEqual([{ uploadId: 'up-b', index: 1 }]);
  });

  it('clearFileSetActivity は束の記録を丸ごと消す（complete 遷移相当）', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadStart(1, 'up-b', 1, 1_000);
    markUploadStart(2, 'up-c', 0, 1_000);

    clearFileSetActivity(1);

    expect(isFileSetActive(1, 1_000)).toBe(false);
    expect(activeUploadsOf(1, 1_000)).toEqual([]);
    // 別の束は影響を受けない
    expect(isFileSetActive(2, 1_000)).toBe(true);
  });

  it('存在しない記録を消しても例外を投げない', () => {
    expect(() => clearUploadRecord(999, 'no-such-upload')).not.toThrow();
    expect(() => clearFileSetActivity(999)).not.toThrow();
  });
});

describe('古い記録の掃除（時間による上限）', () => {
  it('進行中でなく UPLOAD_RECORD_STALE_MS を超えて動きが無い記録は、次のアクセスで消える', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadEnd(1, 'up-a', 1_000);

    const justBefore = 1_000 + UPLOAD_RECORD_STALE_MS;
    const justAfter = 1_000 + UPLOAD_RECORD_STALE_MS + 1;

    // 境界ちょうどはまだ残っている（30秒の猶予は疾うに切れて非アクティブだが、記録自体はある）
    expect(activeUploadsOf(1, justBefore)).toEqual([]);
    // 掃除が走った後は isFileSetActive も false のまま・記録も無い
    expect(isFileSetActive(1, justAfter)).toBe(false);

    // 掃除後に同じ uploadId で開始すると新規記録として扱われる（index を変えて確認）
    markUploadStart(1, 'up-a', 5, justAfter);
    expect(activeUploadsOf(1, justAfter)).toEqual([{ uploadId: 'up-a', index: 5 }]);
  });

  it('掃除は「非アクティブ判定を返す」だけでなく実際に記録を破棄する（メモリを解放する）', () => {
    markUploadStart(1, 'up-a', 0, 1_000);
    markUploadEnd(1, 'up-a', 1_000);
    expect(_uploadActivitySizeForTest()).toBe(1);

    const justAfter = 1_000 + UPLOAD_RECORD_STALE_MS + 1;
    isFileSetActive(1, justAfter); // 読み取りの入口で掃除が走る

    expect(_uploadActivitySizeForTest()).toBe(0);
  });

  it('進行中（inFlight）の記録は古くても掃除されない', () => {
    markUploadStart(1, 'up-a', 0, 1_000);

    const farFuture = 1_000 + UPLOAD_RECORD_STALE_MS * 10;
    expect(isFileSetActive(1, farFuture)).toBe(true);
  });
});

describe('件数上限（MAX_TRACKED_UPLOADS）', () => {
  it('上限を超えると最も長く触れていない記録から捨てる（LRU）', () => {
    for (let i = 0; i < MAX_TRACKED_UPLOADS; i++) {
      markUploadStart(100, `up-${i}`, i, 1_000);
      markUploadEnd(100, `up-${i}`, 1_000);
    }
    // 最も古い up-0 に触れて MRU（最新）へ移す
    markUploadStart(100, 'up-0', 0, 1_000);
    markUploadEnd(100, 'up-0', 1_000);

    // 新しい記録を1つ足すと、触れていない中で最古の up-1 が捨てられ、up-0 は残る
    markUploadStart(100, 'up-new', 999, 1_000);

    const uploadIds = activeUploadsOf(100, 1_000).map((u) => u.uploadId);
    expect(uploadIds).not.toContain('up-1');
    expect(uploadIds).toContain('up-0');
    expect(uploadIds).toContain('up-new');
  });
});
