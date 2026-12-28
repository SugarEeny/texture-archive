import { RelationDialog } from '../relations/RelationDialog';
import { DestructiveConfirmDialog } from '../common/DestructiveConfirmDialog';
import { ErrorBanner } from '../common/ErrorBanner';
import type { ContentRelationsController } from '../../hooks/relations/useContentRelations';
import type { ContentRelationDto } from '../../types/contentRelation';

function removalMessage(target: ContentRelationDto | null): string[] {
  if (!target) return [];
  if (target.work) {
    return [`「${target.work.title}」との関連付けを解除します。`, '相手の作品は削除されません。'];
  }
  return [
    `「${target.external.title}」との関連付けを解除します。`,
    '登録した題名と URL は消えます。'
  ];
}

/**
 * 関連付けの追加 / 編集 / 置き換えと解除の確認。
 * RelationDialog は閉じた後の失敗も知らせるので、閉じている間もマウントしたままにする。
 */
export function ContentRelationDialogs({ controller }: { controller: ContentRelationsController }) {
  const { dialog, removal } = controller;

  return (
    <>
      <RelationDialog
        open={dialog.open}
        onOpenChange={controller.setDialogOpen}
        mode={dialog.mode}
        selfIds={controller.selfIds}
        relatedIds={controller.relatedIds}
        onSubmit={controller.submit}
      />
      <DestructiveConfirmDialog
        open={removal.target !== null}
        heading='関連付けを解除しますか？'
        body={removalMessage(removal.target)}
        warning={null}
        confirmLabel='解除する'
        busy={removal.busy}
        onConfirm={removal.confirm}
        onCancel={removal.cancel}
      />
      <ErrorBanner error={removal.error} onDismiss={removal.dismissError} />
    </>
  );
}
