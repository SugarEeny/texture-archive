import { useState } from 'react';
import { DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isImeKeyEvent } from '@/utils/imeGuard';
import { UnifiedModal } from '../UnifiedModal';

interface Props {
  open: boolean;
  /** 登録する種類の呼び名（「買い切り」など） */
  kindLabel: string;
  /** 送る前に分かる誤り（同じ名前など）。無ければ null */
  validate: (name: string) => string | null;
  /** 登録して選ぶ。失敗したら throw する（文言はそのまま出す） */
  onConfirm: (name: string) => Promise<void>;
  onCancel: () => void;
}

/** 作品の追加・編集画面から、名前だけでプラットフォームを登録するダイアログ */
export function NewPlatformDialog({ open, onCancel, ...formProps }: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
      className='w-full sm:max-w-md p-6 space-y-4'
    >
      {/* 状態は中身に持たせる。閉じるとアンマウントされ、開くたびに空から始まる。
          名前の欄に autoFocus は付けない（先頭の欄なのでモーダルが自分で合わせる。付けると
          モーダルが「開く前のフォーカス」を覚えられず、閉じたあと選択欄へ戻らない） */}
      <NewPlatformForm {...formProps} onCancel={onCancel} />
    </UnifiedModal>
  );
}

function NewPlatformForm({ kindLabel, validate, onConfirm, onCancel }: Omit<Props, 'open'>) {
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim().normalize('NFC');

  const handleConfirm = async () => {
    if (!trimmed || isSubmitting) return;
    const invalid = validate(trimmed);
    setError(invalid);
    if (invalid) return;
    setIsSubmitting(true);
    try {
      await onConfirm(trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'プラットフォームの登録に失敗しました');
      setIsSubmitting(false);
    }
  };

  // 後ろのフォームのキー操作（保存・タブの移動）へ伝えない
  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onCancel();
  };
  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || isImeKeyEvent(e)) return;
    e.preventDefault();
    void handleConfirm();
  };

  return (
    <div className='space-y-4' onKeyDown={handleKeyDown}>
      <DialogHeader>
        <DialogTitle>プラットフォームを登録</DialogTitle>
        {/* 狭い幅では語の切れ目で折り返す */}
        <p className='text-xs text-muted-foreground'>
          <span className='inline-block'>{kindLabel}の</span>
          <span className='inline-block'>プラットフォームとして登録します</span>
        </p>
      </DialogHeader>
      <div className='space-y-1.5'>
        <Label htmlFor='new-platform-name'>名前</Label>
        <Input
          id='new-platform-name'
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={handleNameKeyDown}
          aria-invalid={error !== null}
        />
        {error && (
          <p role='alert' className='text-xs text-destructive'>
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type='button' variant='outline' onClick={onCancel}>
          キャンセル
        </Button>
        <Button type='button' onClick={handleConfirm} disabled={isSubmitting || !trimmed}>
          {isSubmitting ? '登録中...' : '登録して選ぶ'}
        </Button>
      </DialogFooter>
    </div>
  );
}
