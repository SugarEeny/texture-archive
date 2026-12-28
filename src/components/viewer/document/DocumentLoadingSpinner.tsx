import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  /** スピナー下に添えるラベル（省略時はスピナーのみ） */
  label?: string;
}

/**
 * 文章ビューアーの読み込み中スピナー。本文取得中（全画面）とレイアウト確定待ち（中央オーバーレイ）の
 * 両方で使い回す。意匠は画像ビューアーの ViewerCanvas / 動画の VideoStatusOverlay に合わせた黒半透明箱。
 */
export function DocumentLoadingSpinner({ label }: Props) {
  return (
    <div className='rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg flex flex-col items-center gap-2'>
      <BrandSpinner size={32} />
      {label && <span className='text-sm'>{label}</span>}
    </div>
  );
}
