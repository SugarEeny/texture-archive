import { BrandSpinner } from '@/components/common/BrandSpinner';

/**
 * 責務: 親の高さいっぱいの上下左右中央に置く読み込み中のスピナー。
 * 利用元: 設定の各パネル（パネル全体を読み込み中に置き換える所）
 * 依存: BrandSpinner
 * 注意: 親に確定した高さが要る（設定はスワイプの枠が高さを持つ）。
 *       読み上げは role='status' + aria-label で今までの文言「読み込み中」を残す。
 */
export function CenteredSpinner() {
  return (
    <div role='status' aria-label='読み込み中' className='flex h-full items-center justify-center'>
      <BrandSpinner size={20} className='text-muted-foreground' />
    </div>
  );
}
