/**
 * 責務: 作品一覧の表示設定（いま効いている値）の単一ストア。useSyncExternalStore で配信する
 * 利用元: ContentList / ContentsPage（実効値の購読）/ ContentsViewFields（編集）/ useActiveCustomView（ソース切替）
 * 依存: contentsViewLocal
 * 注意: 2026-08 の設計変更で「ドロワーは下書き→保存ボタン、保存先はサーバー既定/端末上書きの
 *       二択」という方式をやめ、常にこの端末へ即時保存する方式にした（変更したそばから
 *       localStorage へ書き、確認や保存操作を挟まない）。
 *       ただしカスタムビューを開いている間だけは例外で、実効値の出どころ（ソース）が
 *       ビューへ切り替わり localStorage へは一切書かない。ビュー選択中の変更は「未保存の差分」
 *       であって端末の好みではないため、ここで書いてしまうとビューを閉じたあとの素の /contents に
 *       ビューの見た目が残ってしまう。ビューを抜けるときは端末ローカルの値へ戻す。
 *       getSnapshot はストレージを読まずキャッシュ値を返す（毎回の localStorage 読みは禁止）。
 */
import { DEFAULT_CONTENTS_VIEW, isSameView } from './contentsView';
import { loadLocalView, saveLocalView } from './contentsViewLocal';
import type { ContentsViewSettings } from '../types/contentsView';

/** 実効値の出どころ。'local' = この端末の好み（localStorage に永続化する） / 'view' = カスタムビュー（永続化しない） */
export type ContentsViewSource = { kind: 'local' } | { kind: 'view'; value: ContentsViewSettings };

let listeners = new Set<() => void>();
let value: ContentsViewSettings = loadLocalView() ?? DEFAULT_CONTENTS_VIEW;
let source: ContentsViewSource['kind'] = 'local';

function setValue(next: ContentsViewSettings): void {
  if (isSameView(next, value)) return;
  value = next;
  for (const l of listeners) l();
}

export function subscribeContentsView(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま効いている表示設定。値が変わったときだけ参照が変わる（useSyncExternalStore のキャッシュ用） */
export function getContentsView(): ContentsViewSettings {
  return value;
}

/**
 * 実効値の出どころを切り替える。
 * 'view' は渡された値をそのまま実効値にし、以後 localStorage へ書かなくなる。
 * 'local' は端末に保存されている値（無ければ出荷時デフォルト）へ戻す。
 */
export function setContentsViewSource(next: ContentsViewSource): void {
  source = next.kind;
  setValue(next.kind === 'view' ? next.value : (loadLocalView() ?? DEFAULT_CONTENTS_VIEW));
}

/**
 * 表示設定を更新する。中身が同じなら何もしない（無駄な emit・書き込みを避ける）。
 * ソースが端末ローカルのときだけ localStorage へ即座に保存する。
 */
export function updateContentsView(patch: Partial<ContentsViewSettings>): void {
  const next = { ...value, ...patch };
  if (isSameView(next, value)) return;
  setValue(next);
  if (source === 'local') saveLocalView(value);
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetContentsViewStoreForTest(): void {
  listeners = new Set();
  source = 'local';
  value = loadLocalView() ?? DEFAULT_CONTENTS_VIEW;
}
