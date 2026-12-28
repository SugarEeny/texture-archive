import { useLocation } from 'react-router-dom';
import { resolveContentsListScope, type ContentsListScope } from '../utils/contentsListScope';

/**
 * いま開いている一覧ページの種別（作品一覧 / ゴミ箱）。一覧ページでなければ null。
 *
 * 判定の実体は `resolveContentsListScope`（純粋関数）。ここは pathname を渡すだけの薄い層。
 */
export function useContentsListScope(): ContentsListScope | null {
  const { pathname } = useLocation();
  return resolveContentsListScope(pathname);
}
