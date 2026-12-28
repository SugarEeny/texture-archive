import { useLayoutEffect, useRef } from 'react';
import { useOverlayActions, useOverlayState } from '../../contexts/OverlayPlaybackContext';
import { OVERLAY_PERSISTENCE } from '../../contexts/overlayPersistence';
import { useVideoController } from '../../hooks/viewer/useVideoController';
import { formatTime } from '../../utils/formatTime';
import type { OverlayLayer } from '../../utils/overlayLayers';

const CHIP = 'absolute rounded bg-on-art-scrim px-1.5 py-0.5 text-[11px] text-on-art-fg';

function StageBox({ layer }: { layer: OverlayLayer }) {
  const { mountStage, returnStage, getLayerElementRef } = useOverlayActions();
  const containerRef = useRef<HTMLDivElement>(null);
  const c = useVideoController(getLayerElementRef(layer.id), OVERLAY_PERSISTENCE);
  const total = c.duration || (layer.durationMs ?? 0) / 1000;

  // cleanup は親の DOM が消える前に走る。<video> を home へ戻さないと DOM から外れて一時停止される
  useLayoutEffect(() => {
    if (containerRef.current) mountStage(containerRef.current);
    return returnStage;
  }, [mountStage, returnStage]);

  return (
    <div
      data-testid='overlay-stage'
      className='relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black'
    >
      <div ref={containerRef} className='absolute inset-0 [&>video]:h-full [&>video]:w-full' />
      <span className={`${CHIP} top-2 left-2`}>映像は 1 つだけ</span>
      <span className={`${CHIP} bottom-2 left-2 max-w-[60%] truncate`}>{layer.title}</span>
      <span className={`${CHIP} right-2 bottom-2 tabular-nums`}>
        {formatTime(c.currentTime)} / {formatTime(total)}
      </span>
    </div>
  );
}

/** 映像の層 1 本を 16:9 で出すステージ。ステージの層が無ければ何も描かない */
export function OverlayStage() {
  const { layers, stageLayerId } = useOverlayState();
  const layer = layers.find((l) => l.id === stageLayerId);
  return layer ? <StageBox layer={layer} /> : null;
}
