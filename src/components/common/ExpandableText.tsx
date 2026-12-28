/**
 * 責務: 長文を5行に畳み、はみ出す時だけ本文下の「もっと見る」で全文展開する（改行は保持）。
 * 利用元: CollectedDetailPanel（採録詳細の説明文。案 A = 本文下に開閉ボタン）
 * 依存: なし（useLayoutEffect + ResizeObserver で自身の高さを測るだけ）
 * 注意:
 *   - 畳んだ状態（line-clamp-5）の clientHeight と scrollHeight を比較して切れているか判定する。
 *     展開中（expanded=true）は effect が早期 return し測定自体を行わない
 *     （展開すると line-clamp が外れ scrollHeight === clientHeight になるため、測ると
 *     「切れていない」に上書きされボタンが消えてしまう。畳み直した時に改めて測定する）。
 *   - 幅変化にも追従するため ResizeObserver を張る。jsdom（テスト環境）の ResizeObserver は
 *     setup.ts で no-op モックのため、テストでは useLayoutEffect 側の同期測定に依存する。
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';

interface Props {
  text: string;
  className?: string;
}

export function ExpandableText({ text, className }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (expanded) return;
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      setTruncated(el.scrollHeight > el.clientHeight);
    };
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <div className={cn('flex flex-col items-start gap-1', className)}>
      <p
        ref={ref}
        className={cn('text-sm text-pretty whitespace-pre-line', !expanded && 'line-clamp-5')}
      >
        {text}
      </p>
      {truncated && (
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='self-start text-primary'
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? '閉じる' : 'もっと見る'}
          {expanded ? <ChevronUp /> : <ChevronDown />}
        </Button>
      )}
    </div>
  );
}
