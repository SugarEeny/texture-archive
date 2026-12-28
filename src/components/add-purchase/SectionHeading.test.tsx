import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionHeading } from './SectionHeading';

describe('SectionHeading', () => {
  it('isModified なしのとき muted-foreground でテキストを表示する', () => {
    render(<SectionHeading>基本情報</SectionHeading>);
    const el = screen.getByText('基本情報');
    expect(el.className).toMatch(/text-muted-foreground/);
    expect(el.className).not.toMatch(/text-warning/);
  });

  it('isModified=true のとき text-warning になる', () => {
    render(<SectionHeading isModified>クレジット</SectionHeading>);
    const el = screen.getByText('クレジット');
    expect(el.className).toMatch(/text-warning/);
  });

  it('isModified=false のときリセットボタンが表示されない', () => {
    render(<SectionHeading onReset={vi.fn()}>タグ</SectionHeading>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('isModified=true かつ onReset あり のときリセットボタンが���示される', () => {
    const onReset = vi.fn();
    render(
      <SectionHeading isModified onReset={onReset}>
        タグ
      </SectionHeading>
    );
    expect(screen.getByRole('button')).toBeInTheDocument();
  });

  it('リセットボタンクリックで onReset が呼ばれる', async () => {
    const onReset = vi.fn();
    render(
      <SectionHeading isModified onReset={onReset}>
        タグ
      </SectionHeading>
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it('isModified=true でも onReset がない場合はボタン非表示', () => {
    render(<SectionHeading isModified>タグ</SectionHeading>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
