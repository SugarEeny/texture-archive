/**
 * 責務: 長い名前を、はみ出している時だけ横に流して見せる（それ以外は truncate の省略表示）
 * 利用元: ミニプレイヤー・音声ビューアー・キューの行などの題名
 * 注意: 測るのは truncate の本文（useTextOverflow）。流す写しは別の aria-hidden な層に置き測定に混ぜない。
 * hover は自分の :hover / :focus-within か、祖先の `[data-marquee-hover]` の :hover（行全体）で動く。
 * 視差効果を減らす設定（motion-reduce）では常に truncate。
 */
import { useRef, type CSSProperties } from 'react';
import { useTextOverflow } from '@/hooks/useTextOverflow';
import { MARQUEE_GAP_PX, marqueeTiming } from '@/utils/marquee';
import { cn } from '@/lib/utils';

type MarqueeTag = 'span' | 'p' | 'h1' | 'div';

interface MarqueeTextProps {
  text: string;
  mode?: 'loop' | 'hover';
  /** 文字側の text-* / font-* など（本文にも写しにも付く） */
  className?: string;
  as?: MarqueeTag;
  /** 外枠（幅・余白など配置まわり）に足すクラス */
  wrapperClassName?: string;
}

const ANIMATION = '[animation:marquee_var(--marquee-duration)_linear_infinite]';
// Tailwind は完全な文字列を静的に拾うので、hover 用のクラスは展開済みで書く
const HOVER_BASE_OFF =
  'group-hover/marquee:opacity-0 group-focus-within/marquee:opacity-0 [[data-marquee-hover]:hover_&]:opacity-0';
const HOVER_LAYER_ON =
  'opacity-0 group-hover/marquee:opacity-100 group-focus-within/marquee:opacity-100 [[data-marquee-hover]:hover_&]:opacity-100';
const HOVER_ANIM =
  'group-hover/marquee:[animation:marquee_var(--marquee-duration)_linear_infinite] group-focus-within/marquee:[animation:marquee_var(--marquee-duration)_linear_infinite] [[data-marquee-hover]:hover_&]:[animation:marquee_var(--marquee-duration)_linear_infinite]';

export function MarqueeText({
  text,
  mode = 'loop',
  className,
  as = 'span',
  wrapperClassName
}: MarqueeTextProps) {
  const Tag = as;
  const baseRef = useRef<HTMLSpanElement>(null);
  const { overflowing, scrollWidth } = useTextOverflow(baseRef, text);
  // 本文 + 間隔 だけ流すと写しが先頭位置に来る（継ぎ目なし）
  const shift = scrollWidth + MARQUEE_GAP_PX;
  const timing = overflowing ? marqueeTiming(shift) : null;
  const isLoop = mode === 'loop';

  const style = timing
    ? ({
        '--marquee-duration': `${timing.durationSec.toFixed(2)}s`,
        '--marquee-pause': (timing.pausePercent / 100).toFixed(4),
        '--marquee-shift': `-${shift}px`
      } as CSSProperties)
    : undefined;

  return (
    <Tag className={cn('group/marquee relative block min-w-0 overflow-hidden', wrapperClassName)}>
      <span
        ref={baseRef}
        data-marquee-base
        className={cn(
          'block truncate',
          className,
          timing && (isLoop ? 'opacity-0 motion-reduce:opacity-100' : HOVER_BASE_OFF),
          timing && !isLoop && 'motion-reduce:!opacity-100'
        )}
      >
        {text}
      </span>
      {timing && (
        <span
          aria-hidden='true'
          data-marquee-layer
          style={style}
          className={cn(
            // 端のフェード（mask）は .marquee-layer（index.css）。左端は流れている間だけ付く
            'marquee-layer pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden',
            isLoop ? ANIMATION : [HOVER_LAYER_ON, HOVER_ANIM]
          )}
        >
          <span
            className={cn(
              'marquee-track flex w-max whitespace-nowrap will-change-transform',
              className
            )}
          >
            <span>{text}</span>
            <span aria-hidden='true' style={{ width: MARQUEE_GAP_PX }} className='shrink-0' />
            <span aria-hidden='true'>{text}</span>
          </span>
        </span>
      )}
    </Tag>
  );
}
