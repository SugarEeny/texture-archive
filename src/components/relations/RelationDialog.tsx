import { useContext } from 'react';
import { UnifiedModal } from '../UnifiedModal';
import { ErrorBanner } from '../common/ErrorBanner';
import { RelationDialogForm } from './RelationDialogForm';
import { useRelationSubmit } from '../../hooks/relations/useRelationSubmit';
import { useBrowserBackDismiss } from '../../hooks/useBrowserBackDismiss';
import { ModalBrowserBackDefaultContext } from '../../contexts/ModalBrowserBackDefaultContext';
import type { RelationDialogMode, RelationSubmission } from '../../hooks/relations/relationForm';

export type { RelationDialogMode, RelationSubmission };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: RelationDialogMode;
  /** 開いている作品の家族（本体とバリアント）。候補で選べなくする */
  selfIds: readonly number[];
  /** すでに結んである相手 */
  relatedIds: readonly number[];
  /** ここでは保存しない。即時保存するか下書きに積むかは呼び出し側が決める。reject すると閉じない */
  onSubmit: (submission: RelationSubmission) => void | Promise<void>;
}

/**
 * 関連付けの追加 / 編集 / 置き換え。
 * 閉じた後の失敗も知らせるので、呼び出し側は open=false にしてもマウントしたままにする。
 */
export function RelationDialog({ open, onOpenChange, mode, selfIds, relatedIds, onSubmit }: Props) {
  const close = () => onOpenChange(false);
  const saving = useRelationSubmit(open, onSubmit, close);
  // 戻るは保存中でも閉じる。履歴の段は戻った時点で無くなっていて、開いたままにすると
  // 次の戻るがダイアログを残してページを離れる。Esc と背景は UnifiedModal 側で止めるので、
  // 戻るの登録だけここで持つ
  const backEnabled = useContext(ModalBrowserBackDefaultContext);
  useBrowserBackDismiss(open && backEnabled, close);

  return (
    <>
      <UnifiedModal
        open={open}
        onOpenChange={(next) => {
          if (next || !saving.submitting) onOpenChange(next);
        }}
        closeOnBackdropClick={!saving.submitting}
        closeOnBrowserBack={false}
        className='flex max-h-full w-full max-w-md flex-col gap-3 p-4'
      >
        <RelationDialogForm
          mode={mode}
          exclusions={{ selfIds, relatedIds }}
          saving={saving}
          onClose={close}
        />
      </UnifiedModal>
      <ErrorBanner error={saving.lateError} onDismiss={saving.dismissLateError} />
    </>
  );
}
