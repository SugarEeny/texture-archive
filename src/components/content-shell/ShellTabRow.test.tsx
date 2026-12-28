import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShellTabRow } from './ShellTabRow';
import { makeShellTab } from './shellTabFixtures';

const tabs = [
  makeShellTab(),
  makeShellTab({
    key: 'slot:v1',
    id: { kind: 'slot', slotId: 'v1' },
    type: 'variant',
    label: 'variant1',
    placeholder: 'variant1',
    removable: true
  })
];

function setup(variant: 'wide' | 'narrow' = 'wide') {
  const handlers = {
    onSelect: vi.fn(),
    onRemove: vi.fn(),
    onLabelChange: vi.fn(),
    onLabelReset: vi.fn(),
    onAddVariant: vi.fn(),
    onAddArticle: vi.fn()
  };
  render(
    <ShellTabRow
      tabs={tabs}
      selectedKey='slot:main'
      variant={variant}
      trailing={<button type='button'>採録から取り込む</button>}
      {...handlers}
    />
  );
  return handlers;
}

describe('ShellTabRow', () => {
  it('tablist の中にタブが並び、選択中だけ aria-selected', () => {
    setup();
    const list = screen.getByRole('tablist');
    const items = screen.getAllByRole('tab');
    expect(items).toHaveLength(2);
    expect(list).toContainElement(items[0]);
    expect(items[0]).toHaveAttribute('aria-selected', 'true');
    expect(items[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('タブを押すと key で onSelect が呼ばれる', async () => {
    const h = setup();
    await userEvent.click(screen.getByRole('tab', { name: 'variant1' }));
    expect(h.onSelect).toHaveBeenCalledWith('slot:v1');
  });

  it('trailing を右端に出す', () => {
    setup();
    expect(screen.getByRole('button', { name: '採録から取り込む' })).toBeInTheDocument();
  });

  it('wide は折り返し、narrow は横スクロール + フェード', () => {
    setup('wide');
    expect(screen.getByRole('tablist')).toHaveClass('flex-wrap');
    expect(screen.getByRole('tablist')).not.toHaveClass('overflow-x-auto');
  });

  it('narrow は折り返さず横スクロール + フェード', () => {
    setup('narrow');
    const list = screen.getByRole('tablist');
    expect(list).toHaveClass('flex-nowrap', 'overflow-x-auto');
    expect(list.className).toMatch(/mask-image/);
  });

  it('narrow は角丸のカードでなく、下に枠線 1 本の行（padding 6px 8px）', () => {
    setup('narrow');
    const row = screen.getByRole('tablist').parentElement!;
    expect(row).toHaveClass('border-b', 'px-2', 'py-1.5');
    expect(row).not.toHaveClass('rounded-xl');
  });

  it('+ メニューから差分と記事を追加できる', async () => {
    const h = setup();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
    expect(h.onAddArticle).toHaveBeenCalled();
  });
});

describe('ShellTabRow の「本体にする」', () => {
  it('選択中のバリアントのタブの「⋯」から onPromote が key で呼ばれる', async () => {
    const onPromote = vi.fn();
    render(
      <ShellTabRow
        tabs={[
          makeShellTab(),
          makeShellTab({
            key: 'slot:v1',
            id: { kind: 'slot', slotId: 'v1' },
            type: 'variant',
            label: 'variant1',
            placeholder: 'variant1',
            removable: true,
            promoteContentId: 5
          })
        ]}
        selectedKey='slot:v1'
        variant='wide'
        onSelect={vi.fn()}
        onRemove={vi.fn()}
        onLabelChange={vi.fn()}
        onLabelReset={vi.fn()}
        onAddVariant={vi.fn()}
        onAddArticle={vi.fn()}
        onPromote={onPromote}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: '本体にする' }));
    expect(onPromote).toHaveBeenCalledWith('slot:v1');
  });
});
