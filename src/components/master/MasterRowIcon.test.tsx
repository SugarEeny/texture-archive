import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MasterRowIcon } from './MasterRowIcon';
import { MasterItem } from './MasterItem';
import { ItemTitle, ItemDescription } from '@/components/ui/item';

describe('MasterRowIcon', () => {
  it('children を枠の中に出す', () => {
    render(
      <MasterRowIcon>
        <span>中身</span>
      </MasterRowIcon>
    );
    expect(screen.getByTestId('master-row-icon')).toContainElement(screen.getByText('中身'));
  });

  it('枠は 28px 四方・muted の地・はみ出しを隠す（中身の object-contain を負かす ItemMedia ではない）', () => {
    render(<MasterRowIcon>中身</MasterRowIcon>);
    const frame = screen.getByTestId('master-row-icon');
    expect(frame).toHaveClass(
      'flex',
      'h-7',
      'w-7',
      'shrink-0',
      'items-center',
      'justify-center',
      'overflow-hidden',
      'rounded-sm',
      'bg-muted'
    );
    // ItemMedia（image 型の [&_img]:object-cover）にならないよう、data-slot も持たない
    expect(frame).not.toHaveAttribute('data-slot');
  });

  it('上下左右 6px の余白で従来の ItemMedia（size-10 = 40px）と同じ場所を取り、説明行があるときは上寄せ + 2px 下げる', () => {
    render(<MasterRowIcon>中身</MasterRowIcon>);
    const frame = screen.getByTestId('master-row-icon');
    // 28px + 余白 6px × 2 = 40px。本文との間隔（Item の gap-4 と合わせて 22px）と行頭の位置が従来と変わらない
    expect(frame).toHaveClass('m-1.5');
    // 従来の ItemMedia と同じ条件（説明行がある行だけ）
    expect(frame).toHaveClass('group-has-[[data-slot=item-description]]/item:self-start');
    expect(frame).toHaveClass('group-has-[[data-slot=item-description]]/item:translate-y-0.5');
  });

  it('MasterItem の leading に置くと、ItemMedia に包まれず行（button）の直下に並ぶ', () => {
    render(
      <MasterItem onOpen={vi.fn()} leading={<MasterRowIcon>中身</MasterRowIcon>}>
        <ItemTitle>名前</ItemTitle>
        <ItemDescription>説明</ItemDescription>
      </MasterItem>
    );
    const button = within(screen.getByRole('listitem')).getByRole('button');
    const frame = screen.getByTestId('master-row-icon');
    expect(frame.parentElement).toBe(button);
    expect(frame.closest('[data-slot="item-media"]')).toBeNull();
  });
});
