// 採録の削除まわりの純関数。API 呼び出しは持たない（`src/services/api/inboxApi.ts` 側）。
//
// 型は境界の中立側（サーバの Prisma 非依存な型ファイル）から取る。`collectedFacts.ts` と
// 同じ理由に加えて、**API クライアントが本ファイルの `chunkIds` を値 import している**ため、
// ここから `services/api/inboxApi` の型を取ると相互参照になる（`import type` は消えるので
// 実行時の循環にはならないが、依存の向きを一方向に保っておく）。

import type {
  CollectedCounts,
  CollectedItem
} from '../../../server/helpers/inbox/collectedDtoTypes';

/** 確認ダイアログの表示用に組んだ文面。見出し・本文（複数行）・警告枠（無ければ null） */
export interface CollectedDeleteMessage {
  heading: string;
  body: string[];
  warning: string[] | null;
}

export type CollectedDeleteTarget =
  | {
      kind: 'single';
      title: string;
      keyLabel: string;
      /**
       * 買った事実。`imported` は**その購入が作品の価格記録として取り込み済みか**で、
       * 「取り込み済み」の印（`CollectedMetadata.priceRecordId`）が実際に付いている行だけで
       * 印の話をするために要る（未取り込みの購入で「印も消えます」と言うのは嘘になる）
       */
      purchase: { purchasedAt: string; amount: string; imported: boolean } | null;
      /** `/resolved` が未取得 or 取得失敗。true のときは purchase の有無を信用せず安全側に倒す */
      purchaseUnknown: boolean;
    }
  | {
      kind: 'bulk';
      count: number;
      /** 下見（`previewCollectedDelete`）取得中は null */
      breakdown: { linked: number; purchased: number } | null;
    };

/**
 * 削除した行のぶんだけ 4 択バッジの内訳を減らす。
 *
 * 一覧に出ている行は必ず現在の母集団（platform + q で決まる。linked/broken の絞り込みは
 * 無視される）に入っているので、除外を心配せず厳密に引ける。0 を下回らせない
 * （他の操作と競合して既に減っている場合の保険）。
 */
export function subtractCollectedCounts(
  counts: CollectedCounts,
  removed: CollectedItem[]
): CollectedCounts {
  let { all, unlinked, linked, broken } = counts;
  for (const item of removed) {
    all -= 1;
    if (item.linkedContent !== null) linked -= 1;
    else unlinked -= 1;
    if (item.missing.length > 0) broken -= 1;
  }
  return {
    all: Math.max(0, all),
    unlinked: Math.max(0, unlinked),
    linked: Math.max(0, linked),
    broken: Math.max(0, broken)
  };
}

/** ids を上限ごとに割る。空配列なら空配列（無駄なリクエストを送らない） */
export function chunkIds(ids: number[], size: number): number[][] {
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

/** 「戻ってきます」の注記。紐付け・購入のどちらも無い（安全な）ときだけ出す */
const RECOLLECT_NOTE_SINGLE = '拡張が同じ商品ページをまた採録すると、この行は戻ってきます。';
const RECOLLECT_NOTE_BULK = '拡張が同じ商品ページをまた採録すると、これらの行は戻ってきます。';

function buildSingleMessage(
  target: Extract<CollectedDeleteTarget, { kind: 'single' }>
): CollectedDeleteMessage {
  const { title, keyLabel, purchase, purchaseUnknown } = target;
  const body = [`「${title}」を削除します。`];
  const keyLine = `作品側の鍵（${keyLabel}）と価格記録は消えません。`;

  if (purchaseUnknown) {
    return {
      heading: '採録を削除しますか？',
      body,
      warning: ['買った事実や「取り込み済み」の印があれば一緒に消えます。', keyLine]
    };
  }

  // **警告は「実際に失われるものがある」ときだけ出す。**
  // 失われるのは買った事実で、「取り込み済み」の印はそれが作品へ取り込まれている行にしか
  // 付いていない。作品に紐付いているだけ（購入なし）の採録は消しても作品側は何も変わらないので、
  // 警告は出さずに「また採録すると戻ってくる」だけ伝える
  if (purchase !== null) {
    const firstLine = purchase.imported
      ? `買った事実（${purchase.purchasedAt} · ${purchase.amount}）と「取り込み済み」の印も一緒に消えます。`
      : `買った事実（${purchase.purchasedAt} · ${purchase.amount}）も一緒に消えます（まだ作品へ取り込んでいません）。`;
    return {
      heading: '採録を削除しますか？',
      body,
      warning: [firstLine, keyLine]
    };
  }

  return {
    heading: '採録を削除しますか？',
    body: [...body, RECOLLECT_NOTE_SINGLE],
    warning: null
  };
}

function buildBulkMessage(
  target: Extract<CollectedDeleteTarget, { kind: 'bulk' }>
): CollectedDeleteMessage {
  const { count, breakdown } = target;
  const heading = `${count} 件の採録を削除しますか？`;
  const body = [`選択した ${count} 件を削除します。`];

  if (breakdown === null) {
    return { heading, body, warning: null };
  }

  const { linked, purchased } = breakdown;
  if (linked === 0 && purchased === 0) {
    return { heading, body: [...body, RECOLLECT_NOTE_BULK], warning: null };
  }

  // 0 件の種別は並べない（「購入あり 0 件 を含みます」は日本語として読めない）。
  // 2 行目も、買った事実が1件も無いなら金額の話をしない
  const parts: string[] = [];
  if (linked > 0) parts.push(`紐付け済み ${linked} 件`);
  if (purchased > 0) parts.push(`購入あり ${purchased} 件`);

  return {
    heading,
    body,
    warning: [
      `${parts.join(' · ')} を含みます。`,
      purchased > 0
        ? '買った事実と「取り込み済み」の印も一緒に消えます（作品側の鍵と価格記録は残ります）。'
        : '「取り込み済み」の印も一緒に消えます（作品側の鍵は残ります）。'
    ]
  };
}

/** 確認ダイアログの文面（見出し・本文・警告）を組む */
export function buildCollectedDeleteMessage(target: CollectedDeleteTarget): CollectedDeleteMessage {
  return target.kind === 'single' ? buildSingleMessage(target) : buildBulkMessage(target);
}
