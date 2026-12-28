import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ArticleSourceFields } from './ArticleSourceFields';

// 公開日時は iOS Safari で右へはみ出し、空だと何も描かない。NativePickerInput の補正を通す
describe('ArticleSourceFields', () => {
  it('公開日時に iOS 補正の目印を付け、空なら空のときの文字を重ねる', () => {
    render(<ArticleSourceFields form={{ sourceUrl: '', publishedAt: '' }} onChange={vi.fn()} />);
    const input = screen.getByLabelText('公開日時');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveClass('ta-native-picker');
    expect(screen.getByText('年/月/日 --:--')).toHaveAttribute('aria-hidden', 'true');
  });

  it('公開日時の変更を publishedAt の値で返す', () => {
    const onChange = vi.fn();
    render(
      <ArticleSourceFields
        form={{ sourceUrl: '', publishedAt: '2025-02-15T09:00' }}
        onChange={onChange}
      />
    );
    fireEvent.change(screen.getByLabelText('公開日時'), {
      target: { value: '2025-02-16T10:30' }
    });
    expect(onChange).toHaveBeenCalledWith('publishedAt', '2025-02-16T10:30');
  });
});
