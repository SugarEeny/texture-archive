import { CloudUpload } from 'lucide-react';

/**
 * アップロード中・finalize 中の作品で、ファイル / バリアントのタブの中身の代わりに出す案内。
 * 承認済みデザイン案 C（破線の枠は付けない。既存の空の表示と同じ並び）。
 * 処理中は「確認が要る」状態ではないので警告色は使わない。
 */
export function DetailUploadBlockedNotice() {
  return (
    <div className='flex flex-col items-center gap-2 py-12 text-center' role='status'>
      <CloudUpload className='size-7 text-muted-foreground' strokeWidth={1.5} />
      <p className='text-sm font-medium text-foreground'>アップロード中のため表示できません</p>
      <p className='max-w-sm text-balance text-xs text-muted-foreground'>
        完了すると自動で開けるようになります。ほかの端末で開いている場合は、再読み込みが要ります。
      </p>
    </div>
  );
}
