/**
 * 責務: 「すべてのレイヤー」（PC のカード `ViewerLayerTree` / SP のシート `ViewerLayerSheet`）の
 *       読み込み中・失敗・0件の表示を共通化する。ready かつ1件以上あるときは null を返し、
 *       呼び出し側が行の一覧を描く
 * 利用元: ViewerLayerTree.tsx / ViewerLayerSheet.tsx
 * 依存: なし（表示のみ）
 * 注意: 帯（`ViewerLayerStrip`）は横一列の別の形（チップ）なので、ここには寄せていない
 *       （縦に中央寄せのカード形。失敗はキャンバス `OptionC-Error` の構造を流用）。
 *       PC・SP のどちらでも同じ寸法（アイコン・文字サイズ）で出す
 *       （寸法差が要る行の描画は `ViewerLayerTreeRow` の `size` prop で吸収している）
 */
import type { ReactNode } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import {
  FLOATING_ICON,
  FLOATING_HOVER,
  FLOATING_TEXT_MUTED,
  FLOATING_TEXT_STRONG
} from '../floatingMenuStyles';
import type { PsdLayerTreeStatus } from '../../../hooks/viewer/usePsdLayerTree';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';

interface Props {
  status: PsdLayerTreeStatus;
  error: string | null;
  retry: () => void;
  layers: readonly PsdLayerNodeDto[] | null;
}

function CenteredMessage({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className='flex flex-1 flex-col items-center justify-center gap-2.5 px-6 text-center'>
      {icon}
      {children}
    </div>
  );
}

export function LayerPanelStatus({ status, error, retry, layers }: Props) {
  if (status === 'error') {
    return (
      <CenteredMessage icon={<TriangleAlert className='size-7 text-destructive' />}>
        <span className={cn('text-sm font-semibold leading-snug', FLOATING_TEXT_STRONG)}>
          このファイルのレイヤーを読み込めませんでした
        </span>
        <span className={cn('text-xs leading-relaxed', FLOATING_TEXT_MUTED)}>
          {error ?? 'ファイルが壊れているか、対応していない形式です'}
        </span>
        <button
          type='button'
          onClick={retry}
          className={cn(
            'mt-1 inline-flex items-center gap-1.5 rounded-lg border border-black/10 px-3.5 py-[7px] text-xs font-medium dark:border-white/[0.08]',
            FLOATING_ICON,
            FLOATING_HOVER
          )}
        >
          <RotateCcw className='size-3.5' />
          再試行
        </button>
      </CenteredMessage>
    );
  }

  if (status === 'idle' || status === 'loading' || layers === null) {
    return (
      <CenteredMessage>
        <BrandSpinner size={24} />
        <span className={cn('text-xs', FLOATING_TEXT_MUTED)}>レイヤーを読み込んでいます</span>
      </CenteredMessage>
    );
  }

  if (layers.length === 0) {
    return (
      <CenteredMessage>
        <span className={cn('text-xs', FLOATING_TEXT_MUTED)}>レイヤーがありません</span>
      </CenteredMessage>
    );
  }

  return null;
}
