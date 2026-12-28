import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityName: string;
  usageCount?: number;
  /** usageCount のうちゴミ箱のコンテンツの数。1 以上なら「（うちゴミ箱 N件）」を添える（タグだけが渡す） */
  trashedCount?: number;
  /** 使用件数以外に伝えるべき影響（「過去の集計が変わる」等） */
  description?: string;
  /** 削除で起きる戻り・巻き込みなど、確認が要る影響。警告色の枠で出す（design_system §1.4。警告は枠）。無ければ何も出ない */
  notice?: string;
  onConfirm: () => void;
}

export function DeleteConfirmDialog({
  open,
  onOpenChange,
  entityName,
  usageCount,
  trashedCount,
  description,
  notice,
  onConfirm
}: Props) {
  return (
    // 編集ダイアログの上に重ねて開く（下のダイアログごと暗くする）。ぼかしは下のダイアログが
    // 既に掛けているので重ねない
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      layer='stacked'
      blurBackground={false}
      className='max-w-sm w-full p-6'
    >
      <h2 className='text-base font-semibold mb-2'>削除の確認</h2>
      <p className='text-sm text-muted-foreground mb-1'>
        <span className='font-medium text-foreground'>「{entityName}」</span>を削除しますか？
      </p>
      {usageCount != null && usageCount > 0 && (
        <p className='text-sm text-muted-foreground mb-4'>
          {usageCount}件の作品への紐付けも解除されます
          {trashedCount != null && trashedCount > 0 && `（うちゴミ箱 ${trashedCount}件）`}。
        </p>
      )}
      {description && <p className='text-sm text-muted-foreground mb-4'>{description}</p>}
      {notice && (
        <p
          data-testid='delete-confirm-notice'
          className='mb-4 rounded-lg border border-warning px-3 py-2 text-xs text-warning'
        >
          {notice}
        </p>
      )}
      <div className='flex justify-end gap-2 mt-4'>
        <Button variant='ghost' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
        <Button
          variant='destructive'
          onClick={() => {
            onConfirm();
            onOpenChange(false);
          }}
        >
          削除する
        </Button>
      </div>
    </UnifiedModal>
  );
}
