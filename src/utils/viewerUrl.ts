export interface ViewerUrlOptions {
  page?: number;
  file?: number;
  /** 再生位置（ミリ秒） */
  t?: number;
  /** 文章ビューアーの読書位置（グローバル文字オフセット）。page（1始まりページ）とは意味が異なる */
  pos?: number;
  /** 先頭から再生 */
  restart?: boolean;
  /**
   * プログレスバー長押し等、ユーザーが今まさに指定した位置であることを示す。
   * サーバキャッシュ／最後に読んだ位置由来の遷移では付けないこと
   * （再生中の同一トラックガードをバイパスして強制的に t の位置へ反映させるため）。
   */
  seek?: boolean;
}

/** ビューアールート（/contents/:id/view）の絶対URLを生成する */
export function buildViewerUrl(contentId: number | string, opts: ViewerUrlOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.file != null) params.set('file', String(opts.file));
  if (opts.page != null) params.set('page', String(opts.page));
  if (opts.pos != null) params.set('pos', String(opts.pos));
  if (opts.t != null) params.set('t', String(opts.t));
  if (opts.restart) params.set('restart', '1');
  if (opts.seek) params.set('seek', '1');
  const qs = params.toString();
  return `/contents/${contentId}/view${qs ? `?${qs}` : ''}`;
}
