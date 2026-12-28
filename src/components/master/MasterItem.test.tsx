import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterItem } from './MasterItem';
import { ItemTitle } from '@/components/ui/item';

describe('MasterItem', () => {
  it('children がレンダリングされる', () => {
    render(
      <MasterItem onOpen={vi.fn()}>
        <ItemTitle>テストタイトル</ItemTitle>
      </MasterItem>
    );
    expect(screen.getByText('テストタイトル')).toBeInTheDocument();
  });

  it('className を渡さない行は 44px（2 行の本文の高さ）の見込み高さを持つ', () => {
    render(
      <MasterItem onOpen={vi.fn()}>
        <ItemTitle>名前</ItemTitle>
      </MasterItem>
    );
    const button = within(screen.getByRole('listitem')).getByRole('button');
    expect(button.className).toContain('[contain-intrinsic-size:auto_44px]');
  });

  // jsdom は実寸を測れないのでクラスで固定する。
  // 無いと、grid が伸ばす listitem の中で button だけ低いまま残り、左右のカードの高さがずれる
  it('行のボタンはセルの高さいっぱいに伸びる', () => {
    render(
      <MasterItem onOpen={vi.fn()}>
        <ItemTitle>名前</ItemTitle>
      </MasterItem>
    );
    const button = within(screen.getByRole('listitem')).getByRole('button');
    expect(button.className).toContain('h-full');
  });

  // 編集・削除は行に出さず、ダイアログの中へ移す
  describe('行を押して開く', () => {
    it('行のボタンをクリックすると onOpen が呼ばれる', async () => {
      const onOpen = vi.fn();
      render(
        <MasterItem onOpen={onOpen}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      await userEvent.click(screen.getByRole('button', { name: /名前/ }));
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('Enter キーで onOpen が呼ばれる', async () => {
      const onOpen = vi.fn();
      render(
        <MasterItem onOpen={onOpen}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      screen.getByRole('button', { name: /名前/ }).focus();
      await userEvent.keyboard('{Enter}');
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('Space キーで onOpen が呼ばれる', async () => {
      const onOpen = vi.fn();
      render(
        <MasterItem onOpen={onOpen}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      screen.getByRole('button', { name: /名前/ }).focus();
      await userEvent.keyboard(' ');
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('行の中のボタンは 1 つだけ（編集・削除ボタンを出さない）', () => {
      render(
        <MasterItem onOpen={vi.fn()}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      expect(within(screen.getByRole('listitem')).getAllByRole('button')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    });

    it('listitem の中に button があり、ダイアログを開くことを aria-haspopup で伝える', () => {
      render(
        <MasterItem onOpen={vi.fn()}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const row = screen.getByRole('listitem');
      // button 自身が listitem になるのではなく、外側の div が listitem
      expect(row.tagName).toBe('DIV');
      const button = within(row).getByRole('button');
      expect(button).toHaveAttribute('type', 'button');
      expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    });

    it('button に Item の見た目（data-slot=item）と content-visibility が載る', () => {
      render(
        <MasterItem onOpen={vi.fn()}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const button = within(screen.getByRole('listitem')).getByRole('button');
      // index.css の [data-slot]:focus-visible の outline が効く鍵
      expect(button).toHaveAttribute('data-slot', 'item');
      // wrapper に置くと paint containment が子の outline を切るので button 側
      expect(button.className).toContain('[content-visibility:auto]');
      expect(button.className).toContain('[contain-intrinsic-size:auto_44px]');
      expect(screen.getByRole('listitem').className).not.toContain('content-visibility');
      expect(button).toHaveClass('w-full', 'text-left', 'flex-nowrap', 'cursor-pointer');
      expect(button.className).toContain('hover:bg-accent');
    });

    it('右端の ChevronRight は aria-hidden で、アクセシブルネームに混ざらない', () => {
      render(
        <MasterItem onOpen={vi.fn()}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const button = within(screen.getByRole('listitem')).getByRole('button');
      const chevron = button.querySelector('svg');
      expect(chevron).not.toBeNull();
      expect(chevron).toHaveAttribute('aria-hidden', 'true');
      expect(button).toHaveAccessibleName('名前');
    });

    it('本文に min-w-0 が付く（長い名前が行を押し広げない）', () => {
      render(
        <MasterItem onOpen={vi.fn()}>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const content = screen.getByRole('listitem').querySelector('[data-slot="item-content"]');
      expect(content).toHaveClass('min-w-0');
    });

    it('leading / className / contentClassName が使える', () => {
      render(
        <MasterItem
          onOpen={vi.fn()}
          leading={<span data-testid='leading-slot'>枠</span>}
          className='row-extra'
          contentClassName='content-extra'
        >
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const button = within(screen.getByRole('listitem')).getByRole('button');
      // leading は ItemMedia で包まず、button の中（行頭）に出る
      const leading = screen.getByTestId('leading-slot');
      expect(button).toContainElement(leading);
      expect(leading.closest('[data-slot="item-media"]')).toBeNull();
      expect(button).toHaveClass('row-extra');
      expect(button.querySelector('[data-slot="item-content"]')).toHaveClass('content-extra');
    });

    it('media は持たない（ItemMedia の image 型が object-cover で中身を切るため、包まない leading だけにした）', () => {
      render(
        <MasterItem
          onOpen={vi.fn()}
          // @ts-expect-error media prop は廃止した（型で弾かれることも固定する）
          media={<span data-testid='media-icon'>icon</span>}
        >
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const button = within(screen.getByRole('listitem')).getByRole('button');
      expect(screen.queryByTestId('media-icon')).not.toBeInTheDocument();
      expect(button.querySelector('[data-slot="item-media"]')).toBeNull();
    });

    it('className で見込み高さを上書きでき、既定の 72px は残らない', () => {
      render(
        <MasterItem onOpen={vi.fn()} className='[contain-intrinsic-size:auto_98px]'>
          <ItemTitle>名前</ItemTitle>
        </MasterItem>
      );
      const button = within(screen.getByRole('listitem')).getByRole('button');
      expect(button.className).toContain('[contain-intrinsic-size:auto_98px]');
      expect(button.className).not.toContain('[contain-intrinsic-size:auto_44px]');
    });
  });
});
