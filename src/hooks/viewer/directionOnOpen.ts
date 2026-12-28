/**
 * 責務: 作品の綴じ方向（DB > cbz）とユーザーの優先ポリシーから、開いた時に採用する
 *       表示方向と、帯で提案する方向を決める純関数
 * 利用元: useViewerOrchestrator（次コミットで配線）
 * 依存: types/viewer（ViewerDirection）
 * 注意: cbz 由来の方向は 'rtl' しか出ない（ComicInfo の Manga 属性は右綴じの表明のみ）。
 *       policy='content' は「作品の方向を機械的に優先する」設定なので、その場合は
 *       ユーザーへの提案（帯）を出さない。提案が要るのは policy='user' で、ユーザーが
 *       選んだ方向と作品の方向が食い違うときだけ。
 */
import type { ViewerDirection } from '../../types/viewer';

export type DirectionSource = 'user' | 'content';
export type ContentDirection = 'rtl' | 'ltr';

/** DB > cbz。cbz は 'rtl' しか出さない */
export function resolveContentDirection(
  db: ContentDirection | null | undefined,
  cbz: 'rtl' | null
): ContentDirection | null {
  return db ?? cbz;
}

/** 作品を開いた時（切り替わった時）の表示方向と、帯で提案する方向 */
export function decideDirectionOnOpen(input: {
  policy: DirectionSource;
  userDirection: ViewerDirection;
  contentDirection: ContentDirection | null;
}): { direction: ViewerDirection; suggestion: ContentDirection | null } {
  const { policy, userDirection, contentDirection } = input;

  if (policy === 'content' && contentDirection) {
    return { direction: contentDirection, suggestion: null };
  }

  const suggestion =
    contentDirection && contentDirection !== userDirection ? contentDirection : null;
  return { direction: userDirection, suggestion };
}
