import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SeekTimeInput } from './SeekTimeInput';

function setup(over: Partial<React.ComponentProps<typeof SeekTimeInput>> = {}) {
  const h = { onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };
  render(<SeekTimeInput value='0:12.34' {...h} {...over} />);
  return h;
}

describe('SeekTimeInput', () => {
  it('value を表示し、入力を onChange へ渡す', async () => {
    const h = setup({ value: '' });
    await userEvent.type(screen.getByLabelText('再生位置'), '9');
    expect(h.onChange).toHaveBeenCalledWith('9');
  });

  it('Enter で確定', async () => {
    const h = setup();
    await userEvent.type(screen.getByLabelText('再生位置'), '{Enter}');
    expect(h.onCommit).toHaveBeenCalledTimes(1);
  });

  it('Escape は取り消しだけで、上の要素（モーダル）へ伝えない', async () => {
    const outer = vi.fn();
    const h = { onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };
    render(
      <div onKeyDown={outer}>
        <SeekTimeInput value='1' {...h} />
      </div>
    );
    await userEvent.type(screen.getByLabelText('再生位置'), '{Escape}');
    expect(h.onCancel).toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it('フォーカスが外れたら取り消し', async () => {
    const h = setup();
    await userEvent.click(screen.getByLabelText('再生位置'));
    await userEvent.tab();
    expect(h.onCancel).toHaveBeenCalled();
  });

  it('disabled の間は打てない', () => {
    setup({ disabled: true });
    expect(screen.getByLabelText('再生位置')).toBeDisabled();
  });
});
