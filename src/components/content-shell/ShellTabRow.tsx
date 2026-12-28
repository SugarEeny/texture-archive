import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { ShellTab } from '../../utils/shellTabs';
import { ShellAddMenu } from './ShellAddMenu';
import { ShellTabButton, type ShellTabHandlers } from './ShellTabButton';

interface Props extends ShellTabHandlers {
  tabs: readonly ShellTab[];
  selectedKey: string;
  onAddVariant: () => void;
  onAddArticle: () => void;
  /** 「+」の右に並べる要素（採録から取り込む 等） */
  trailing?: ReactNode;
  /** wide = PC（折り返す）/ narrow = SP（横スクロール + 右端のフェード） */
  variant: 'wide' | 'narrow';
  /** 「本体にする」を選べない理由（編集ページの未保存の変更）。タブごとには変えない */
  promoteDisabledReason?: string | null;
}

/** 選択中のタブが見える位置へ寄せる（横スクロールの narrow 用） */
function useRevealSelected(selectedKey: string, enabled: boolean) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled) return;
    const target = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[data-tab-key]') ?? []
    ).find((el) => el.dataset.tabKey === selectedKey);
    target?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [selectedKey, enabled]);
  return listRef;
}

const FADE = '[mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)]';

/** 左右の列をまたぐ全幅のタブ行（案 B）。「+」と trailing は 1 段目の右に固定する */
export function ShellTabRow({
  tabs,
  selectedKey,
  onAddVariant,
  onAddArticle,
  trailing,
  variant,
  promoteDisabledReason,
  ...handlers
}: Props) {
  const listRef = useRevealSelected(selectedKey, variant === 'narrow');
  return (
    <div
      className={cn(
        'flex gap-1',
        variant === 'wide'
          ? 'items-start rounded-xl border border-border bg-card px-3 py-2'
          : 'items-center border-b border-border px-2 py-1.5'
      )}
    >
      <div
        ref={listRef}
        role='tablist'
        className={cn(
          'flex min-w-0 flex-1 gap-1',
          variant === 'wide' ? 'flex-wrap' : cn('flex-nowrap overflow-x-auto ta-no-scrollbar', FADE)
        )}
      >
        {tabs.map((tab) => (
          <ShellTabButton
            key={tab.key}
            tab={tab}
            selected={tab.key === selectedKey}
            promoteDisabledReason={promoteDisabledReason}
            {...handlers}
          />
        ))}
      </div>
      <div className='flex shrink-0 items-center'>
        <ShellAddMenu onAddVariant={onAddVariant} onAddArticle={onAddArticle} />
        {trailing && (
          <>
            <span aria-hidden className='mx-1.5 h-5 w-px bg-border' />
            {trailing}
          </>
        )}
      </div>
    </div>
  );
}
