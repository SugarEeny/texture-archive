import { isViewerPath } from '../utils/routePredicates';
import { BrandLoading } from './common/BrandLoading';
import { cn } from '@/lib/utils';

/** チャンク読み込み中に表示するフォールバック（初回ハイドレーション時のみ使用） */
export default function RouteFallback() {
  // ビューアーの面はテーマに依らず常に黒。ライトテーマで全面が白くフラッシュしないよう、
  // AppLayout の外側で描画されるここでは pathname を直接見て判定する（router 未使用）
  const isViewer = isViewerPath(window.location.pathname);

  return (
    <div
      className={cn(
        'flex h-screen items-center justify-center',
        isViewer ? 'bg-black text-white/70' : 'text-muted-foreground'
      )}
    >
      <BrandLoading onArt={isViewer} />
    </div>
  );
}
