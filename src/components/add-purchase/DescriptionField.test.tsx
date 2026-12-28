import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DescriptionField } from './DescriptionField';

const buildForm = (description = '') => ({ description, setDescription: vi.fn() });

describe('DescriptionField', () => {
  it('ラベル・placeholder・5 行の複数行入力を出す', () => {
    render(<DescriptionField form={buildForm()} />);
    const box = screen.getByLabelText('紹介文');
    expect(box.tagName).toBe('TEXTAREA');
    expect(box).toHaveAttribute('placeholder', 'Markdown で書けます');
    expect(box).toHaveAttribute('rows', '5');
  });

  it('入力すると setDescription が呼ばれる', () => {
    const form = buildForm('旧');
    render(<DescriptionField form={form} />);
    expect(screen.getByLabelText('紹介文')).toHaveValue('旧');
    fireEvent.change(screen.getByLabelText('紹介文'), { target: { value: '新' } });
    expect(form.setDescription).toHaveBeenCalledWith('新');
  });

  it('変更済みならリセットボタンが出て、押すと description を通知する', () => {
    const onReset = vi.fn();
    render(
      <DescriptionField
        form={buildForm('x')}
        modifiedFields={new Set(['description'])}
        onResetField={onReset}
      />
    );
    fireEvent.click(screen.getByLabelText('紹介文をリセット'));
    expect(onReset).toHaveBeenCalledWith('description');
  });
});
