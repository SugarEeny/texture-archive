import type { ReactNode } from 'react';
import { TabChip } from '../common/TabChip';
import {
  buildDetailTabs,
  resolveActiveDetailTab,
  type DetailTabId,
  type DetailTabSource
} from '../../utils/contentDetailTabs';

interface Props {
  source: DetailTabSource;
  /**
   * タブ id → 中身。**出ないタブのぶんは渡さなくてよい。**
   * タブは作品ごとに増減するので（バリアント・シリーズは概念が無ければ出ない）、
   * 全 id を必須にすると呼び出し側が使われない中身まで組み立てることになる。
   */
  render: Partial<Record<DetailTabId, ReactNode>>;
  /**
   * 押されたタブ。**選択中ではなく「押された」を持つ**のが要で、作品が変わって
   * そのタブが消えたときは `resolveActiveDetailTab` が既定へ落とす。
   * 状態を外に置くのは、左レールの「表示中のバリアント」からバリアントタブを開くため。
   */
  requested: DetailTabId;
  onRequest: (id: DetailTabId) => void;
}

/**
 * 作品詳細のタブ。
 *
 * **非アクティブなタブの中身は描かない。** DOM を減らすのがタブにした目的の一つで、
 * ファイル一覧は数百件になりうる（docs/design_system.md §7.7）。切り替えでスクロール位置と
 * 展開状態が戻るのは許容する。
 *
 * **`role='tab'` は自前で持つ。** shadcn の Tabs でも組めるが、タブバーを狭い画面で
 * 横スクロールさせる作法（`SettingsCategoryNav` と同型）と、件数バッジの出し分けのために
 * 素の button で組む方が短く済む。
 */
export function DetailTabsShell({ source, render, requested, onRequest }: Props) {
  const tabs = buildDetailTabs(source);
  // バリアント・シリーズは件数で消えうる。消えた瞬間に何も出ない状態を作らない
  const active = resolveActiveDetailTab(tabs, requested);

  return (
    <div className='min-w-0 grow'>
      {/* 入り切らないときは折り返す。7タブは 375px の画面で必ず溢れるが、横スクロールだと
          スクロールバーを隠しているぶん「右にまだある」ことが見た目で分からない。
          作品ごとにタブの数が変わる以上、全部見えているほうが探さずに済む。
          帯なので面は敷かない（§6.3）— 下線も持たせず、チップの並びだけで見せる */}
      <div role='tablist' className='flex flex-wrap gap-1'>
        {tabs.map((tab) => (
          <TabChip
            key={tab.id}
            label={tab.label}
            count={tab.count ?? undefined}
            active={tab.id === active}
            onSelect={() => onRequest(tab.id)}
          />
        ))}
      </div>
      <div className='pt-6'>{render[active]}</div>
    </div>
  );
}
