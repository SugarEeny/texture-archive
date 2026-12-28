import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeSelectionBar } from './ViewerAttributeSelectionBar';

function setup(over: Partial<React.ComponentProps<typeof ViewerAttributeSelectionBar>> = {}) {
  const onSelectAll = vi.fn();
  const onClear = vi.fn();
  const onSelectRange = vi.fn();
  const onSweepModeChange = vi.fn();
  render(
    <ViewerAttributeSelectionBar
      count={0}
      totalPages={20}
      onSelectAll={onSelectAll}
      onClear={onClear}
      onSelectRange={onSelectRange}
      showSweepToggle={false}
      sweepMode={false}
      onSweepModeChange={onSweepModeChange}
      {...over}
    />
  );
  return { onSelectAll, onClear, onSelectRange, onSweepModeChange, user: userEvent.setup() };
}

describe('ViewerAttributeSelectionBar', () => {
  it('「選択中 N / M ページ」を表示する（M は totalPages）', () => {
    setup({ count: 3, totalPages: 20 });
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 3 / 20 ページ');
  });

  it('全選択ボタンで onSelectAll が呼ばれる', async () => {
    const { onSelectAll, user } = setup();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('解除ボタンで onClear が呼ばれる', async () => {
    const { onClear, user } = setup({ count: 2 });
    await user.click(screen.getByRole('button', { name: '解除' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('count=0 のとき解除ボタンは disabled', () => {
    setup({ count: 0 });
    expect(screen.getByRole('button', { name: '解除' })).toBeDisabled();
  });

  it('開始 3 / 終了 10 で選択すると onSelectRange(3, 10) が呼ばれる', async () => {
    const { onSelectRange, user } = setup();
    await user.type(screen.getByLabelText('開始ページ'), '3');
    await user.type(screen.getByLabelText('終了ページ'), '10');
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(onSelectRange).toHaveBeenCalledWith(3, 10);
  });

  it('開始 10 / 終了 3（逆順）でもそのまま onSelectRange(10, 3) が呼ばれる', async () => {
    const { onSelectRange, user } = setup();
    await user.type(screen.getByLabelText('開始ページ'), '10');
    await user.type(screen.getByLabelText('終了ページ'), '3');
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(onSelectRange).toHaveBeenCalledWith(10, 3);
  });

  it('どちらかが空欄のとき選択ボタンは disabled', async () => {
    const { user } = setup();
    expect(screen.getByRole('button', { name: '選択' })).toBeDisabled();
    await user.type(screen.getByLabelText('開始ページ'), '3');
    expect(screen.getByRole('button', { name: '選択' })).toBeDisabled();
  });

  it('範囲を選択したあとも入力欄をクリアしない', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('開始ページ'), '3');
    await user.type(screen.getByLabelText('終了ページ'), '10');
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(screen.getByLabelText('開始ページ')).toHaveValue(3);
    expect(screen.getByLabelText('終了ページ')).toHaveValue(10);
  });

  // SP 判定は祖先 ViewerAttributeListBody の @container 幅（jsdom は実レイアウトを計算できないため
  // クラス名で構造上の性質だけ確認する。ImportDialogBody.test.tsx と同じ方針）
  it('SP（@max-3xl）では 2 段に折る', () => {
    setup();
    const root = screen.getByTestId('attribute-selection-bar');
    expect(root.className).toContain('@max-3xl:flex-col');
    expect(root.className).toContain('@max-3xl:items-stretch');

    const leftGroup = root.firstElementChild as HTMLElement;
    expect(leftGroup.className).toContain('@max-3xl:justify-between');

    const rangeRow = screen.getByTestId('attribute-range-row');
    expect(within(rangeRow).getByLabelText('開始ページ').className).toContain('@max-3xl:flex-1');
    expect(within(rangeRow).getByLabelText('終了ページ').className).toContain('@max-3xl:flex-1');
  });

  it('SP のコントロールは 36px（h-9）', () => {
    setup();
    for (const name of ['全選択', '解除', '選択']) {
      expect(screen.getByRole('button', { name }).className).toContain('@max-3xl:h-9');
    }
    expect(screen.getByLabelText('開始ページ').className).toContain('@max-3xl:h-9');
    expect(screen.getByLabelText('終了ページ').className).toContain('@max-3xl:h-9');
  });

  it('showSweepToggle=false ではトグルを描かない', () => {
    setup({ showSweepToggle: false });
    expect(screen.queryByRole('button', { name: 'なぞって選択' })).toBeNull();
  });

  it('showSweepToggle=true でトグルを描き、押すと onSweepModeChange(true) が呼ばれる', async () => {
    const { onSweepModeChange, user } = setup({ showSweepToggle: true, sweepMode: false });
    await user.click(screen.getByRole('button', { name: 'なぞって選択' }));
    expect(onSweepModeChange).toHaveBeenCalledWith(true);
  });

  it('sweepMode=true は aria-pressed と選択中の面を持ち、押すと onSweepModeChange(false) が呼ばれる', async () => {
    const { onSweepModeChange, user } = setup({ showSweepToggle: true, sweepMode: true });
    const toggle = screen.getByRole('button', { name: 'なぞって選択' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle.className).toContain('bg-primary-soft');
    expect(toggle.className).toContain('text-primary');
    await user.click(toggle);
    expect(onSweepModeChange).toHaveBeenCalledWith(false);
  });

  it('トグルはアイコンのみ 36px（size-9）', () => {
    setup({ showSweepToggle: true });
    expect(screen.getByRole('button', { name: 'なぞって選択' }).className).toContain('size-9');
  });
});
