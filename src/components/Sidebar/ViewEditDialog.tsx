import { useState, useEffect } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ViewIconPicker } from './ViewIconPicker';
import { DEFAULT_VIEW_ICON } from '../../utils/viewIcons';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { ShareSwitchField } from '../common/ShareSwitchField';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentName: string;
  currentIcon: string;
  onConfirm: (patch: { name: string; icon: string; isShared?: boolean }) => void;
  /** 見出し。既定は「ビューを編集」 */
  title?: string;
  /** 名前欄の aria-label。既定は「ビュー名」 */
  inputLabel?: string;
  /** 確定ボタンの文言。既定は「保存」 */
  confirmLabel?: string;
  /** 指定すると共有スイッチを出し、onConfirm に isShared を乗せる。未指定なら出さない */
  sharing?: { initial: boolean; description: string };
}

/**
 * サイドバーからビューの見た目（アイコンと名前）を変えるダイアログ。
 *
 * 新規保存のほうは統合ドロワーのフッターでインライン入力する（非モーダルのドロワーへ
 * モーダルを重ねると、モーダルへのクリックがドロワーの外側クリック判定に当たるため）。
 * こちらはサイドバー起点でドロワーと無関係なので、素直に UnifiedModal を使う。
 */
export function ViewEditDialog({
  open,
  onOpenChange,
  currentName,
  currentIcon,
  onConfirm,
  title = 'ビューを編集',
  inputLabel = 'ビュー名',
  confirmLabel = '保存',
  sharing
}: Props) {
  const [value, setValue] = useState(currentName);
  const [icon, setIcon] = useState(currentIcon);
  const [isShared, setIsShared] = useState(sharing?.initial ?? false);
  const sharingInitial = sharing?.initial ?? false;

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- ダイアログ open 時の入力リセット */
    if (open) {
      setValue(currentName);
      setIcon(currentIcon || DEFAULT_VIEW_ICON);
      setIsShared(sharingInitial);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, currentName, currentIcon, sharingInitial]);

  const handleConfirm = () => {
    const name = value.trim();
    if (!name) return;
    onConfirm(sharing ? { name, icon, isShared } : { name, icon });
    onOpenChange(false);
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full sm:max-w-sm p-6 space-y-4'
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <ViewIconPicker value={icon} onChange={setIcon} />
      <div className='py-2'>
        <Input
          aria-label={inputLabel}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeKeyEvent(e)) handleConfirm();
          }}
          autoFocus
        />
      </div>
      {sharing && (
        <ShareSwitchField
          checked={isShared}
          onCheckedChange={setIsShared}
          description={sharing.description}
        />
      )}
      <DialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
        <Button onClick={handleConfirm} disabled={!value.trim()}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
