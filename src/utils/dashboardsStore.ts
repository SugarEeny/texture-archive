/**
 * 責務: ダッシュボード一覧（自分の全件 + 他人の公開全件）の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: サイドバーのダッシュボード一覧 / ダッシュボードページ（保存後のメタ反映）
 * 依存: api.getDashboards ほか / logger
 * 注意: サイドバーとページは props を渡せない関係なのでモジュールストアにしている（customViewsStore と同型）。
 *       取得は in-flight Promise を共有し、reject した Promise は残さない（次回参照で取り直す）。
 *       更新系は楽観更新（先に画面へ反映 → 通信 → 失敗したら巻き戻す）。失敗は例外を投げず
 *       logger.error + 巻き戻しで表現する（見た目が戻ることでユーザーに伝わる）。作成だけは
 *       id がサーバー採番で楽観挿入できないため、呼び出し側へ例外を投げる。
 *       getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得、[] = 0件）。
 *       **一覧には他人の公開ダッシュボード（isOwner: false）が混ざる**。並び替え・削除は自分のものにしか
 *       適用しないため、reorder は ids に無いものを元の相対順で末尾へ残す。
 */
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../services/api';
import { logger } from './logger';
import type { DashboardInput, DashboardMetaPatch } from '../services/api/dashboardApi';
import type { DashboardDetail, DashboardSummary } from '../types/dashboard';

