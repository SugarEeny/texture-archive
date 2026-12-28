/** /contents/:id/view（ビューアー）ルートなら作品 id を返す。それ以外は null */
export function viewerContentId(pathname: string): number | null {
  const m = /^\/contents\/(\d+)\/view\/?$/.exec(pathname);
  return m ? Number(m[1]) : null;
}

/** /contents/:id/view（ビューアー）ルートか判定する */
export function isViewerPath(pathname: string): boolean {
  return viewerContentId(pathname) !== null;
}
