/**
 * 束（`CollectedFileSet`）ごとの「今まさに通信しているか」をメモリ上だけで覚える。
 *
 * ## なぜ DB に持たないか
 * これは画面のスピナー用の一時的な信号で、**サーバー再起動で消えてよい**（ユーザー合意済み）。
 * DB へ書くと束の行（`CollectedFileSet`）を通信のたびに UPDATE することになり、
 * 「取り込み済みの行が実体を持たない」という C7 の不変条件とも噛み合わない。
 *
 * ## 「通信中」の定義
 * 進行中のリクエストがある（`inFlight`）、または最後の通信（開始 or 終了）から
 * `UPLOAD_ACTIVE_WINDOW_MS` 以内。後者を足しているのは、チャンク間の一瞬の空白や
 * サーバー内部の遅延で「送っているのにスピナーが点滅する」のを避けるため。
 *
 * ## モジュールレベルキャッシュの3点セット（.claude/rules/server-performance.md）
 * ①無効化戦略: 時刻は全関数に注入できる（テストで固定できる）。レコードは
 *   `UPLOAD_RECORD_STALE_MS` 以上「進行中でなく」動きが無ければ次のアクセス時に掃除される
 *   （ブラウザを閉じた・回線が切れた等で `markUploadEnd` / DELETE が来なかった記録の後始末）
 * ②上限: 件数上限 `MAX_TRACKED_UPLOADS`。超えたら最も長く触れていない記録から捨てる
 *   （LRU: 参照のたびに Map の末尾へ付け替え、挿入時に先頭＝最古を evict）
 * ③テスト専用 `resetUploadActivityForTest()` を export
 */

/** 「通信中」とみなす、最後の通信からの猶予（この間はリクエストが無くても通信中扱い） */
export const UPLOAD_ACTIVE_WINDOW_MS = 30_000;

/** 記録を丸ごと捨てるまでの無活動時間（`UPLOAD_ACTIVE_WINDOW_MS` よりずっと長い安全弁） */
export const UPLOAD_RECORD_STALE_MS = 60 * 60_000;

/** 同時に覚えておく記録（uploadId 単位）の上限 */
export const MAX_TRACKED_UPLOADS = 500;

interface UploadRecord {
  setId: number;
  uploadId: string;
  index: number;
  inFlight: boolean;
  lastActivityAt: number;
}

/** key = `${setId}:${uploadId}`。Map の挿入順を LRU の新旧順として使う */
const records = new Map<string, UploadRecord>();
/** setId → その束に属する記録の key 集合（`isFileSetActive` 等を全件走査せずに引くため） */
const keysBySet = new Map<number, Set<string>>();

function keyOf(setId: number, uploadId: string): string {
  return `${setId}:${uploadId}`;
}

/** LRU: 触れた記録を Map の末尾（＝最新）へ移す */
function touch(key: string, rec: UploadRecord): void {
  records.delete(key);
  records.set(key, rec);
}

function removeRecord(key: string): void {
  const rec = records.get(key);
  if (!rec) return;
  records.delete(key);
  const set = keysBySet.get(rec.setId);
  if (!set) return;
  set.delete(key);
  if (set.size === 0) keysBySet.delete(rec.setId);
}

/** 進行中でなく長時間動きが無い記録を掃除する（読み書きの入口で毎回呼ぶ。件数は上限内なのでコストは小さい） */
function sweepStale(now: number): void {
  for (const [key, rec] of records) {
    if (!rec.inFlight && now - rec.lastActivityAt > UPLOAD_RECORD_STALE_MS) {
      removeRecord(key);
    }
  }
}

/** 件数上限を超えていたら、最も長く触れていない記録から捨てる */
function evictIfNeeded(): void {
  while (records.size > MAX_TRACKED_UPLOADS) {
    const oldestKey = records.keys().next().value;
    if (oldestKey === undefined) break;
    removeRecord(oldestKey);
  }
}

/** リクエストが tusd へ向けて動き出した（POST 作成 / PATCH 送信）ことを記録する */
export function markUploadStart(
  setId: number,
  uploadId: string,
  index: number,
  now: number = Date.now()
): void {
  sweepStale(now);
  const key = keyOf(setId, uploadId);
  const existing = records.get(key);
  if (existing) {
    existing.inFlight = true;
    existing.lastActivityAt = now;
    existing.index = index;
    touch(key, existing);
    return;
  }
  const rec: UploadRecord = { setId, uploadId, index, inFlight: true, lastActivityAt: now };
  records.set(key, rec);
  let set = keysBySet.get(setId);
  if (!set) {
    set = new Set();
    keysBySet.set(setId, set);
  }
  set.add(key);
  evictIfNeeded();
}

/** リクエストが終わった（成功・失敗・切断のいずれでもよい）ことを記録する */
export function markUploadEnd(setId: number, uploadId: string, now: number = Date.now()): void {
  sweepStale(now);
  const key = keyOf(setId, uploadId);
  const rec = records.get(key);
  if (!rec) return; // 既に掃除済み等。何もしない
  rec.inFlight = false;
  rec.lastActivityAt = now;
  touch(key, rec);
}

/** DELETE（中断）等で、特定の uploadId の記録を即座に消す */
export function clearUploadRecord(setId: number, uploadId: string): void {
  removeRecord(keyOf(setId, uploadId));
}

/** 束が complete になった等、以後この束の記録が要らなくなった時に丸ごと消す */
export function clearFileSetActivity(setId: number): void {
  const keys = keysBySet.get(setId);
  if (!keys) return;
  for (const key of [...keys]) removeRecord(key);
}

/** その束が「通信中」か（進行中のリクエストがある、または直近 `UPLOAD_ACTIVE_WINDOW_MS` 以内に動きがあった） */
export function isFileSetActive(setId: number, now: number = Date.now()): boolean {
  sweepStale(now);
  const keys = keysBySet.get(setId);
  if (!keys) return false;
  for (const key of keys) {
    const rec = records.get(key);
    if (rec && (rec.inFlight || now - rec.lastActivityAt <= UPLOAD_ACTIVE_WINDOW_MS)) return true;
  }
  return false;
}

/** 「通信中」とみなせる uploadId/index の一覧（S2 が進み具合を出すのに使う） */
export function activeUploadsOf(
  setId: number,
  now: number = Date.now()
): { uploadId: string; index: number }[] {
  sweepStale(now);
  const keys = keysBySet.get(setId);
  if (!keys) return [];
  const result: { uploadId: string; index: number }[] = [];
  for (const key of keys) {
    const rec = records.get(key);
    if (rec && (rec.inFlight || now - rec.lastActivityAt <= UPLOAD_ACTIVE_WINDOW_MS)) {
      result.push({ uploadId: rec.uploadId, index: rec.index });
    }
  }
  return result;
}

/** テスト専用: 記録を全て消す */
export function resetUploadActivityForTest(): void {
  records.clear();
  keysBySet.clear();
}

/** テスト専用: 記録の現在件数（掃除・LRU 退避が実際にメモリを解放しているかの確認用） */
export function _uploadActivitySizeForTest(): number {
  return records.size;
}
