import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CheckCard } from './CheckCard';

describe('CheckCard', () => {
  it('ラベルを出し、チェックはラベル名で名乗る', () => {
    render(<CheckCard id='c1' label='題名' checked={false} onCheckedChange={vi.fn()} />);
    expect(screen.getByText('題名')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '題名' })).not.toBeChecked();
  });

  // カードのどこを押してもチェックが反転する（押す領域を広げるのがこの部品の目的）
  it('ラベルを押すと onCheckedChange が反転した値で呼ばれる', async () => {
    const onCheckedChange = vi.fn();
    const user = userEvent.setup();
    render(<CheckCard id='c1' label='題名' checked={false} onCheckedChange={onCheckedChange} />);
    await user.click(screen.getByText('題名'));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  // 選択中は面 + 文字色で示す（design_system §6）。チェックの状態から CSS で導くので、
  // 面のクラスは常に付いていて、チェックが checked のときだけ効く
  it('checked のときチェックが入り、選択中の面のクラスを持つ', () => {
    render(<CheckCard id='c1' label='題名' checked onCheckedChange={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: '題名' })).toBeChecked();
    const card = screen.getByText('題名').closest('label');
    expect(card?.className).toContain('has-data-[state=checked]:bg-primary-soft');
    expect(card?.className).toContain('has-data-[state=checked]:text-primary');
  });

  // value があるときラベルは小さな見出しになり、値が主役。値は 1 行に収める（行の高さを揃えるため）
  it('value があるときは値を主役にして 1 行で切る', () => {
    render(
      <CheckCard
        id='c1'
        label='タイトル'
        value='メイドと暮らそ♪くるみちゃんと一緒'
        checked
        onCheckedChange={vi.fn()}
      />
    );
    const value = screen.getByText('メイドと暮らそ♪くるみちゃんと一緒');
    expect(value.className).toContain('truncate');
    expect(screen.getByText('タイトル').className).toContain('text-muted-foreground');
  });

  it('note を補足として出す', () => {
    render(<CheckCard id='c1' label='タグ' note='追加のみ' checked onCheckedChange={vi.fn()} />);
    expect(screen.getByText('追加のみ')).toBeInTheDocument();
  });

  it('disabled のときチェックが無効になる', () => {
    render(<CheckCard id='c1' label='バックアップ' checked disabled onCheckedChange={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: 'バックアップ' })).toBeDisabled();
  });

  // 件数などの付帯情報を行の右端に置く
  it('trailing が行の右端に出る', () => {
    render(
      <CheckCard
        id='c1'
        label='画像'
        trailing={<span>3 件</span>}
        checked
        onCheckedChange={vi.fn()}
      />
    );
    const trailing = screen.getByText('3 件');
    expect(trailing.parentElement?.className).toContain('ml-auto');
  });

  // エラー理由は destructive 色で目立たせる
  it("noteTone='destructive' で note が destructive 色になる", () => {
    render(
      <CheckCard
        id='c1'
        label='音声'
        note='fpcalc が見つからないため計算不可'
        noteTone='destructive'
        checked={false}
        onCheckedChange={vi.fn()}
      />
    );
    expect(screen.getByText('fpcalc が見つからないため計算不可').className).toContain(
      'text-destructive'
    );
  });

  // 入れ替わる側の旧値は取り消し線で、置き換え後の値の前に並べる
  it('previous は取り消し線で value の前に出す', () => {
    render(
      <CheckCard
        id='c1'
        label='作者'
        value='Mika'
        previous='サークル ねこ'
        checked
        onCheckedChange={vi.fn()}
      />
    );
    expect(screen.getByText('サークル ねこ').className).toContain('line-through');
  });

  it('noteTone が warning なら注記を警告色にする', () => {
    render(
      <CheckCard
        id='c1'
        label='作者'
        value='Mika'
        note='サークルを外して作者にします'
        noteTone='warning'
        checked
        onCheckedChange={vi.fn()}
      />
    );
    expect(screen.getByText('サークルを外して作者にします').className).toContain('text-warning');
  });
});
