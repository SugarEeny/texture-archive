import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ContentDetail } from '../../types/ui';
import { api } from '../../services/api';
import { buildTaResolveContext } from '../../utils/markdown/buildTaResolveContext';
import { MarkdownBody } from '../content-article/MarkdownBody';

/** 畳んだときの行数と行送り（承認済みデザイン: 14px / 21px × 5 行） */
const COLLAPSED_MAX_HEIGHT_PX = 5 * 21;

/** 行の途中で切れて見えないよう、はみ出す時だけ最後の 1 行を薄くする */
const COLLAPSED_FADE = 'linear-gradient(to bottom, black calc(100% - 21px), transparent)';

function collapsedStyle(overflowing: boolean): CSSProperties {
  const style: CSSProperties = { maxHeight: COLLAPSED_MAX_HEIGHT_PX };
  return overflowing ? { ...style, maskImage: COLLAPSED_FADE } : style;
}

interface Props {
  content: ContentDetail;
}

/**
 * 情報タブ先頭の「紹介文」。Markdown を 5 行で畳み、はみ出す時だけ「続きを読む」を出す。
 * 紹介文が空なら節ごと出さない。
 *
 * はみ出しは実測（scrollHeight > clientHeight）で決める。本文の高さは Markdown の読み込み・
 * 画像・画面幅で変わるので、本文側の ResizeObserver で再判定する。展開中は畳んだ高さを
 * 測れないので、畳んでいた間に得た結果を保つ（ボタンが「閉じる」のまま残る）。
 */
export function DetailDescription({ content }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const expandedRef = useRef(expanded);
  const description = content.description ?? '';
  const hasDescription = description.trim() !== '';

  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  useEffect(() => {
    const box = boxRef.current;
    const inner = innerRef.current;
    if (!box || !inner || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (expandedRef.current) return;
      setOverflowing(box.scrollHeight > box.clientHeight);
    });
    observer.observe(inner);
    observer.observe(box);
    return () => observer.disconnect();
  }, [hasDescription]);

  // identity が変わると react-markdown がツリーごと作り直すので固定する
  // （pageUrl は ?v= のキャッシュバストを保つため api.getContentPageUrl を渡す）
  const ctx = useMemo(() => buildTaResolveContext(content, api.getContentPageUrl), [content]);

  if (!hasDescription) return null;

  return (
    <section aria-labelledby='detail-description-heading'>
      <h3 id='detail-description-heading' className='mb-4 text-base font-semibold'>
        紹介文
      </h3>
      <div className='max-w-[640px]'>
        <div
          ref={boxRef}
          data-testid='detail-description-box'
          className='overflow-hidden text-sm [&>div>div]:text-sm [&_li]:leading-[21px] [&_p]:leading-[21px]'
          style={expanded ? undefined : collapsedStyle(overflowing)}
        >
          <div ref={innerRef}>
            <MarkdownBody body={description} ctx={ctx} />
          </div>
        </div>
        {(overflowing || expanded) && (
          <button
            type='button'
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className='mt-2 text-xs font-medium text-muted-foreground hover:text-foreground'
          >
            {expanded ? '閉じる' : '続きを読む'}
          </button>
        )}
      </div>
    </section>
  );
}
