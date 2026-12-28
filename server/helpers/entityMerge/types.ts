/**
 * クリエイター・出版社（サークル）・シリーズの「統合」で使う共有の型。
 *
 * この 3 種は別々のテーブルだが、統合の形（下見と実行が同じ計算を共有する・
 * fromId を toId へ寄せて from を消す・名前をどちらに残すか選べる）は共通なので、
 * ここに型を集約し `mergePlan.ts`（純粋関数）と、後続の `applyMerge.ts` / ルータ
 * （DB を触る側・C8〜C9）の両方から参照する。
 */

/** 統合対象の種別。シリーズは画面上「タイトル」と呼ぶが、内部の呼称は series で統一する */
export type EntityMergeKind = 'creator' | 'publisher' | 'series' | 'platform';

/** 名前をどちらに残すか。同名同士の統合（同名別人の統合）ではどちらを渡しても無視される */
export type EntityMergeKeepName = 'to' | 'from';

/** POST /merge・/merge/preview の body（zod .strict() で受ける想定・C9） */
export interface EntityMergeInput {
  fromId: number;
  toId: number;
  keepName: EntityMergeKeepName;
}

/**
 * 統合対象1件のスナップショット。DB から読んだ値をそのまま渡す想定（C8 の load が作る）。
 * distinguishingText は Creator だけが持つ属性なので、Publisher/Series は常に null にする。
 */
export interface EntityMergeSide {
  id: number;
  name: string;
  distinguishingText: string | null;
}

/**
 * 統合で移動・消滅する件数。種別ごとに持つ項目が違うため、無い項目は省略する
 * （Publisher に plans は無い / Series に links・plans は無い）。計画 D7 の counts 定義。
 */
export interface EntityMergeCounts {
  /** 参照を付け替える作品数（Creator=ContentCreatorAssignment 等 / Publisher=ContentPurchase / Series=Content） */
  contents: number;
  /** お気に入り（UserFavorite*）。重複分は付け替えずに捨てるため「移った」件数ではなく元の件数。Platform には無いので省略 */
  favorites?: number;
  /** 外部リンク。Creator/Publisher のみ */
  links?: number;
  /** 定期購読プラン。Creator のみ */
  plans?: number;
  /** 付け替える契約（SubscriptionContract）の件数。Platform のみ */
  contracts?: number;
  /** 付け替えるドメイン（PlatformDomain）の件数。Platform のみ */
  domains?: number;
  /** 付け替える採録系の受け皿（Collected*）の行数。Platform のみ */
  inboxRows?: number;
  /** 同じ鍵が両側にあり、重複して捨てる採録系の受け皿の行数。Platform のみ */
  inboxDropped?: number;
  /** from が持っていた別名の件数（正の名前と重複して捨てる分も含む・移動前の生数） */
  aliases: number;
}

/**
 * 下見・実行 API のレスポンス本体（計画 D7）。`planMerge`（C8/C9 が実装）が
 * `resolveMergeNaming` の結果と DB から数えた counts を組み合わせて作る。
 * 下見も実行もこの形を返す（実行後に差分が出ないことを保証する = 下見 = 実行）。
 */
export interface EntityMergePreview {
  from: EntityMergeSide;
  to: EntityMergeSide;
  finalName: string;
  /** 消える側の名前を to の別名として残す場合のみ 1 件。同名同士なら空配列 */
  newAliases: string[];
  counts: EntityMergeCounts;
}
