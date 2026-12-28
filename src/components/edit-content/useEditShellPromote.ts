/**
 * 責務: 編集ページのタブの「⋯ → 本体にする」の配線（確認ダイアログを開く・入れ替え・遷移）
 * 利用元: EditContentShell
 * 依存: usePromoteToMain / react-router の navigate
 * 注意: 未保存の変更があるうちは開かない（入れ替え後は別の作品の編集ページへ移り、フォームの変更が失われるため）。
 *       入れ替えた後、新しい本体は今の本体の platform を引き継ぐので、編集ページの種別は今のまま。
 */
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePromoteToMain } from '../../hooks/contents/usePromoteToMain';
import type { PromoteContentResult } from '../../services/api/contentFamilyApi';
import type { PromoteFamilyItem } from '../../utils/promotePreview';
import type { ShellTab } from '../../utils/shellTabs';
import type { EditShellFormLike } from './EditContentShellTypes';

export const UNSAVED_PROMOTE_REASON = '保存してから入れ替えてください';

interface Input {
  tabs: readonly ShellTab[];
  form: Pick<EditShellFormLike, 'content' | 'title' | 'masterData'>;
  /** 本体のラベル（空なら null） */
  mainLabel: string | null;
  platformTypeFilter: 'purchase' | 'subscription' | 'social_media';
  /** 未保存の変更がある */
  hasChanges: boolean;
}

export function useEditShellPromote({
  tabs,
  form,
  mainLabel,
  platformTypeFilter,
  hasChanges
}: Input) {
  const navigate = useNavigate();
  const { id, contentTypeId, childVariants } = form.content;
  const { title, masterData } = form;

  const onPromoted = useCallback(
    (result: PromoteContentResult) => {
      navigate(`/contents/${result.mainId}/edit/${platformTypeFilter}`, { replace: true });
    },
    [navigate, platformTypeFilter]
  );
  const dialog = usePromoteToMain({ onPromoted });
  const { open } = dialog;

  const items = useMemo((): PromoteFamilyItem[] => {
    const typeName = (typeId: string) =>
      masterData.contentTypes.find((t) => t.id === typeId)?.name ?? typeId;
    const variants = tabs
      .filter((t) => t.promoteContentId !== null)
      .map((t) => {
        const childId = t.promoteContentId as number;
        const typeId = childVariants?.find((c) => c.id === childId)?.contentTypeId ?? '';
        return {
          id: childId,
          isMain: false,
          title: t.label,
          label: null,
          typeName: typeName(typeId),
          summary: ''
        };
      });
    const main = {
      id,
      isMain: true,
      title,
      label: mainLabel,
      typeName: typeName(contentTypeId),
      summary: ''
    };
    return [main, ...variants];
  }, [tabs, masterData, childVariants, id, title, mainLabel, contentTypeId]);

  const onPromote = useCallback(
    (key: string) => {
      const target = tabs.find((t) => t.key === key)?.promoteContentId;
      if (target == null || hasChanges) return;
      open({ targetId: target, items });
    },
    [tabs, hasChanges, open, items]
  );

  return {
    onPromote,
    promoteDisabledReason: hasChanges ? UNSAVED_PROMOTE_REASON : null,
    dialog
  };
}
