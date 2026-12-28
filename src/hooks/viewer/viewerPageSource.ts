/**
 * 責務: ViewerPageSourceContext の値（viewFor/reveal/downloadUrlFor）を組み立てる純関数。
 *       psd ページ（findPsdPageNumbers で判定）のうち hidden にあるものは 'psd-placeholder'
 *       （fileName・meta 付き）を、それ以外の psd ページは 'image' に psdName を付けて返す。
 *       psd でないページは常に 'image'（psdName: null）。downloadUrlFor は psd かどうかに
 *       関係なく resolvePageFile / buildPageDownloadUrl で解決する
 * 利用元: useViewerOrchestrator（orch.pageSource として useMemo で保持する）
 * 依存: services/api の getContentPageUrl（画像 URL）、utils/viewerPageFile の
 *       resolvePageFile / buildPageDownloadUrl / formatPageFileMeta、
 *       utils/psdLayerTree の findPsdPageNumbers（psd ページ判定）
 * 注意: reveal は呼び出し側から渡されたコールバックをそのまま返すだけ。
 *       `overridePage`/`overrideSrc`（手順18・`usePsdLayerPanel.srcOverride`）は
 *       対象ページ（psd レイヤーの合成画像が確定しているページ）だけ `viewFor` の
 *       `kind:'image'` の `src` を差し替える。対象ページは表示済み（hidden に無い）が
 *       前提のため `kind:'psd-placeholder'` になることは無いが、念のため
 *       `view.kind === 'image'` のときだけ適用する。`overrideSrc` が null（反転が無く
 *       統合画像のまま）なら差し替えない
 */
import { api } from '../../services/api';
import {
  buildPageDownloadUrl,
  formatPageFileMeta,
  resolvePageFile,
  type ViewerPageCandidateFile
} from '../../utils/viewerPageFile';
import { findPsdPageNumbers } from '../../utils/psdLayerTree';
import type { ViewerPageSourceValue, ViewerPageView } from '../../contexts/ViewerPageSourceContext';
import type { PageQuality } from '../../types/pageQuality';

export interface CreateViewerPageSourceParams {
  contentId: number;
  files: readonly ViewerPageCandidateFile[];
  contentTypeId: string;
  /** ページを表示状態にする操作（usePsdPageReveal.reveal を渡す想定） */
  reveal: (page: number) => void;
  /** まだ表示していない psd ページ（usePsdPageReveal.hidden を渡す想定） */
  hidden: ReadonlySet<number>;
  /** ページ番号→原寸。usePageMetas の naturalSizes をそのまま渡す */
  naturalSizes: ReadonlyMap<number, { width: number; height: number }>;
  /** レイヤーの合成画像で差し替える対象ページ（`usePsdLayerPanel` の対象ページ）。無ければ null */
  overridePage?: number | null;
  /** 対象ページの確定済み合成画像 URL。null なら差し替えない（統合画像のまま） */
  overrideSrc?: string | null;
}

export function createViewerPageSource({
  contentId,
  files,
  contentTypeId,
  reveal,
  hidden,
  naturalSizes,
  overridePage = null,
  overrideSrc = null
}: CreateViewerPageSourceParams): ViewerPageSourceValue {
  const psdPages = findPsdPageNumbers(files, contentTypeId);

  const resolveView = (page: number, quality?: PageQuality): ViewerPageView => {
    if (!psdPages.has(page)) {
      return { kind: 'image', src: api.getContentPageUrl(contentId, page, quality), psdName: null };
    }

    const file = resolvePageFile(files, contentTypeId, page);
    if (hidden.has(page)) {
      const natural = naturalSizes.get(page);
      return {
        kind: 'psd-placeholder',
        fileName: file?.fileName ?? null,
        meta: formatPageFileMeta(
          natural?.width ?? null,
          natural?.height ?? null,
          file?.fileSize ?? null
        )
      };
    }

    return {
      kind: 'image',
      src: api.getContentPageUrl(contentId, page, quality),
      psdName: file?.fileName ?? null
    };
  };

  const viewFor = (page: number, quality?: PageQuality): ViewerPageView => {
    const view = resolveView(page, quality);
    if (view.kind === 'image' && overrideSrc !== null && page === overridePage) {
      return { ...view, src: overrideSrc };
    }
    return view;
  };

  return {
    viewFor,
    reveal,
    downloadUrlFor: (page: number) => {
      const file = resolvePageFile(files, contentTypeId, page);
      return file ? buildPageDownloadUrl(contentId, file) : null;
    }
  };
}
