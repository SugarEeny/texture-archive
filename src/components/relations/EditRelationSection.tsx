import { RelationFormSection } from './RelationFormSection';
import type { RelationDraftsApi } from '../../hooks/relations/useRelationDrafts';
import type { ContentDetail } from '../../types/ui';

interface Props {
  content: Pick<ContentDetail, 'id' | 'parentContent'> & {
    variantGroup: { id: number }[];
  };
  drafts: RelationDraftsApi;
}

/**
 * 編集画面の関連付け欄。関連付けは本体に付き、サーバがバリアントの id を本体へ解決するので、
 * バリアントを開いていても同じ一覧をそのまま編集する。家族は相手に選べない
 */
export function EditRelationSection({ content, drafts }: Props) {
  const { id, parentContent, variantGroup } = content;
  const selfIds = [
    id,
    ...(parentContent ? [parentContent.id] : []),
    ...variantGroup.map((v) => v.id)
  ];
  return (
    <RelationFormSection
      drafts={drafts}
      selfIds={selfIds}
      revertible
      attachesToMain={!!parentContent}
    />
  );
}
