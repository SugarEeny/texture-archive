import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareSwitchField } from './ShareSwitchField';

describe('ShareSwitchField', () => {
  it('ラベルと説明を出す', () => {
    render(<ShareSwitchField checked={false} onCheckedChange={vi.fn()} description='説明文' />);
    expect(screen.getByText('他のユーザーに共有する')).toBeInTheDocument();
    expect(screen.getByText('説明文')).toBeInTheDocument();
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('切り替えると onCheckedChange を呼ぶ', async () => {
    const onChange = vi.fn();
    render(<ShareSwitchField checked={false} onCheckedChange={onChange} description='説明文' />);
    await userEvent.click(screen.getByRole('switch', { name: /他のユーザーに共有する/ }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
