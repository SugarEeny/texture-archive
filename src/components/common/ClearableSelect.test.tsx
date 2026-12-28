import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClearableSelect } from './ClearableSelect';
import { SelectItem } from '@/components/ui/select';

const defaultProps = {
  value: 'a',
  onValueChange: vi.fn(),
  onClear: vi.fn(),
  clearAriaLabel: 'クリア'
};

const items = (
  <>
    <SelectItem value='a'>項目A</SelectItem>
    <SelectItem value='b'>項目B</SelectItem>
  </>
);

describe('ClearableSelect', () => {
  it('未選択時（value=""）はクリアボタンを表示しない', () => {
    render(
      <ClearableSelect {...defaultProps} value='' placeholder='選択してください'>
        {items}
      </ClearableSelect>
    );
    expect(screen.queryByLabelText('クリア')).not.toBeInTheDocument();
  });

  it('値が選択されているときクリアボタンを表示する', () => {
    render(<ClearableSelect {...defaultProps}>{items}</ClearableSelect>);
    expect(screen.getByLabelText('クリア')).toBeInTheDocument();
  });

  it('クリアボタンをクリックすると onClear が呼ばれる', async () => {
    const onClear = vi.fn();
    const onValueChange = vi.fn();
    render(
      <ClearableSelect {...defaultProps} onClear={onClear} onValueChange={onValueChange}>
        {items}
      </ClearableSelect>
    );
    await userEvent.click(screen.getByLabelText('クリア'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('クリアボタンをクリックしても onValueChange は呼ばれない', async () => {
    const onValueChange = vi.fn();
    render(
      <ClearableSelect {...defaultProps} onValueChange={onValueChange}>
        {items}
      </ClearableSelect>
    );
    await userEvent.click(screen.getByLabelText('クリア'));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('disabled のときはクリアボタンを表示しない', () => {
    render(
      <ClearableSelect {...defaultProps} disabled>
        {items}
      </ClearableSelect>
    );
    expect(screen.queryByLabelText('クリア')).not.toBeInTheDocument();
  });
});
