import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntitySuggestionItem } from '@/services/api/types';
import { EntityPickerFooter } from './EntityPickerFooter';

function item(id: number, name: string): EntitySuggestionItem {
  return {
    id,
    name,
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: 0,
    countsByContentType: {},
    aliases: []
  };
}

const SELECTED = [item(1, 'あかり'), item(2, 'いおり')];

interface Overrides {
  selected?: EntitySuggestionItem[];
  disabled?: boolean;
}

function setup(overrides: Overrides = {}) {
  const onRemove = vi.fn();
  const onCommitAndClose = vi.fn();
  const onCommitAndContinue = vi.fn();
  render(
    <EntityPickerFooter
      selected={overrides.selected ?? SELECTED}
      onRemove={onRemove}
      onCommitAndClose={onCommitAndClose}
      onCommitAndContinue={onCommitAndContinue}
      disabled={overrides.disabled}
    />
  );
  return { onRemove, onCommitAndClose, onCommitAndContinue };
}

describe('EntityPickerFooter', () => {
  it('選択済みをチップで並べる', () => {
    setup();

    expect(screen.getByRole('button', { name: 'あかり を選択から外す' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'いおり を選択から外す' })).toBeInTheDocument();
  });

  it('チップをクリックすると onRemove に id を渡す', async () => {
    const { onRemove } = setup();

    await userEvent.click(screen.getByRole('button', { name: 'いおり を選択から外す' }));

    expect(onRemove).toHaveBeenCalledWith(2);
  });

  it('「追加して閉じる」で onCommitAndClose を呼ぶ', async () => {
    const { onCommitAndClose, onCommitAndContinue } = setup();

    await userEvent.click(screen.getByRole('button', { name: '追加して閉じる' }));

    expect(onCommitAndClose).toHaveBeenCalledTimes(1);
    expect(onCommitAndContinue).not.toHaveBeenCalled();
  });

  it('「追加して続ける」で onCommitAndContinue を呼ぶ', async () => {
    const { onCommitAndClose, onCommitAndContinue } = setup();

    await userEvent.click(screen.getByRole('button', { name: '追加して続ける' }));

    expect(onCommitAndContinue).toHaveBeenCalledTimes(1);
    expect(onCommitAndClose).not.toHaveBeenCalled();
  });

  it('選択0件なら両ボタンを無効化する', () => {
    setup({ selected: [] });

    expect(screen.getByRole('button', { name: '追加して閉じる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '追加して続ける' })).toBeDisabled();
  });

  it('disabled が指定されたら選択があっても両ボタンを無効化する', () => {
    setup({ disabled: true });

    expect(screen.getByRole('button', { name: '追加して閉じる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '追加して続ける' })).toBeDisabled();
  });
});
