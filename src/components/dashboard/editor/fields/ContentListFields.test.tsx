import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContentListFields } from './ContentListFields';
import { addWidget, updateWidget } from '../../../../utils/dashboardFactory';
import { widgetSummary } from '../../../../utils/dashboardLayers';
import type { ContentListWidget, DashboardBody } from '../../../../types/dashboard';

const COLS = 24;
const EMPTY: DashboardBody = { groups: [] };
const DISPLAYS = ['card', 'tile', 'row'] as const;

/** 既定のウィジェットを実データとして作り、表示形式だけ差し替える（手組みの mock を避ける） */
function widgetOf(display: ContentListWidget['display']): ContentListWidget {
  const base = addWidget(EMPTY, 'content-list', null, COLS);
  const id = base.groups[0].widgets[0].id;
  const widget = updateWidget(base, id, { display }).groups[0].widgets[0];
  if (widget.type !== 'content-list') throw new Error('作品リスト以外が作られた');
  return widget;
}

describe('ContentListFields: レイヤー一覧との呼び名', () => {
  // dashboardLayers は「要約に出す語は表示形式の選択肢と同じ語」と宣言しているが、語は
  // 両側に別々に書かれている。片方だけ変えると一覧と設定欄で呼び名が食い違い、どの設定を
  // 要約しているのか読み手が対応付けられなくなるので、**要約の語で選択肢を押せる**ことを
  // 機械で固定する（語だけでなく「語 ↔ 値」の対応まで見られる）。
  it.each(DISPLAYS)('表示形式 %s の要約の語で、その選択肢を押せる', async (display) => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onPatch = vi.fn();
    // 選択済みの選択肢は押しても onChange が起きないので、必ず別の値から始める
    const from = DISPLAYS.find((d) => d !== display)!;
    render(<ContentListFields widget={widgetOf(from)} onPatch={onPatch} />);

    const word = widgetSummary(widgetOf(display));
    await user.click(screen.getByRole('radio', { name: new RegExp(`^${word}`) }));

    expect(onPatch).toHaveBeenCalledWith({ display });
  });
});
