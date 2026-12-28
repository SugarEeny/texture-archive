import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FilterRangeFields } from './FilterRangeFields';

function setup(prefix?: string) {
  const onFrom = vi.fn();
  const onTo = vi.fn();
  render(
    <FilterRangeFields
      type='number'
      prefix={prefix}
      from={{ 'aria-label': '下', value: '10', onChange: onFrom }}
      to={{ 'aria-label': '上', value: '', onChange: onTo, placeholder: '上限なし' }}
    />
  );
  return { onFrom, onTo };
}

describe('FilterRangeFields', () => {
  it('左右の入力が値を表示し、変更は文字列のまま各 onChange へ渡る', () => {
    const { onFrom, onTo } = setup();
    expect(screen.getByLabelText('下')).toHaveValue(10);
    expect(screen.getByLabelText('上')).toHaveAttribute('placeholder', '上限なし');
    fireEvent.change(screen.getByLabelText('上'), { target: { value: '500' } });
    expect(onTo).toHaveBeenCalledWith('500');
    expect(onFrom).not.toHaveBeenCalled();
  });

  it('中央に「〜」を出し、前置きは指定した時だけ左右に出る', () => {
    setup('¥');
    expect(screen.getByText('〜')).toBeInTheDocument();
    expect(screen.getAllByText('¥')).toHaveLength(2);
  });

  it('前置き無しなら「¥」は出ず、地は沈んだ面（bg-background）', () => {
    setup();
    expect(screen.queryByText('¥')).toBeNull();
    expect(screen.getByLabelText('下').className).toContain('bg-background');
  });
});
