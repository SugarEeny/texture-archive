import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyModeSection } from './ApplyModeSection';

function setup(overwrite = false) {
  const onOverwriteChange = vi.fn();
  render(<ApplyModeSection overwrite={overwrite} onOverwriteChange={onOverwriteChange} />);
  return { onOverwriteChange };
}

describe('ApplyModeSection', () => {
  it('モードの2枚の Choice Card を出す', () => {
    setup();
    expect(screen.getByText('空欄の補完のみ')).toBeInTheDocument();
    expect(screen.getByText('既にある値も置き換える')).toBeInTheDocument();
  });

  it('上書きを選ぶと onOverwriteChange(true) を呼ぶ', async () => {
    const { onOverwriteChange } = setup();
    await userEvent.click(screen.getByText('既にある値も置き換える'));
    expect(onOverwriteChange).toHaveBeenCalledWith(true);
  });

  it('overwrite のときは警告を出す（fill のときは出さない）', () => {
    setup(false);
    expect(
      screen.queryByText(/タグとクレジットは上書きモードでも追加のみです/)
    ).not.toBeInTheDocument();

    setup(true);
    expect(screen.getByText(/タグとクレジットは上書きモードでも追加のみです/)).toBeInTheDocument();
  });
});
