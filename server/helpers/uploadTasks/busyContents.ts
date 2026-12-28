import type { PrismaClient } from '../prismaClient';

/**
 * 「アップロード中・finalize 中の作品」の判定。
 *
 * 読み取り API を 409 で止めるガード（middleware/contentBusyGuard.ts）が毎リクエスト呼ぶので、
 * 進行中の contentId → 段階の Map をモジュールレベルにキャッシュする（ページ画像のホットパスで
 * クエリを増やさない）。server-performance 規約の 3 点セット:
 *   ① 無効化: UploadTask を書き換える全経路で invalidateBusyContents()（復元は afterRestore.ts）
 *   ② 上限: 進行中のタスクだけの集合なので件数は自然に小さい
 *   ③ テスト専用: resetBusyContentsForTest()
 *
 * 判定:
 *   - create は queued / uploading / paused / finalizing が処理中（作品がまだ未完成）
 *   - edit は finalizing のときだけ処理中（アップロード中は既存の作品が読める）
 *   - contentId が null の行は結べないので無視
 */

const ACTIVE_STATUSES = ['queued', 'uploading', 'paused', 'finalizing'];

/** 処理中の段階。uploading = ファイル転送中（待ち・一時停止含む）/ finalizing = 取り込み処理中 */
export type UploadPhase = 'uploading' | 'finalizing';

export function uploadPhaseOf(task: { mode: string; status: string }): UploadPhase | null {
  if (task.status === 'finalizing' && (task.mode === 'create' || task.mode === 'edit')) {
    return 'finalizing';
  }
  if (task.mode === 'create' && ACTIVE_STATUSES.includes(task.status)) return 'uploading';
  return null;
}

type PhaseMap = Map<number, UploadPhase>;

let cache: PhaseMap | null = null;
let loading: Promise<PhaseMap> | null = null;
/** invalidate のたびに進める。読み込み中に無効化されたら、その結果はキャッシュへ入れない */
let generation = 0;

async function loadPhaseMap(db: PrismaClient): Promise<PhaseMap> {
  const rows = await db.uploadTask.findMany({
    where: { status: { in: ACTIVE_STATUSES }, contentId: { not: null } },
    select: { mode: true, status: true, contentId: true }
  });
  const map: PhaseMap = new Map();
  for (const r of rows) {
    const phase = uploadPhaseOf(r);
    if (r.contentId === null || phase === null) continue;
    // 複数行があれば finalizing を優先する
    if (phase === 'finalizing' || !map.has(r.contentId)) map.set(r.contentId, phase);
  }
  return map;
}

/** 作品の処理段階。処理中でなければ null */
export async function getUploadPhase(
  db: PrismaClient,
  contentId: number
): Promise<UploadPhase | null> {
  if (cache) return cache.get(contentId) ?? null;
  if (!loading) {
    const started = generation;
    const p: Promise<PhaseMap> = loadPhaseMap(db)
      .then((map) => {
        if (started === generation) cache = map;
        return map;
      })
      .finally(() => {
        if (loading === p) loading = null;
      });
    loading = p;
  }
  return (await loading).get(contentId) ?? null;
}

/** UploadTask を書き換えたら呼ぶ（作成・状態遷移・削除・contentId の結び・DB 復元） */
export function invalidateBusyContents(): void {
  generation += 1;
  cache = null;
  loading = null;
}

export function resetBusyContentsForTest(): void {
  invalidateBusyContents();
}
