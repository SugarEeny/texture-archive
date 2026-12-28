/**
 * `POST /api/inbox/attach` の応答型。
 *
 * **Prisma も他の server モジュールも import しない純粋な型ファイル。** フロント
 * （`src/services/api/inboxApi.ts`）がここを `import type` で参照する — 境界を跨ぐ型は
 * 写さず import する規約（`src/types/backgroundTasks.ts` と同じ。写すと片方だけ増やしても
 * 両側の型検査が通り、実機だけが落ちる）。server 側の import が混ざるとフロントの tsc が
 * Prisma client の型グラフまで引き込むので、この制約を守ること。
 */

/**
 * 採録の購入を作品の価格記録に結び付けた結果。**金額は書かない** —— 作品の支出を作るのは
 * フォームだけで、ここは「人がこの購入を取り込んだ」という印（ポインタ）を張るだけ。
 */
export type PurchaseLinkOutcome =
  /** 印を張った。以後この購入は「取り込み済み」として扱われる */
  | 'linked'
  /** 人が取り込みを選ばなかった（`recordPurchase` が false / 未指定） */
  | 'skipped'
  /** 採録にそもそも購入が無い */
  | 'none'
  /**
   * 取り込むと言われたが、指し先の価格記録を決められなかった。
   * 作品に paid が無い（人が金額欄を空にした）か、2件以上あって特定できない場合で、
   * **何も書かない**（推測でポインタを張ると、後からどの購入がどの支出か分からなくなる）
   */
  | 'unresolved';

export type AttachContentResult = {
  contentId: number;
  platformId: number;
  externalId: string;
  /** 採録元の URL を新しく入れたか（既に入っていた / 採録が無い場合は false） */
  urlFilled: boolean;
  /** 採録の購入を作品の価格記録へ結び付けた結果 */
  purchase: PurchaseLinkOutcome;
};
