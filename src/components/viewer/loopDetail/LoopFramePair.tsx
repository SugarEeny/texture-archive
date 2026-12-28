/**
 * 動画の詳細調整モーダルの上段。A のコマと B の直前コマを並べ、B の終わりから A へ戻ることを矢印で示す。
 * PC はサムネが中央で 16px あけて隣接（A = 情報 | サムネ、B = サムネ | 情報）、SP は 2 列でサムネ上・情報下。
 */
import { Repeat } from 'lucide-react';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { useLoopEdgeFrames } from '@/hooks/viewer/useLoopEdgeFrames';
import { frameAt, frameBefore, type LoopDraft } from '@/utils/loopDraft';
import { LoopEdgeFrameCard } from './LoopEdgeFrameCard';

interface Props {
  contentId: number;
  fileIndex: number;
  fps: number;
  /** 作品の版（コマ画像のキャッシュ破棄用） */
  version?: string | number;
  draft: LoopDraft;
  nudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
}

/**
 * B サムネの中心から上がり、角を丸めて水平に進み、A サムネの中心で下りて矢じりに入る「コの字」（承認済みデザイン案）。
 * 文言は水平線の上に面（bg-card）を敷いて重ねる。伸び縮みする SVG は角と矢じりが歪むので、線は枠線で描く。
 * 端の位置: PC はサムネ（224px）が中央で 16px あけて隣接するので中心線から ±120px、
 * SP は 2 列（gap 16px）の各列の中心 = 両端から (100% − 16px) / 4。
 */
function ReturnArrow({ mobile }: { mobile: boolean }) {
  const inset = mobile ? 'inset-x-[calc((100%-16px)/4)]' : 'inset-x-[calc(50%-120px)]';
  return (
    <div aria-hidden className='relative h-7 text-muted-foreground'>
      <div
        className={`absolute top-2.5 bottom-0.5 rounded-t-lg border-x-[1.5px] border-t-[1.5px] border-current ${inset}`}
      >
        <svg
          viewBox='0 0 10 7'
          className='absolute -bottom-0.5 -left-[5.75px] h-[7px] w-2.5 overflow-visible'
          fill='none'
          stroke='currentColor'
          strokeWidth={1.5}
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <path d='M1 1 L5 6 L9 1' />
        </svg>
      </div>
      <span className='absolute top-0.5 left-1/2 flex h-4 -translate-x-1/2 items-center gap-1 bg-card px-2 text-[11px] whitespace-nowrap'>
        <Repeat className='size-3' />B の終わり → A へ戻る
      </span>
    </div>
  );
}

export function LoopFramePair({ contentId, fileIndex, fps, version, draft, nudge }: Props) {
  const mobile = useIsMobileLayout();
  const frames = useLoopEdgeFrames({ contentId, fileIndex, version, a: draft.a, b: draft.b });
  const layout = mobile ? 'column' : 'row';
  return (
    <div className='flex flex-col gap-2' data-testid='loop-frame-pair'>
      <ReturnArrow mobile={mobile} />
      <div className='grid grid-cols-2 gap-4'>
        <LoopEdgeFrameCard
          edge='a'
          seconds={draft.a}
          frameNumber={frameAt(draft.a, fps)}
          fps={fps}
          url={frames.aUrl}
          loading={frames.aLoading}
          layout={layout}
          mirror
          onNudge={(dir) => nudge('a', dir)}
        />
        <LoopEdgeFrameCard
          edge='b'
          seconds={draft.b}
          frameNumber={frameBefore(draft.b, fps)}
          fps={fps}
          url={frames.bUrl}
          loading={frames.bLoading}
          layout={layout}
          onNudge={(dir) => nudge('b', dir)}
        />
      </div>
    </div>
  );
}
