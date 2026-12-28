/**
 * 採録の削除の応答と上限。**Prisma に依存しない中立ファイル**で、サーバのルートと
 * フロントの API クライアントが同じ型を import する（`collectedDtoTypes.ts` /
 * `attachTypes.ts` と同じ立ち位置）。
 *
 * 境界を跨ぐ型を写すと、片方だけ増やしても型検査を通ってしまい実機で落ちる
 * （`docs/lessons.md`）。上限も同じ理由でここに置く — フロントは ids をこの数で
 * 割って投げるので、サーバだけ変えると「400 になるまで気付かない」状態になる。
 */

/** `DELETE /inbox/collected/:id` と `POST /inbox/collected/batch-delete` の応答 */
export interface CollectedDeleteResult {
  /** 実際に消えた行数。一括では要求した id 数と一致しないことがある（既に無い id は無視） */
  deleted: number;
}

/**
 * `POST /inbox/collected/batch-delete/preview` の応答（確認ダイアログの内訳）。
 *
 * **金額そのものは返さない。** 採録の購入 3 列は `money:read` の枠で、一覧・単品の
 * 応答にも入れていない（`server/routes/inbox.test.ts` が機械強制）。ここで返すのは
 * 「買った事実を持つ行が何件あるか」という件数だけ。
 */
export interface CollectedDeletePreview {
  /** まだ存在する行数。他で消された分は落ちるので、ダイアログの「N 件」が嘘にならない */
  total: number;
  /** そのうち作品に紐付いている件数 */
  linked: number;
  /** そのうち買った事実を持つ件数 */
  purchased: number;
}

/**
 * 1 回の一括削除で受け付ける id の上限。超えたら 400。
 * フロントはこの数で分割して複数回投げ、`deleted` を合算する。
 */
export const COLLECTED_DELETE_LIMITS = {
  maxIds: 500
} as const;
