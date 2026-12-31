import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NewTagDialog } from './NewTagDialog';
import type { TagSuggestion } from '../../services/api';

const allTags: TagSuggestion[] = [
  {
    id: 1,
    name: 'ジャンル',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    aliases: [],
    usageCount: 0
  }
];

type Props = Parameters<typeof NewTagDialog>[0];

function renderDialog(overrides: Partial<Props> = {}) {
  const props: Props = {
    open: true,
    initialName: '百合',
    categories: [],
    allTags,
    onConfirm: vi.fn().mockResolvedValue(undefined),
    onCancel: vi.fn(),
    ...overrides
  };
  const utils = render(<NewTagDialog {...props} />);
  const rerender = (next: Partial<Props>) => utils.rerender(<NewTagDialog {...props} {...next} />);
  return { ...utils, props, rerender };
}

describe('NewTagDialog', () => {
  it('作成に成功して閉じた後、別の名前で開き直すとボタンが「作成して追加」に戻る', async () => {
    const { rerender } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: '作成して追加' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '作成中...' })).toBeDisabled());

    // 親は成功時に閉じる（useTagForm の setNewTagDialog(null)）。ダイアログ自体は常時マウント
    rerender({ open: false, initialName: '' });
    rerender({ open: true, initialName: 'SF' });

    expect(screen.getByDisplayValue('SF')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作成して追加' })).toBeEnabled();
  });

  it('開き直したとき、前回選んだ親タグが残っていない', () => {
    const { rerender } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: '+ ジャンル' }));
    expect(screen.getByLabelText('ジャンル を削除')).toBeInTheDocument();

    rerender({ open: false, initialName: '' });
    rerender({ open: true, initialName: 'SF' });

    expect(screen.queryByLabelText('ジャンル を削除')).not.toBeInTheDocument();
    expect(screen.getByText('親タグなし')).toBeInTheDocument();
  });

  it('作成に失敗するとダイアログ内にエラーを出し、ボタンを戻す', async () => {
    renderDialog({ onConfirm: vi.fn().mockRejectedValue(new Error('409')) });
    fireEvent.click(screen.getByRole('button', { name: '作成して追加' }));

    expect(await screen.findByText('タグの作成に失敗しました')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作成して追加' })).toBeEnabled();
  });

  it('選択済みの親タグを押すと外れ、親なしで作成される', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    renderDialog({ onConfirm });
    fireEvent.click(screen.getByRole('button', { name: '+ ジャンル' }));
    fireEvent.click(screen.getByLabelText('ジャンル を削除'));
    fireEvent.click(screen.getByRole('button', { name: '作成して追加' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('百合', null, []));
  });

  it('入力したタグ名・カテゴリ・親タグで onConfirm を呼ぶ', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    renderDialog({ onConfirm });
    fireEvent.change(screen.getByDisplayValue('百合'), { target: { value: ' 百合2 ' } });
    fireEvent.click(screen.getByRole('button', { name: '+ ジャンル' }));
    fireEvent.click(screen.getByRole('button', { name: '作成して追加' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('百合2', null, [1]));
  });
});
