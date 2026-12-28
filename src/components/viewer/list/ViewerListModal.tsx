import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../../UnifiedModal';
import { TabChip } from '../../common/TabChip';
import { SwipeTabPanels } from '../../common/SwipeTabPanels';
import { ViewerListTabSkeleton } from './ViewerListTabSkeleton';

interface TabDef {
  key: string;
  label: string;
  count?: number;
  content: ReactNode;
  /** 横スワイプ中に隣のタブの位置へ描く軽量な見た目。省略時はサムネ格子のスケルトン */
  preview?: ReactNode;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tabs: TabDef[];
  activeTab: string;
  onTabChange: (key: string) => void;
}

/** ギャラリーモーダル: タブ切替可能な一覧シェル（ページ一覧 / ブックマーク一覧 / ファイル一覧）。 */
export function ViewerListModal({ open, onOpenChange, tabs, activeTab, onTabChange }: Props) {
  // 出し分けで消えるタブ（目次など）を開いたまま別作品へ切り替わると
  // activeTab だけが残り得るため、見つからなければ先頭へフォールバックする
  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeTab)
  );

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      // @container: タブ帯の畳み方（折り返し / 横スクロール）はビューポートでなくモーダル自身の幅で決める
      className='@container w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
      animation='fade'
    >
      <div className='flex shrink-0 items-center border-b border-border px-4 py-3'>
        <DialogPrimitive.Title className='flex-1 text-sm font-semibold'>
          ギャラリー
        </DialogPrimitive.Title>
        <button
          type='button'
          title='閉じる'
          onClick={() => onOpenChange(false)}
          className='rounded-sm p-1 hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      {/* 帯には面を敷かない（§6.3）。border-b だけで内容と分ける。PC は溢れたら折り返す（§7.7.1）。
          モーダル幅が 48rem 未満（SP など）では 1 行 + 横スクロールにし、スクロールバーを隠す代わりに
          右端 24px のフェードで「まだある」を示す（§7.7.1 の例外。前例 ContentCardInfo）。
          no-scrollbar は index.css の素のクラスで変種を付けられないため無条件（PC は溢れない） */}
      <div
        role='tablist'
        className='flex flex-wrap shrink-0 gap-1 border-b border-border px-4 py-2 no-scrollbar @max-3xl:flex-nowrap @max-3xl:overflow-x-auto @max-3xl:[mask-image:linear-gradient(to_right,black_calc(100%_-_24px),transparent)]'
      >
        {tabs.map((tab) => (
          <TabChip
            key={tab.key}
            label={tab.label}
            count={tab.count}
            active={tab.key === activeTab}
            onSelect={() => onTabChange(tab.key)}
          />
        ))}
        {/* 末尾のスペーサー: スクロール容器の右 padding はブラウザで扱いが揺れるので、
            最後のチップがフェードに隠れないよう実体で余白を作る */}
        <span aria-hidden='true' className='hidden w-4 shrink-0 @max-3xl:block' />
      </div>
      <SwipeTabPanels
        activeIndex={activeIndex}
        count={tabs.length}
        onChange={(i) => onTabChange(tabs[i].key)}
        renderPanel={(i) => tabs[i]?.content}
        // 隣のタブは本物を描かない（サムネの読み込みを起こさない）
        renderPreview={(i) => tabs[i]?.preview ?? <ViewerListTabSkeleton />}
        className='flex-1'
      />
    </UnifiedModal>
  );
}
