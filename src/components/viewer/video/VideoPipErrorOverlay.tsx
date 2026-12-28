import { X } from 'lucide-react';

interface Props {
  error: string | null;
  onDismiss: () => void;
}

/**
 * PiP 開始/終了に失敗した際の画面表示。iOS 等 Web Inspector が使えない実機でも
 * エラー内容を確認できるようにするための可視化（`useVideoPictureInPicture` の error）。
 */
export function VideoPipErrorOverlay({ error, onDismiss }: Props) {
  if (!error) return null;
  return (
    // 地は scrim、意味は枠が運ぶ（§1.4「アクセントは面 / 警告は枠」）。
    // --on-art-danger を面にすると白文字とのコントラストが 2.88:1 まで落ちて読めない
    // （任意の映像の上に出るので最悪ケースは 2.15:1）。scrim なら最悪でも 6.19:1
    <div className='absolute inset-x-4 top-20 z-[70] rounded-lg border border-on-art-danger bg-on-art-scrim p-3 text-sm text-on-art-fg shadow-lg'>
      <div className='flex items-start justify-between gap-2'>
        <span className='break-all'>PiP エラー: {error}</span>
        <button
          type='button'
          onClick={onDismiss}
          title='閉じる'
          className='shrink-0 text-on-art-fg/70 hover:text-on-art-fg'
        >
          <X className='size-4' />
        </button>
      </div>
    </div>
  );
}
