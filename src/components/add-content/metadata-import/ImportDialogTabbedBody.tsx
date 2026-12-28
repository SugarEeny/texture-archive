import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { TabChip } from '../../common/TabChip';
import type { ImportDialogTab } from './useImportDialogTabs';

interface Props {
  /** 要確認セクション */
  review: ReactNode;
  /** そのまま入るセクション */
  ready: ReactNode;
  /** 採録との紐付けセクション（採録由来でなければ null） */
  collected: ReactNode | null;
  /** 記事プレビューのパネル */
  article: ReactNode;
  tab: ImportDialogTab;
  /** 記事タブを一度開くまで記事パネルを描かない */
  articleSeen: boolean;
  /** 記事に取り込まれない参照がある（タブに警告アイコンを添える） */
  articleWarn: boolean;
  onSelect: (tab: ImportDialogTab) => void;
}

const WARN_ICON = (
  <TriangleAlert
    aria-label='取り込まれない参照があります'
    role='img'
    className='size-3.5 text-warning'
  />
);

/**
 * 記事本文のある採録のダイアログ本文（ImportDialogBody のタブ版）。構造は同じで、
 * 列に分けるかどうかはモーダル自身の幅（`@3xl`）で決める。出し分けは CSS だけで、幅は測らない。
 * - PC（@3xl 以上）: 左 要確認 | 右 [そのまま入る / 記事プレビュー] のタブ
 * - SP: 要確認 / そのまま入る / 記事 の 3 タブを 1 枚ずつ（帯は 1 行 + 横スクロール + 右端フェード）
 * パネルはアンマウントしない（切替で入力途中の状態を失わない）。記事だけは初回表示まで描かない
 * タブ帯はスクロール領域の上端に貼り付ける（SP = 本文全体・PC = 右の列）。SP は帯の右端フェードが
 * 背景ごと透けないよう外枠に面を敷く。PC の右の列は pt-4 を持つので、sticky が padding の内側に
 * 貼り付いて隙間から本文が覗かないよう -top-4 と -mt-4 pt-4 で余白ごと帯に含める
 */
export function ImportDialogTabbedBody({
  review,
  ready,
  collected,
  article,
  tab,
  articleSeen,
  articleWarn,
  onSelect
}: Props) {
  const trailing = articleWarn ? WARN_ICON : undefined;
  const readyClass = tab === 'ready' ? 'block' : tab === 'items' ? 'hidden @3xl:block' : 'hidden';
  return (
    <div
      data-testid='import-dialog-body'
      className='flex min-h-0 flex-1 flex-col overflow-y-auto @3xl:flex-row @3xl:overflow-hidden'
    >
      <div className='sticky top-0 z-10 -mb-2 shrink-0 bg-card pb-2 @3xl:hidden'>
        <div
          role='tablist'
          aria-label='表示する内容'
          data-testid='import-tabs-sp'
          className='flex shrink-0 gap-1 overflow-x-auto px-5 pt-3 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] @3xl:hidden'
        >
          <TabChip
            id='import-tab-sp-items'
            controls='import-panel-items'
            label='要確認'
            active={tab === 'items'}
            onSelect={() => onSelect('items')}
          />
          <TabChip
            id='import-tab-sp-ready'
            controls='import-panel-ready'
            label='そのまま入る'
            active={tab === 'ready'}
            onSelect={() => onSelect('ready')}
          />
          <TabChip
            id='import-tab-sp-article'
            controls='import-panel-article'
            label='記事'
            trailing={trailing}
            active={tab === 'article'}
            onSelect={() => onSelect('article')}
          />
          <span aria-hidden='true' className='w-6 shrink-0' />
        </div>
      </div>
      <div
        role='tabpanel'
        id='import-panel-items'
        aria-labelledby='import-tab-sp-items'
        data-testid='import-dialog-left'
        className={`shrink-0 flex-col gap-4 px-5 py-4 @3xl:flex @3xl:w-96 @3xl:overflow-y-auto @3xl:border-r @3xl:border-border ${tab === 'items' ? 'flex' : 'hidden'}`}
      >
        {review}
        {collected}
      </div>
      <div
        data-testid='import-dialog-right'
        className={`px-5 pb-4 @3xl:block @3xl:min-w-0 @3xl:flex-1 @3xl:overflow-y-auto @3xl:pt-4 ${tab === 'items' ? 'hidden' : 'block pt-3'}`}
      >
        <div
          role='tablist'
          aria-label='右の表示'
          data-testid='import-tabs-pc'
          className='sticky -top-4 z-10 -mt-4 mb-1 hidden gap-1 bg-card pt-4 pb-2 @3xl:flex'
        >
          <TabChip
            id='import-tab-pc-ready'
            controls='import-panel-ready'
            label='そのまま入る'
            active={tab !== 'article'}
            onSelect={() => onSelect('ready')}
          />
          <TabChip
            id='import-tab-pc-article'
            controls='import-panel-article'
            label='記事プレビュー'
            trailing={trailing}
            active={tab === 'article'}
            onSelect={() => onSelect('article')}
          />
        </div>
        <div
          role='tabpanel'
          id='import-panel-ready'
          aria-labelledby='import-tab-sp-ready'
          data-testid='import-panel-ready'
          className={readyClass}
        >
          {ready}
        </div>
        <div
          role='tabpanel'
          id='import-panel-article'
          aria-labelledby='import-tab-sp-article'
          data-testid='import-panel-article'
          className={tab === 'article' ? 'block' : 'hidden'}
        >
          {articleSeen ? article : null}
        </div>
      </div>
    </div>
  );
}
