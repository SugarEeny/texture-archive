import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockPublisherInboxItem } from '../../../test-utils/mockPublisherInboxItem';
import { PublisherInboxRow } from './PublisherInboxRow';

function setup(over: Partial<React.ComponentProps<typeof PublisherInboxRow>> = {}) {
  const onConfirm = vi.fn();
  const onDelete = vi.fn();
  const onToggle = vi.fn();
  const item = createMockPublisherInboxItem({
    profileId: 1,
    name: 'サークルみかん',
    nameReading: 'さーくるみかん',
    platform: 'Fanbox',
    candidate: { id: 5, name: 'みかん', via: 'name' }
  });
  const props = {
    item,
    selection: { id: 5, name: 'みかん', created: false },
    fill: { icon: true, nameReading: true },
    options: [],
    optionsLoaded: true,
    canConfirm: true,
    busy: false,
    error: null,
    onSelect: vi.fn(),
    onCreate: vi.fn(),
    onConfirm,
    onDelete,
    onToggle,
    ...over
  };
  const view = render(<PublisherInboxRow {...props} />);
  return { ...props, user: userEvent.setup(), view };
}

describe('PublisherInboxRow', () => {
  it('名前と読み、サイトのタグを出す', () => {
    setup();
    expect(screen.getByText('サークルみかん')).toBeInTheDocument();
    expect(screen.getByText('さーくるみかん')).toBeInTheDocument();
    expect(screen.getByText('Fanbox')).toBeInTheDocument();
  });

  it('読みが無ければ「読みなし」', () => {
    setup({ item: createMockPublisherInboxItem({ profileId: 2, nameReading: null }) });
    expect(screen.getByText('読みなし')).toBeInTheDocument();
  });

  it('アイコンがあれば img、無ければ名前の頭文字', () => {
    const { view } = setup({
      item: createMockPublisherInboxItem({ profileId: 2, name: 'Zed', iconUrl: '/i.png' })
    });
    expect(view.container.querySelector('img')).toHaveAttribute('src', '/i.png');
    view.unmount();
    setup({ item: createMockPublisherInboxItem({ profileId: 3, name: 'Zed', iconUrl: null }) });
    expect(screen.getByText('Z')).toBeInTheDocument();
  });

  it('反映内容は入る項目名だけ。何も入らなければ空', () => {
    const { view } = setup({ fill: { icon: false, nameReading: true } });
    expect(screen.getByText('読み')).toBeInTheDocument();
    expect(screen.queryByText('アイコン')).toBeNull();
    view.unmount();
    setup({ fill: null });
    expect(screen.queryByText('読み')).toBeNull();
  });

  it('確定ボタンは canConfirm のときだけ押せて、onConfirm(item)', async () => {
    const { user, onConfirm, item } = setup();
    await user.click(screen.getByRole('button', { name: '確定' }));
    expect(onConfirm).toHaveBeenCalledWith(item);
  });

  it('対応先が無い（canConfirm=false）と押せない', () => {
    setup({ canConfirm: false });
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
  });

  it('PC の表と SP の 3 段カードを同じ DOM で切り替える（@max- の表記を確かめる）', () => {
    const { view } = setup();
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toContain("[grid-template-areas:'icon_name_site_target_fill_act']");
    expect(root.className).toContain('@max-4xl:[grid-template-areas:');
    expect(root.className).not.toContain('max-@');
    expect(root.className).toContain('[content-visibility:auto]');
  });

  it('削除ボタンを出し、押すと item つきで要求する', async () => {
    const { user, onDelete, item } = setup();
    await user.click(screen.getByRole('button', { name: '届いたプロフィールを削除' }));
    expect(onDelete).toHaveBeenCalledWith(item);
  });

  it('確定済みの行にも削除ボタンを出す', () => {
    setup({
      item: createMockPublisherInboxItem({
        profileId: 9,
        remembered: { id: 3, name: '本家' }
      }),
      canConfirm: false
    });
    expect(screen.getByRole('button', { name: '届いたプロフィールを削除' })).toBeEnabled();
  });

  it('選択モードでは確定・削除を出さず、チェックで切り替える', async () => {
    const { user, onToggle, item } = setup({ selectMode: true, checked: true });
    expect(screen.queryByRole('button', { name: '確定' })).toBeNull();
    expect(screen.queryByRole('button', { name: '届いたプロフィールを削除' })).toBeNull();
    const box = screen.getByRole('checkbox', { name: 'サークルみかんを選択' });
    expect(box).toBeChecked();
    await user.click(box);
    expect(onToggle).toHaveBeenCalledWith(item);
  });
});
