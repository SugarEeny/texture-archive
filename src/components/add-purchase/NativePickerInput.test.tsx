import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NativePickerInput } from './NativePickerInput';

// iOS Safari の date / time 入力は空だと何も描かない。空のときの文字とアイコンを重ねる
// （見せるのは iOS のタッチ端末だけで、src/index.css の @supports が display を切り替える。
// jsdom では CSS が効かないので、ここでは「描いているか」と目印のクラスだけを見る）
describe('NativePickerInput', () => {
  it('空なら空のときの文字を aria-hidden で重ねる', () => {
    render(
      <NativePickerInput kind='date' value='' onChange={vi.fn()} placeholder='年/月/日' id='d' />
    );
    const ph = screen.getByText('年/月/日');
    expect(ph).toHaveAttribute('aria-hidden', 'true');
    expect(ph).toHaveClass('ta-native-picker-placeholder');
  });

  it('値があれば空のときの文字を出さない', () => {
    render(
      <NativePickerInput
        kind='date'
        value='2023-10-17'
        onChange={vi.fn()}
        placeholder='年/月/日'
        id='d'
      />
    );
    expect(screen.queryByText('年/月/日')).not.toBeInTheDocument();
  });

  it('入力欄に iOS 補正の目印と min-w-0 を付ける（グリッドからはみ出さない）', () => {
    render(<NativePickerInput kind='time' value='' onChange={vi.fn()} placeholder='--:--' />);
    const input = document.querySelector('input[type="time"]') as HTMLInputElement;
    expect(input).toHaveClass('ta-native-picker');
    expect(input).toHaveClass('min-w-0');
  });

  it('datetime-local も同じ補正の目印を付ける（iOS で右へはみ出さない）', () => {
    render(
      <NativePickerInput
        kind='datetime-local'
        value=''
        onChange={vi.fn()}
        placeholder='年/月/日 --:--'
      />
    );
    const input = document.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    expect(input).toHaveClass('ta-native-picker');
    expect(input).toHaveClass('min-w-0');
    expect(screen.getByText('年/月/日 --:--')).toHaveClass('ta-native-picker-placeholder');
  });

  it('飾りのアイコンを aria-hidden で重ねる（押せない）', () => {
    const { container } = render(
      <NativePickerInput kind='time' value='' onChange={vi.fn()} placeholder='--:--' />
    );
    const icon = container.querySelector('.ta-native-picker-icon');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('pointer-events-none');
  });

  it('id・aria-label・step・className をそのまま入力欄へ渡し、変更を値で返す', () => {
    const onChange = vi.fn();
    render(
      <NativePickerInput
        kind='time'
        value='23:52'
        onChange={onChange}
        placeholder='--:--'
        id='t'
        aria-label='発売日の時刻'
        step='1'
        className='border-warning'
      />
    );
    const input = screen.getByLabelText('発売日の時刻') as HTMLInputElement;
    expect(input.id).toBe('t');
    expect(input.step).toBe('1');
    expect(input).toHaveClass('border-warning');
    fireEvent.change(input, { target: { value: '23:53' } });
    expect(onChange).toHaveBeenCalledWith('23:53');
  });
});
