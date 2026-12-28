import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportDialogTabbedBody } from './ImportDialogTabbedBody';
import type { ImportDialogTab } from './useImportDialogTabs';

function setup(over: Partial<Parameters<typeof ImportDialogTabbedBody>[0]> = {}) {
  const onSelect = vi.fn();
  render(
    <ImportDialogTabbedBody
      review={<p>要確認の中身</p>}
      ready={<p>そのまま入るの中身</p>}
      collected={<p>紐付け</p>}
      article={<p>記事の中身</p>}
      tab='items'
      articleSeen={false}
      articleWarn={false}
      onSelect={onSelect}
      {...over}
    />
  );
  return onSelect;
}

describe('ImportDialogTabbedBody', () => {
  it('SP は 3 タブ、PC は 2 タブ（出し分けは CSS のクラス）', () => {
    setup();
    const sp = screen.getByTestId('import-tabs-sp');
    const pc = screen.getByTestId('import-tabs-pc');
    expect(sp).toHaveClass('@3xl:hidden');
    expect(pc).toHaveClass('hidden', '@3xl:flex');
    expect(
      within(sp)
        .getAllByRole('tab')
        .map((t) => t.textContent)
    ).toEqual(['要確認', 'そのまま入る', '記事']);
    expect(
      within(pc)
        .getAllByRole('tab')
        .map((t) => t.textContent)
    ).toEqual(['そのまま入る', '記事プレビュー']);
  });

  it('タブを押すと onSelect に種類を渡す', async () => {
    const onSelect = setup();
    await userEvent.click(
      within(screen.getByTestId('import-tabs-sp')).getByRole('tab', { name: '記事' })
    );
    await userEvent.click(
      within(screen.getByTestId('import-tabs-pc')).getByRole('tab', { name: 'そのまま入る' })
    );
    expect(onSelect.mock.calls).toEqual([['article'], ['ready']]);
  });

  const cases: [ImportDialogTab, string, string, string][] = [
    // tab, 左, ready, article のクラス
    ['items', 'flex', 'hidden @3xl:block', 'hidden'],
    ['ready', 'hidden', 'block', 'hidden'],
    ['article', 'hidden', 'hidden', 'block']
  ];
  it.each(cases)('tab=%s のパネルの出し分け', (tab, left, ready, article) => {
    setup({ tab, articleSeen: true });
    expect(screen.getByTestId('import-dialog-left').className.split(' ')).toContain(
      left.split(' ')[0]
    );
    expect(screen.getByTestId('import-panel-ready')).toHaveClass(...ready.split(' '));
    expect(screen.getByTestId('import-panel-article')).toHaveClass(article);
  });

  it('パネルはアンマウントしない。記事は一度開くまで描かない', () => {
    setup();
    expect(screen.getByText('要確認の中身')).toBeInTheDocument();
    expect(screen.getByText('そのまま入るの中身')).toBeInTheDocument();
    expect(screen.queryByText('記事の中身')).toBeNull();
  });

  it('articleSeen なら記事を描く', () => {
    setup({ tab: 'article', articleSeen: true });
    expect(screen.getByText('記事の中身')).toBeInTheDocument();
  });

  it('articleWarn のときだけ両方の記事タブに警告アイコン', () => {
    setup({ articleWarn: true });
    expect(screen.getAllByRole('img', { name: '取り込まれない参照があります' })).toHaveLength(2);
  });

  it('警告が無ければアイコンも無い', () => {
    setup();
    expect(screen.queryByRole('img', { name: '取り込まれない参照があります' })).toBeNull();
  });
});
