import { api } from '../../services/api';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';

/**
 * 追加ページの記事プレビューの解決表。作品はまだ無いので、既存のページ・ファイルは解決しない
 * （保存前のファイルは lookup、採録の束は別 Context が描く）
 */
export const ADD_PAGE_TA_CTX: TaResolveContext = {
  mainContentId: 0,
  members: [],
  pageUrl: api.getContentPageUrl
};
