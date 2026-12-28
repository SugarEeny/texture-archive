import { BrandSpinner } from './BrandSpinner';

/**
 * 責務: 画面全体を待つときの表示。48px のロゴの動きと「読み込み中...」を縦に並べる。
 * 利用元: AuthGate（ログイン状態の確認中）/ RouteFallback（最初の画面のチャンク待ち）
 * 注意: 起動時はこの 2 つが続けて出る。見た目が切り替わらないよう、同じ並びをここで持つ。
 *       中央寄せと文字色は親が決める（ビューアーの面は常に黒いため）
 */
export function BrandLoading({ onArt }: { onArt?: boolean }) {
  return (
    <div className='flex flex-col items-center gap-3 text-sm'>
      <BrandSpinner size={48} onArt={onArt} />
      読み込み中...
    </div>
  );
}
