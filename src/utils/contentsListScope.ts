/**
 * 作品一覧の UI（検索欄・統合ドロワー・ContentList）を共有するページの種別。
 *
 * ゴミ箱は作品一覧と同じ一覧 UI を使うが、カードの操作（クリック・メニュー）と
 * 一括アクションだけが違う。その出し分けをどこからでも引けるようにするための識別子。
 *
 * **ページ側の Context ではなく pathname から導出する**のは、統合ドロワーが
 * `ContentsControlButton` から `createPortal(document.body)` で出ており、
 * ページのサブツリーではなく AppLayout のヘッダー配下にいるため。
 */
export type ContentsListScope = 'contents' | 'trash';

const SCOPE_BY_PATH: Record<string, ContentsListScope> = {
  '/contents': 'contents',
  '/trash': 'trash'
};

/**
 * 一覧 UI を出すページかを判定し、その種別を返す。一覧ページでなければ null。
 *
 * 完全一致で引く（前方一致にしない）。`/contents/1`（作品詳細）まで一覧扱いになると
 * ヘッダーが詳細ページで一覧の検索欄に化ける。
 */
export function resolveContentsListScope(pathname: string): ContentsListScope | null {
  // 末尾スラッシュは同一視する（/contents/ と /contents）
  const normalized =
    pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return SCOPE_BY_PATH[normalized] ?? null;
}
