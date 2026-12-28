import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormPanel } from './FormPanel';

describe('FormPanel', () => {
  it('子を描画する', () => {
    render(
      <FormPanel>
        <span>中身</span>
      </FormPanel>
    );
    expect(screen.getByText('中身')).toBeInTheDocument();
  });

  it('PC のカード用クラスを保つ', () => {
    const { container } = render(<FormPanel>x</FormPanel>);
    const cls = (container.firstElementChild as HTMLElement).className;
    for (const c of [
      'self-start',
      'flex-1',
      'mx-2',
      'my-5',
      'bg-card',
      'rounded-xl',
      'shadow-overlay',
      'max-h-[calc(100%-2.5rem)]'
    ]) {
      expect(cls.split(/\s+/)).toContain(c);
    }
  });

  it('flushTop は上の余白だけを消す(上に全幅のタブ行がある画面)', () => {
    const { container } = render(<FormPanel flushTop>x</FormPanel>);
    const cls = (container.firstElementChild as HTMLElement).className.split(/\s+/);
    expect(cls).toContain('mt-0');
    expect(cls).toContain('mb-5');
    expect(cls).not.toContain('my-5');
    expect(cls).toContain('max-h-[calc(100%-1.25rem)]');
  });

  it('スマホ用クラスは /shell のコンテナクエリだけで、素のクラスを増やさない', () => {
    const { container } = render(<FormPanel>x</FormPanel>);
    const outer = container.firstElementChild as HTMLElement;
    const inner = outer.firstElementChild as HTMLElement;
    const cls = outer.className.split(/\s+/);
    for (const c of [
      'bg-transparent',
      'rounded-none',
      'shadow-none',
      'mx-0',
      'my-0',
      'max-h-full'
    ]) {
      expect(cls).toContain(`@max-[700px]/shell:${c}`);
      expect(cls).not.toContain(c);
    }
    // 負の margin で外の余白を打ち消すと、外側の overflow-hidden に左右が切り取られる（iOS で文字の頭が欠けた）。
    // 外の余白は画面幅で外す（FLUSH_PX_5_FORM_SHELL）ので、パネルは外へはみ出さない
    expect(outer.className).not.toContain('ml-[min(');
    expect(outer.className).not.toContain('mr-[min(');
    expect(inner.className.split(/\s+/)).toContain('px-1');
    expect(inner.className.split(/\s+/)).toContain('@max-[700px]/shell:px-0');
  });
});
