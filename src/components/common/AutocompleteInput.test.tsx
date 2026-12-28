import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AutocompleteInput } from './AutocompleteInput';

const suggestions = ['Apple', 'Banana', 'Cherry'];

describe('AutocompleteInput', () => {
  describe('ドロップダウン表示', () => {
    it('フォーカス時に候補ドロップダウンが表示される', async () => {
      const user = userEvent.setup();
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      expect(screen.getByText('Apple')).toBeInTheDocument();
    });

    it('suggestions が空のときはドロップダウンが表示されない', async () => {
      const user = userEvent.setup();
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={[]} />);
      await user.click(screen.getByRole('textbox'));
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('blur するとドロップダウンが閉じる', async () => {
      const user = userEvent.setup();
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await user.tab();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('value に一致する候補のみ表示される', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AutocompleteInput value='an' onChange={onChange} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      expect(screen.getByText('Banana')).toBeInTheDocument();
      expect(screen.queryByText('Cherry')).not.toBeInTheDocument();
    });
  });

  describe('マウス操作', () => {
    it('候補クリックで onChange が呼ばれる', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AutocompleteInput value='' onChange={onChange} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      await user.click(screen.getByText('Apple'));
      expect(onChange).toHaveBeenCalledWith('Apple');
    });

    it('候補クリックでドロップダウンが閉じる', async () => {
      const user = userEvent.setup();
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      await user.click(screen.getByText('Banana'));
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  describe('キーボード操作', () => {
    it('ArrowDown でハイライトが移動し Enter で選択される', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<AutocompleteInput value='' onChange={onChange} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');
      expect(onChange).toHaveBeenCalledWith('Apple');
    });

    it('Escape でドロップダウンが閉じる', async () => {
      const user = userEvent.setup();
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={suggestions} />);
      await user.click(screen.getByRole('textbox'));
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('activeIndex === -1 の Enter は onKeyDown に委譲される', async () => {
      const user = userEvent.setup();
      const onKeyDown = vi.fn();
      render(
        <AutocompleteInput
          value=''
          onChange={vi.fn()}
          suggestions={suggestions}
          onKeyDown={onKeyDown}
        />
      );
      await user.click(screen.getByRole('textbox'));
      await user.keyboard('{Enter}');
      expect(onKeyDown).toHaveBeenCalled();
      const callArg = onKeyDown.mock.calls[0][0] as KeyboardEvent;
      expect(callArg.key).toBe('Enter');
    });
  });

  describe('Props 伝播', () => {
    it('placeholder が Input に伝わる', () => {
      render(
        <AutocompleteInput value='' onChange={vi.fn()} suggestions={[]} placeholder='テスト入力' />
      );
      expect(screen.getByPlaceholderText('テスト入力')).toBeInTheDocument();
    });

    it('autoComplete="off" が設定される', () => {
      render(<AutocompleteInput value='' onChange={vi.fn()} suggestions={[]} />);
      expect(screen.getByRole('textbox')).toHaveAttribute('autocomplete', 'off');
    });

    it('className が Input に適用される', () => {
      render(
        <AutocompleteInput
          value=''
          onChange={vi.fn()}
          suggestions={[]}
          className='border-destructive'
        />
      );
      expect(screen.getByRole('textbox')).toHaveClass('border-destructive');
    });
  });
});
