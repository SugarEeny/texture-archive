import { useState, type ReactNode } from 'react';
import { TabChip } from '../../common/TabChip';

type Tab = 'detail' | 'article';

interface Props {
  /** 記事本文の文字数（タブ見出しの添え物） */
  articleLength: number;
  detail: ReactNode;
  article: ReactNode;
}

/**
 * 採録の右パネルの「詳細 / 記事」タブ。TabChip + role=tablist（DetailTabsShell と同じ作り）。
 * 記事は一度開くまで描かず、開いた後は隠すだけ（再パースと画像の再読み込みを避ける）。
 * 採録の切替で詳細に戻すのは呼び出し側が `key={item.id}` で作り直す。
 * SP でも崩れないよう、帯は 1 行のまま横スクロールにする。
 * 帯はスクロール領域（PC は右の列・SP は全画面詳細の本文）の上端に貼り付け、記事を読み進めても
 * 詳細へ戻れるようにする。面は SP が背景・PC がカード。py-2 は本文が帯の直下へ潜る余白で、
 * 外側の負マージンで流れの中の間隔は据え置く。sticky はスクロール領域の padding の内側に貼り付くので、
 * SP は CollectedDetailScreen の本文の py-4 ぶん -top-4 で持ち上げる（隙間から本文が覗かないように）
 */
export function CollectedDetailTabs({ articleLength, detail, article }: Props) {
  const [tab, setTab] = useState<Tab>('detail');
  const [articleSeen, setArticleSeen] = useState(false);

  const select = (next: Tab) => {
    if (next === 'article') setArticleSeen(true);
    setTab(next);
  };

  return (
    <div className='flex min-w-0 flex-col gap-6'>
      <div
        role='tablist'
        className='sticky -top-4 z-10 -mt-2 -mb-4 flex gap-1 overflow-x-auto bg-background py-2 lg:top-0 lg:bg-card'
      >
        <TabChip label='詳細' active={tab === 'detail'} onSelect={() => select('detail')} />
        <TabChip
          label='記事'
          active={tab === 'article'}
          onSelect={() => select('article')}
          trailing={
            <span className='text-[11px] font-medium tabular-nums'>
              {articleLength.toLocaleString('ja-JP')} 文字
            </span>
          }
        />
      </div>
      <div hidden={tab !== 'detail'} className='flex flex-col gap-6'>
        {detail}
      </div>
      {articleSeen && <div hidden={tab !== 'article'}>{article}</div>}
    </div>
  );
}
