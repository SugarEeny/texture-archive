import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  loading: boolean;
  error: string | null;
}

/** 動画ビューアーの読み込みスピナー / 再生エラー表示。 */
export function VideoStatusOverlay({ loading, error }: Props) {
  if (error) {
    return (
      <div className='absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-on-art-fg'>
        再生エラー: {error}
      </div>
    );
  }
  if (loading) {
    return (
      <div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
        <BrandSpinner size={48} onArt />
      </div>
    );
  }
  return null;
}
