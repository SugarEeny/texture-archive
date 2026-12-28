import type { ContentDetail } from '../../types/contentDetail';
import type { TaResolveContext } from './resolveTaRef';

/**
 * 作品詳細から `ta:` 参照の解決表を作る唯一の場所。
 * - 短い形が指す作品 = 家族の本体（開いているのが子ならその親）
 * - members = variantGroup（サーバーが視聴制限を当てた後の一覧）。空（バリアント無し）なら自分だけ
 */
export function buildTaResolveContext(
  content: ContentDetail,
  pageUrl: TaResolveContext['pageUrl']
): TaResolveContext {
  const members: TaResolveContext['members'] =
    content.variantGroup.length === 0
      ? [
          {
            id: content.id,
            contentTypeId: content.contentTypeId,
            totalPages: content.totalPages,
            files: content.files
          }
        ]
      : content.variantGroup.map((m) => ({
          id: m.id,
          contentTypeId: m.contentTypeId,
          totalPages: m.totalPages ?? 0,
          files: m.files ?? []
        }));
  return { mainContentId: content.parentContent?.id ?? content.id, members, pageUrl };
}
