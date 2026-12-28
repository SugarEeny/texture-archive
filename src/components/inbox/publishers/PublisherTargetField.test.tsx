import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockPublisherInboxItem } from '../../../test-utils/mockPublisherInboxItem';
import { PublisherTargetField } from './PublisherTargetField';

const nameCand = { id: 1, name: 'サークルみかん', via: 'name' as const };
const aliasCand = { id: 1, name: 'サークルみかん', via: 'alias' as const };
const sel = (id: number, created = false) => ({ id, name: `P${id}`, created });

function setup(over: Partial<React.ComponentProps<typeof PublisherTargetField>> = {}) {
  const onCreate = vi.fn();
  const onSelect = vi.fn();
  render(
    <PublisherTargetField
      item={createMockPublisherInboxItem({ profileId: 1, name: '届いた名前' })}
      selection={null}
      options={[]}
      optionsLoaded
      onSelect={onSelect}
      onCreate={onCreate}
      {...over}
    />
  );
  return { onCreate, onSelect, user: userEvent.setup() };
}

describe('PublisherTargetField', () => {
  it('本名で一致した行は選択欄の下に「本名で一致」', () => {
    const item = createMockPublisherInboxItem({ profileId: 1, candidate: nameCand });
    setup({ item, selection: sel(1) });
    expect(screen.getByText('本名で一致')).toBeInTheDocument();
    expect(screen.queryByText(/別名:/)).toBeNull();
    expect(screen.queryByRole('button', { name: /で作る/ })).toBeNull();
  });

  it('別名で一致した行は「別名で一致」と、選択欄の中に「別名: <届いた名前>」', () => {
    const item = createMockPublisherInboxItem({
      profileId: 1,
      name: '届いた名前',
      candidate: aliasCand
    });
    setup({ item, selection: sel(1) });
    expect(screen.getByText('別名で一致')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('別名: 届いた名前');
  });

  it('確定済みの行は「確定済み」', () => {
    const item = createMockPublisherInboxItem({ profileId: 1, remembered: { id: 1, name: 'P1' } });
    setup({ item, selection: sel(1) });
    expect(screen.getByText('確定済み')).toBeInTheDocument();
  });

  it('作った行は「新しく作成」', () => {
    setup({ selection: sel(9, true) });
    expect(screen.getByText('新しく作成')).toBeInTheDocument();
  });

  it('候補なし・未選択は作成ボタンと警告の注記。押すと onCreate', async () => {
    const { onCreate, user } = setup();
    expect(screen.getByText('候補なし。選ぶと確定')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '「届いた名前」で作る' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('候補なしでも選んだ後は作成ボタンを出さない', () => {
    setup({ selection: sel(5) });
    expect(screen.queryByRole('button', { name: /で作る/ })).toBeNull();
    expect(screen.queryByText('候補なし。選ぶと確定')).toBeNull();
  });

  it('候補があるなら未選択でも作成ボタンは出さない', () => {
    const item = createMockPublisherInboxItem({ profileId: 1, candidate: nameCand });
    setup({ item, selection: null });
    expect(screen.queryByRole('button', { name: /で作る/ })).toBeNull();
  });

  it('作成中・disabled は作成ボタンを押せない', () => {
    setup({ creating: true });
    expect(screen.getByRole('button', { name: '「届いた名前」で作る' })).toBeDisabled();
  });

  it('行のエラーを出す', () => {
    setup({ error: '同じ名前があります' });
    expect(screen.getByText('同じ名前があります')).toBeInTheDocument();
  });
});