let listeners = new Set<() => void>();
let value: DashboardSummary[] | null = null;
let inflight: Promise<void> | null = null;
let loadFailed = false;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeDashboards(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している一覧。null は「まだ取得していない」（0件と区別する） */
export function getDashboardsSnapshot(): DashboardSummary[] | null {
  return value;
}

/**
 * 直近の取得が失敗したままか。**「まだ取得していない（null）」と区別するために要る** —
 * `/` の行き先解決は一覧が揃うまで待つので、これが無いと通信が落ちた時に入口が
 * 永久スピナーになる（失敗しても value は null のままで、再取得も走らない）。
 */
export function getDashboardsLoadFailed(): boolean {
  return loadFailed;
}

/** 一覧を取得する。取得済み or 進行中なら通信しない */
export function ensureDashboardsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  loadFailed = false;
  const p = api
    .getDashboards()
    .then((list) => {
      value = list;
      emit();
    })
    .catch((e) => {
      // value は null のままにする（次回参照でもう一度取りに行かせる）。
      // ただし失敗したことは通知する — 待っている側が待ち続けないようにするため。
      // value が変わらないので useDashboards の再取得 effect は再実行されない（ループしない）
      loadFailed = true;
      logger.error('dashboardsStore', 'ダッシュボード一覧の取得に失敗しました', e);
      emit();
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * ダッシュボード一覧を購読する。null は未取得（0件と区別する）。
 * 未取得なら取得を促すので、呼び出し側で ensureDashboardsLoaded を呼ぶ必要はない。
 *
 * 依存を dashboards にしているのは、表示中に invalidateDashboards()（ユーザー切替）が来たときも
 * 取り直させるため。取得に失敗しても null のまま = 依存が変わらないので再実行ループにはならない。
 */
export function useDashboards(): DashboardSummary[] | null {
  const dashboards = useSyncExternalStore(subscribeDashboards, getDashboardsSnapshot);

  useEffect(() => {
    if (dashboards === null) void ensureDashboardsLoaded();
  }, [dashboards]);

  return dashboards;
}

/**
 * 直近の取得が失敗したままかを購読する。**待たせる側だけが使う**
 * （取得できなかったときに何を出すかは呼び出し側の判断）。
 */
export function useDashboardsLoadFailed(): boolean {
  return useSyncExternalStore(subscribeDashboards, getDashboardsLoadFailed);
}

/**
 * ダッシュボードを作る。**ここだけ楽観挿入しない** — id がサーバー採番なので、
 * 仮 id で先に挿すと直後の遷移が存在しないダッシュボードを指してしまう。
 * 失敗は呼び出し側へ投げる（遷移を止めさせるため）。
 */
export async function createDashboard(input: DashboardInput): Promise<DashboardDetail> {
  const created = await api.createDashboard(input);
  if (value !== null) {
    // body を落として一覧用のメタだけにする（一覧は body を持たない）
    const { body: _body, ...summary } = created;
    value = [...value, summary];
    emit();
  }
  return created;
}

/** 該当行だけを差し替えた新しい配列を返す */
function withReplaced(list: DashboardSummary[], next: DashboardSummary): DashboardSummary[] {
  return list.map((d) => (d.id === next.id ? next : d));
}

/**
 * 名前 / アイコン / 公開フラグ等のメタを部分更新する。楽観更新（先に反映 → PATCH → 失敗で巻き戻す）。
 *
 * **巻き戻しはスナップショットの差し戻しでなく「その行だけの逆適用」にする**（contentListsStore と同じ理由）。
 * 通信を待っている間に別の行が変わっていても、失敗した行以外を巻き込まないため。
 */
export async function patchDashboardMeta(id: string, patch: DashboardMetaPatch): Promise<void> {
  const current = value;
  const previous = current?.find((d) => d.id === id);
  if (!current || !previous) return;

  value = withReplaced(current, { ...previous, ...patch });
  emit();
  try {
    // サーバーが正規化したメタ（updatedAt 等）で確定させる
    applySummary(await api.patchDashboard(id, patch));
  } catch (e) {
    logger.error('dashboardsStore', 'ダッシュボードの更新に失敗しました', e);
    if (value !== null) {
      value = withReplaced(value, previous);
      emit();
    }
  }
}

/**
 * ダッシュボードを削除する。楽観更新（先に消す → DELETE → 失敗したら元の位置へ戻す）。
 * 他人の公開ダッシュボードは対象外（サーバーも拒否するが、UI 上で一瞬消えるのを避ける）。
 */
export async function removeDashboard(id: string): Promise<void> {
  const current = value;
  const index = current?.findIndex((d) => d.id === id) ?? -1;
  if (!current || index < 0 || !current[index].isOwner) return;

  const removed = current[index];
  value = current.filter((d) => d.id !== id);
  emit();
  try {
    await api.deleteDashboard(id);
  } catch (e) {
    logger.error('dashboardsStore', 'ダッシュボードの削除に失敗しました', e);
    if (value !== null) {
      // 末尾ではなく元の位置へ挿し直す（並び順がユーザーの管理下にあるため）
      const restored = [...value];
      restored.splice(Math.min(index, restored.length), 0, removed);
      value = restored;
      emit();
    }
  }
}

/** 並び順の指定（ID と、その位置に対応する sortOrder） */
type OrderEntry = { id: string; sortOrder: number };

/**
 * entries の順に並べ替え、sortOrder も entries の値へ揃えた配列を返す。
 * entries に無いもの（他人の公開ダッシュボード等）は元の相対順のまま末尾へ残す。
 */
function withOrder(list: DashboardSummary[], entries: readonly OrderEntry[]): DashboardSummary[] {
  const byId = new Map(list.map((d) => [d.id, d]));
  const ordered: DashboardSummary[] = [];
  for (const entry of entries) {
    const found = byId.get(entry.id);
    if (!found) continue;
    ordered.push({ ...found, sortOrder: entry.sortOrder });
    byId.delete(entry.id);
  }
  return [...ordered, ...list.filter((d) => byId.has(d.id))];
}

/**
 * 自分のダッシュボードの並び順を変える。楽観更新（先に並べ替え → PUT → 失敗したら元の並びへ戻す）。
 *
 * 一覧には他人の公開ダッシュボードが混ざるので、**ids は自分のものだけに絞ってから**送る。
 * sortOrder を配列位置で振り直すのは PUT /order のサーバー側採番と同じ規則にするため。
 * 巻き戻しは「更新前の並びへ戻す」形にして、待っている間に入ったメタ更新は保持する。
 */
export async function reorderDashboards(ids: string[]): Promise<void> {
  const current = value;
  if (!current) return;

  // per-item find だと O(n×m) になる（js-index-maps 規約）。同ファイルの withOrder と揃える
  const byId = new Map(current.map((d) => [d.id, d]));
  const ownIds = ids.filter((id) => byId.get(id)?.isOwner);
  if (ownIds.length === 0) return;

  const previousOrder = current.map((d) => ({ id: d.id, sortOrder: d.sortOrder }));
  value = withOrder(
    current,
    ownIds.map((id, index) => ({ id, sortOrder: index }))
  );
  emit();
  try {
    await api.reorderDashboards(ownIds);
  } catch (e) {
    logger.error('dashboardsStore', 'ダッシュボードの並び替えに失敗しました', e);
    if (value !== null) {
      value = withOrder(value, previousOrder);
      emit();
    }
  }
}

/**
 * PUT（本体保存）後にサーバーが返した最新メタを一覧へ反映する同期関数。通信はしない。
 * 一覧に無い ID は末尾へ足す（サイドバーより先にページ側で作られた場合に取りこぼさない）。
 */
export function applySummary(summary: DashboardSummary): void {
  if (value === null) return;
  const index = value.findIndex((d) => d.id === summary.id);
  value = index < 0 ? [...value, summary] : value.map((d) => (d.id === summary.id ? summary : d));
  emit();
}

/**
 * 読み込み済みの一覧を捨てて次回参照時に取り直させる。
 * ユーザー個人のデータ + 他人の公開範囲に依存するため、ユーザー切替時（login / logout）に必ず呼ぶ
 * （userScopedCaches 経由）。
 */
export function invalidateDashboards(): void {
  value = null;
  inflight = null;
  loadFailed = false;
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetDashboardsStoreForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
  loadFailed = false;
}
