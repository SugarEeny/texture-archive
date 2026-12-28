import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IntegerSettingRow } from './IntegerSettingRow';

function setup(value = 512) {
  const onCommit = vi.fn();
  render(
    <IntegerSettingRow
      key={value}
      label='長辺の上限'
      value={value}
      min={64}
      max={8192}
      unit='px'
      onCommit={onCommit}
    />
  );
  return { onCommit, input: screen.getByRole('textbox', { name: '長辺の上限' }) };
}

describe('IntegerSettingRow', () => {
  it('現在値と単位を表示する', () => {
    const { input } = setup();
    expect(input).toHaveValue('512');
    expect(screen.getByText('px')).toBeInTheDocument();
  });

  it('blur で確定して onCommit を呼ぶ', async () => {
    const { onCommit, input } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, '256');
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledWith(256);
  });

  it('Enter で確定する', async () => {
    const { onCommit, input } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, '300{Enter}');
    expect(onCommit).toHaveBeenCalledWith(300);
  });

  it('値が変わらなければ onCommit を呼ばない', async () => {
    const { onCommit, input } = setup();
    await userEvent.click(input);
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it.each(['63', '8193', 'abc', '', '12.5'])(
    '範囲外・非数値（%s）は保存せず元に戻してエラーを出す',
    async (bad) => {
      const { onCommit, input } = setup();
      await userEvent.clear(input);
      if (bad !== '') await userEvent.type(input, bad);
      await userEvent.tab();
      expect(onCommit).not.toHaveBeenCalled();
      expect(input).toHaveValue('512');
      expect(screen.getByText(/64〜8192 の整数を入力してください/)).toBeInTheDocument();
    }
  );

  it('境界値（最小・最大）は通る', async () => {
    const { onCommit, input } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, '64');
    await userEvent.tab();
    await userEvent.clear(input);
    await userEvent.type(input, '8192');
    await userEvent.tab();
    expect(onCommit).toHaveBeenNthCalledWith(1, 64);
    expect(onCommit).toHaveBeenNthCalledWith(2, 8192);
  });

  it('disabled のとき入力できず、行が薄く表示される', () => {
    render(
      <IntegerSettingRow label='期間' value={7} min={1} max={365} disabled onCommit={vi.fn()} />
    );
    const input = screen.getByRole('textbox', { name: '期間' });
    expect(input).toBeDisabled();
    expect(input.closest('div.rounded-xl')).toHaveClass('opacity-50');
  });
});
