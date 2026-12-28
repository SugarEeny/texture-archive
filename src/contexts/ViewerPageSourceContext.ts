// Context 定義と消費フックのみ（値の組み立ては src/hooks/viewer/viewerPageSource.ts）。
//
// ページに何を出すか（通常の画像 / psd プレースホルダー）を答える文脈。
// 既定は Provider 無し（null）。Provider の外（既存のビューアー部品テスト等）では、
// useViewerPageSource が api.getContentPageUrl だけを使う縮退実装にフォールバックする
// （既存テストを壊さないため。Provider は ViewerBody の最外殻に置く想定、手順13-5）
import { createContext, useContext } from 'react';
import { api } from '../services/api';
import type { PageQuality } from '../types/pageQuality';

export type ViewerPageView =
  | { kind: 'image'; src: string; psdName: string | null }
  | { kind: 'psd-placeholder'; fileName: string | null; meta: string | null };

export interface ViewerPageSourceValue {
  viewFor: (page: number, quality?: PageQuality) => ViewerPageView;
  reveal: (page: number) => void;
  downloadUrlFor: (page: number) => string | null;
}

export const ViewerPageSourceContext = createContext<ViewerPageSourceValue | null>(null);

/** Provider が無いときの縮退実装。通常の画像 URL だけを返し、reveal は no-op、DL 不可 */
function createFallbackViewerPageSource(contentId: number): ViewerPageSourceValue {
  return {
    viewFor: (page, quality) => ({
      kind: 'image',
      src: api.getContentPageUrl(contentId, page, quality),
      psdName: null
    }),
    reveal: () => {
      /* no-op: Provider 無しでは表示状態を持たない */
    },
    downloadUrlFor: () => null
  };
}

/** Provider の内側ならその値、外側なら通常の画像 URL だけを返す縮退実装を使う */
export function useViewerPageSource(contentId: number): ViewerPageSourceValue {
  const ctx = useContext(ViewerPageSourceContext);
  return ctx ?? createFallbackViewerPageSource(contentId);
}
