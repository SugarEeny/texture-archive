import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntityPickerHeader } from './EntityPickerHeader';

const CREATOR_TYPES = [
  { id: 'author', name: '作者' },
  { id: 'illustrator', name: 'イラスト' }
];

interface Overrides {
  viewMode?: 'card' | 'compact';
  role?: string;
  creatorTypes?: readonly { id: string; name: string }[];
  resultCount?: number;
}

function setup(overrides: Overrides = {}) {
  const onQueryChange = vi.fn();
  const onViewModeChange = vi.fn();
  const onRoleChange = vi.fn();
  const onClose = vi.fn();
  render(
    <EntityPickerHeader
      title='作者を選ぶ'
      query=''
      onQueryChange={onQueryChange}
      viewMode={overrides.viewMode ?? 'card'}
      onViewModeChange={onViewModeChange}
      role={overrides.role}
      onRoleChange={onRoleChange}
      creatorTypes={overrides.creatorTypes}
      resultCount={overrides.resultCount ?? 12}
      onClose={onClose}
    />
  );
  return { onQueryChange, onViewModeChange, onRoleChange, onClose, user: userEvent.setup() };
}

describe('EntityPickerHeader', () => {
  it('タイトルと結果件数を出す', () => {
    setup({ resultCount: 42 });

    expect(screen.getByText('作者を選ぶ')).toBeInTheDocument();
    expect(screen.getByText('42件')).toBeInTheDocument();
  });

  // 単一選択モードではフッターが出ないため、ここが唯一の明示的な閉じる導線になる
  it('閉じるボタンを押すと onClose が呼ばれる', async () => {
    const { onClose, user } = setup();

    await user.click(screen.getByRole('button', { name: '閉じる' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('検索欄に入力すると onQueryChange が呼ばれる', async () => {
    const { onQueryChange, user } = setup();

    await user.type(screen.getByRole('textbox'), 'あ');

    expect(onQueryChange).toHaveBeenCalledWith('あ');
  });

  it('リスト表示ボタンを押すと "compact" が返る（"list" ではない）', async () => {
    const { onViewModeChange, user } = setup({ viewMode: 'card' });

    await user.click(screen.getByRole('button', { name: 'リスト表示' }));

    expect(onViewModeChange).toHaveBeenCalledWith('compact');
  });

  it('カード表示ボタンを押すと "card" が返る', async () => {
    const { onViewModeChange, user } = setup({ viewMode: 'compact' });

    await user.click(screen.getByRole('button', { name: 'カード表示' }));

    expect(onViewModeChange).toHaveBeenCalledWith('card');
  });

  it('viewMode="compact" はリスト表示ボタンの押下状態として表現される', () => {
    setup({ viewMode: 'compact' });

    expect(screen.getByRole('button', { name: 'リスト表示' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'カード表示' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('creatorTypes が未指定なら役割セレクトを出さない', () => {
    setup();

    expect(screen.queryByLabelText('役割')).not.toBeInTheDocument();
  });

  it('役割を選ぶと onRoleChange にその id を渡す', async () => {
    const { onRoleChange, user } = setup({ creatorTypes: CREATOR_TYPES, role: 'author' });

    await user.click(screen.getByLabelText('役割'));
    await user.click(await screen.findByRole('option', { name: 'イラスト' }));

    expect(onRoleChange).toHaveBeenCalledWith('illustrator');
  });

  // UnifiedModal は backdrop z-[60] / カード z-[70]。既定の z-50 のままだと候補がカードの
  // 背後に開いて見えず、次のクリックが backdrop に当たってモーダルごと閉じる
  it('役割の候補リストはモーダル（z-[70]）より前面に開く', async () => {
    const { user } = setup({ creatorTypes: CREATOR_TYPES, role: 'author' });

    await user.click(screen.getByLabelText('役割'));

    expect(await screen.findByRole('listbox')).toHaveClass('z-[80]');
  });
});
