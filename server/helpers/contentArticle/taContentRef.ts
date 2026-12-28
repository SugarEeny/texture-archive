/**
 * 記事 Markdown の作品内参照 URL の組み立て（サーバー側）。
 *
 * 書式はフロントの `src/utils/markdown/taRef.ts`（`parseTaRef` / `formatTaRef`）と**完全一致**
 * でなければならない（描画側はそれ以外を読まない）。サーバーの tsconfig は `src` を引き込めない
 * ので import せず写してある。食い違いは `taContentRef.test.ts` が `parseTaRef` との往復で捕まえる。
 *
 * - page は 1 始まり（配信 API に合わせる）、file は 0 始まり（作品の fileIndex）
 * - `contentId` を付けると同じ家族（本体とバリアント）の別の作品を指す
 */
export type TaRefTarget = { kind: 'page'; page: number } | { kind: 'file'; fileIndex: number };

export function buildTaRefUrl(target: TaRefTarget, contentId?: number): string {
  const inner = target.kind === 'page' ? `page/${target.page}` : `file/${target.fileIndex}`;
  return contentId === undefined ? `ta:${inner}` : `ta:content/${contentId}/${inner}`;
}
