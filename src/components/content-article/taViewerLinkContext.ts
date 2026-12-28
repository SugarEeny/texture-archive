import { createContext } from 'react';

/**
 * true の間、本文の `ta:` 参照（画像・動画・音声・リンク）が作品のビューアーへのリンクになる。
 * 記事ビューアーだけが true にする。既定 false = 編集プレビュー・作品詳細の紹介文・採録プレビューは
 * 今のまま（ビューアーへ飛ばない。Router の外でも描ける）
 */
export const TaViewerLinkContext = createContext(false);
