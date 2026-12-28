import { Maximize, Minimize, RotateCw, RotateCcw } from 'lucide-react';
import { Button } from '../ui/button';
import { ZoomControlGroup } from './ZoomControlGroup';
import { FLOATING_ICON } from './floatingMenuStyles';
import { cn } from '@/lib/utils';
import type { ViewerZoomMode } from '../../types/viewer';

interface Props {
  zoomMode: ViewerZoomMode;
  effectiveScalePercent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomMode: (m: ViewerZoomMode) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** 全画面ボタンを表示するか（iOS など Fullscreen API 非対応環境では false） */
  showFullscreen?: boolean;
  /** タッチ縦画面時に回転ボタンを表示するか */
  showRotate?: boolean;
  /** 現在回転中かどうか */
  rotated?: boolean;
  /** 回転トグルコールバック */
  onToggleRotate?: () => void;
  className?: string;
}

/** ズーム操作群＋全画面ボタン＋回転ボタン。compact 上段右側・通常下段の両方で共有する。 */
export function ViewerZoomCluster({
  zoomMode,
  effectiveScalePercent,
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onSetZoomMode,
  isFullscreen,
  onToggleFullscreen,
  showFullscreen = true,
  showRotate = false,
  rotated = false,
  onToggleRotate,
  className
}: Props) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <ZoomControlGroup
        zoomMode={zoomMode}
        effectiveScalePercent={effectiveScalePercent}
        canZoomIn={canZoomIn}
        canZoomOut={canZoomOut}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onSetZoomMode={onSetZoomMode}
      />
      {showRotate && (
        <Button
          variant='ghost'
          size='icon'
          onClick={onToggleRotate}
          title={rotated ? '縦画面に戻す' : '横回転表示'}
          className={FLOATING_ICON}
        >
          {rotated ? <RotateCcw className='size-5' /> : <RotateCw className='size-5' />}
        </Button>
      )}
      {showFullscreen && (
        <Button
          variant='ghost'
          size='icon'
          onClick={onToggleFullscreen}
          title={isFullscreen ? '全画面解除' : '全画面'}
          className={FLOATING_ICON}
        >
          {isFullscreen ? <Minimize className='size-5' /> : <Maximize className='size-5' />}
        </Button>
      )}
    </div>
  );
}
