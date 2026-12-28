import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../../../../types/dashboard';
import type { TextWidget } from '../../../../types/dashboard';
import { TextFields } from './TextFields';

function makeWidget(overrides: Partial<TextWidget> = {}): TextWidget {
  return {
    id: 'w1',
    type: 'text',
    layout: { x: 0, y: 0, w: 6, h: 2 },
    style: DEFAULT_BOX_STYLE,
    text: '',
    size: 'md',
    align: 'left',
    weight: 'normal',
    ...overrides
  };
}

function setup(overrides: Partial<TextWidget> = {}) {
  const onPatch = vi.fn();
  const user = userEvent.setup();
  render(<TextFields widget={makeWidget(overrides)} onPatch={onPatch} />);
  return { onPatch, user };
}

describe('TextFields', () => {
  it('本文を入力すると差分だけを onPatch へ返す', async () => {
    const { onPatch, user } = setup();

    await user.type(screen.getByLabelText('本文'), 'X');

    expect(onPatch).toHaveBeenCalledWith({ text: 'X' });
  });

  it('本文欄は複数行入力（改行をそのまま保存できる）', () => {
    setup({ text: '1行目\n2行目' });

    const body = screen.getByLabelText('本文');
    expect(body.tagName).toBe('TEXTAREA');
    expect(body).toHaveValue('1行目\n2行目');
  });

  it('サイズを選ぶと onPatch へ返す', async () => {
    const { onPatch, user } = setup();

    await user.click(screen.getByText('特大'));

    expect(onPatch).toHaveBeenCalledWith({ size: 'xl' });
  });

  it('揃えを選ぶと onPatch へ返す', async () => {
    const { onPatch, user } = setup();

    await user.click(screen.getByText('中央'));

    expect(onPatch).toHaveBeenCalledWith({ align: 'center' });
  });

  it('太さを選ぶと onPatch へ返す', async () => {
    const { onPatch, user } = setup();

    await user.click(screen.getByText('太字'));

    expect(onPatch).toHaveBeenCalledWith({ weight: 'bold' });
  });

  it('現在の値が選択状態で出る', () => {
    setup({ size: 'lg', align: 'right', weight: 'medium' });

    // name は完全一致で引く（「大」と「特大」のように部分一致だと取り違える）
    expect(screen.getByRole('radio', { name: '大' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '右寄せ' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '中太' })).toBeChecked();
  });
});
