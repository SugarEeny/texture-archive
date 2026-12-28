import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { copyText } from '../../utils/copyText';

interface Props {
  open: boolean;
  token: string | null;
  onClose: () => void;
}

/**
 * 発行直後の生トークンの提示。
 *
 * サーバーはハッシュしか保存しないので、**この画面を閉じると二度と表示できない**。
 * 閉じる操作を明示的なボタンだけにしているのは、背景クリックで消えると
 * 取り返しがつかないため。
 */
export function ApiKeyRevealDialog({ open, token, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!token) return;
    // 写せなかったときは、手で選択できるよう本文をそのまま出しているので黙って諦める
    if (await copyText(token)) setCopied(true);
  };

  const handleClose = () => {
    setCopied(false);
    onClose();
  };

  if (!token) return null;

  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && handleClose()}
      closeOnBackdropClick={false}
      className='w-full sm:max-w-lg p-6 space-y-4'
    >
      <div>
        <h2 className='text-lg font-semibold'>API キーを発行しました</h2>
        <p className='mt-1 text-sm text-destructive'>
          この画面を閉じると二度と表示できません。今すぐコピーして保管してください。
        </p>
      </div>

      <div className='flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2'>
        <code className='min-w-0 flex-1 break-all font-mono text-xs'>{token}</code>
        <Button size='sm' variant='ghost' onClick={handleCopy} aria-label='コピー'>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </Button>
      </div>
      {copied && <p className='text-xs text-muted-foreground'>コピーしました。</p>}

      <p className='text-xs text-muted-foreground'>
        使い方: HTTP ヘッダーに <code className='font-mono'>Authorization: Bearer …</code>{' '}
        を付けます。画像や動画を <code className='font-mono'>&lt;img&gt;</code> /{' '}
        <code className='font-mono'>&lt;video&gt;</code> に直接埋め込む場合のみ、URL の末尾に{' '}
        <code className='font-mono'>?api_key=…</code> を付けられます。
      </p>

      <div className='flex justify-end'>
        <Button onClick={handleClose}>閉じる</Button>
      </div>
    </UnifiedModal>
  );
}
