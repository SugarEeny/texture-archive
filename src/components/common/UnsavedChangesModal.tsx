import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';

type DestinationKind = 'add-page' | 'other';

interface Props {
  open: boolean;
  destinationKind: DestinationKind;
  onCancel: () => void;
  onLeave: () => void;
  onLeaveWithCarryover: () => void;
}

export function UnsavedChangesModal({
  open,
  destinationKind,
  onCancel,
  onLeave,
  onLeaveWithCarryover
}: Props) {
  const isAddPage = destinationKind === 'add-page';

  return (
    <UnifiedModal
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
      closeOnBackdropClick={false}
      // useBlocker が出すダイアログ。履歴を積むと blocker.proceed() の go(delta) がガードの段に吸われて離れられない
      closeOnBrowserBack={false}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      <DialogHeader>
        <DialogTitle>
          {isAddPage ? '入力中の項目を引き継ぎますか？' : '入力内容が破棄されます'}
        </DialogTitle>
        {!isAddPage && (
          <DialogDescription>このページを離れると入力中の内容が失われます</DialogDescription>
        )}
      </DialogHeader>
      <DialogFooter className='flex-col sm:flex-row gap-2'>
        <Button variant='outline' onClick={onCancel}>
          キャンセル
        </Button>
        {isAddPage ? (
          <>
            <Button variant='outline' onClick={onLeave}>
              保持せず移動
            </Button>
            <Button onClick={onLeaveWithCarryover}>保持して移動</Button>
          </>
        ) : (
          <Button onClick={onLeave}>移動</Button>
        )}
      </DialogFooter>
    </UnifiedModal>
  );
}
