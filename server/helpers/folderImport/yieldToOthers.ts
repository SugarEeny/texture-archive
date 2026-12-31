/**
 * ほかの要求に順番を譲る。
 *
 * DB の読み書き（better-sqlite3）は同期なので、await を挟んで続けてもイベントループは回らない。
 * まとまった件数を続けて処理するときに挟まないと、終わるまでサーバー全体が応答しなくなる。
 */
export const yieldToOthers = () => new Promise<void>((resolve) => setImmediate(resolve));
