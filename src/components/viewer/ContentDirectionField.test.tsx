import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContentDirectionField } from './ContentDirectionField';

describe('ContentDirectionField', () => {
  it('見出しと3択（未設定/右綴じ/左綴じ）を表示する', () => {
    render(<ContentDirectionField value={null} onChange={vi.fn()} />);
    expect(screen.getByText('この作品の綴じ方向')).toBeInTheDocument();
    expect(screen.getByText('未設定')).toBeInTheDocument();
    expect(screen.getByText('右綴じ')).toBeInTheDocument();
    expect(screen.getByText('左綴じ')).toBeInTheDocument();
  });

  it('value=null のとき「未設定」が選択状態', () => {
    render(<ContentDirectionField value={null} onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /^未設定/ })).toBeChecked();
  });

  it('value=rtl のとき「右綴じ」が選択状態', () => {
    render(<ContentDirectionField value='rtl' onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /^右綴じ/ })).toBeChecked();
  });

  it('value=ltr のとき「左綴じ」が選択状態', () => {
    render(<ContentDirectionField value='ltr' onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /^左綴じ/ })).toBeChecked();
  });

  it('「右綴じ」を選ぶと onChange("rtl") が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentDirectionField value={null} onChange={onChange} />);
    await user.click(screen.getByText('右綴じ'));
    expect(onChange).toHaveBeenCalledWith('rtl');
  });

  it('「左綴じ」を選ぶと onChange("ltr") が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentDirectionField value={null} onChange={onChange} />);
    await user.click(screen.getByText('左綴じ'));
    expect(onChange).toHaveBeenCalledWith('ltr');
  });

  it('「未設定」を選ぶと onChange(null) が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentDirectionField value='rtl' onChange={onChange} />);
    await user.click(screen.getByText('未設定'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('注記を表示する', () => {
    render(<ContentDirectionField value={null} onChange={vi.fn()} />);
    expect(screen.getByText(/綴じ方向の優先に従って初期値として使われます/)).toBeInTheDocument();
  });
});
