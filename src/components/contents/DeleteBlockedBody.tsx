import { Button } from '@/components/ui/button';
import type { DeleteBlocked } from '../../utils/deleteBlocked';

interface Props {
  blocked: DeleteBlocked;
  onClose: () => void;
}

/**
 * 削除がサーバーに断られたときの中身（アップロード中 / ファイル実体を貸している）。
 * 確認ダイアログ（ゴミ箱へ移動・完全削除）の中身をこれに差し替えて使う
 */
export function DeleteBlockedBody({ blocked, onClose }: Props) {
  return (
    <>
      <h2 className='text-lg font-semibold'>削除できません</h2>
      <p className='text-sm text-muted-foreground mt-2'>{blocked.message}</p>
      {blocked.titles.length > 0 && (
        <ul className='text-sm mt-2 max-h-40 overflow-y-auto list-disc pl-5 space-y-1'>
          {blocked.titles.map((t, i) => (
            <li key={`${i}-${t}`} className='break-all'>
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className='flex justify-end mt-4'>
        <Button variant='outline' onClick={onClose}>
          閉じる
        </Button>
      </div>
    </>
  );
}
