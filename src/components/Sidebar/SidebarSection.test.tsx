import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SidebarSection } from './SidebarSection';

describe('SidebarSection', () => {
  it('ルート行は aria-expanded を持ち、クリックで onToggle を呼ぶ', async () => {
    const onToggle = vi.fn();
    render(
      <SidebarSection id='catalog' open onToggle={onToggle}>
        <span>クリエイター</span>
      </SidebarSection>
    );

    const root = screen.getByRole('button', { name: 'カタログ' });
    expect(root).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(root);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  // 高さ 0 へ畳むだけでアンマウントはしない。アニメーションのためと、
  // 畳んだ先の現在地ハイライトを維持するため
  it('閉じていても子リンクは DOM に残る', () => {
    render(
      <SidebarSection id='catalog' open={false} onToggle={vi.fn()}>
        <span>クリエイター</span>
      </SidebarSection>
    );

    expect(screen.getByText('クリエイター')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'カタログ' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  // 畳むと中の現在地が見えなくなるので、ルート行が代わりに現在地を示す
  it('閉じていて中に現在地があればルート行をハイライトする', () => {
    render(
      <SidebarSection id='master' open={false} activeInside onToggle={vi.fn()}>
        <span>タグ</span>
      </SidebarSection>
    );

    expect(screen.getByRole('button', { name: 'マスターデータ管理' })).toHaveClass('text-primary');
  });

  // 開いていれば子の行が現在地を示すので、ルートまで光ると現在地が2つに見える
  it('開いていれば中に現在地があってもルート行はハイライトしない', () => {
    render(
      <SidebarSection id='master' open activeInside onToggle={vi.fn()}>
        <span>タグ</span>
      </SidebarSection>
    );

    expect(screen.getByRole('button', { name: 'マスターデータ管理' })).not.toHaveClass(
      'text-primary'
    );
  });

  it('中に現在地が無ければ閉じていてもハイライトしない', () => {
    render(
      <SidebarSection id='master' open={false} onToggle={vi.fn()}>
        <span>タグ</span>
      </SidebarSection>
    );

    expect(screen.getByRole('button', { name: 'マスターデータ管理' })).not.toHaveClass(
      'text-primary'
    );
  });

  it('aria-controls が子を包むパネルを指す', () => {
    render(
      <SidebarSection id='master' open onToggle={vi.fn()}>
        <span>タグ</span>
      </SidebarSection>
    );

    const root = screen.getByRole('button', { name: 'マスターデータ管理' });
    const panelId = root.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId as string)).toContainElement(screen.getByText('タグ'));
  });

  describe('indicator（未処理の点）', () => {
    it('畳んでいるときだけ点を出し、シェブロンより前に置く', () => {
      render(
        <SidebarSection id='inbox' open={false} indicator onToggle={vi.fn()}>
          <span>子</span>
        </SidebarSection>
      );
      const root = screen.getByRole('button', { name: /取り込み/ });
      const dot = screen.getByText('未処理あり').parentElement as HTMLElement;
      expect(dot).toHaveClass('size-2.5', 'rounded-full', 'bg-primary');
      const chevron = root.querySelector('svg:last-of-type') as Element;
      expect(dot.compareDocumentPosition(chevron) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('開いていれば出さない', () => {
      render(
        <SidebarSection id='inbox' open indicator onToggle={vi.fn()}>
          <span>子</span>
        </SidebarSection>
      );
      expect(screen.queryByText('未処理あり')).toBeNull();
    });

    it('indicator が無ければ畳んでいても出さない', () => {
      render(
        <SidebarSection id='inbox' open={false} onToggle={vi.fn()}>
          <span>子</span>
        </SidebarSection>
      );
      expect(screen.queryByText('未処理あり')).toBeNull();
    });
  });
});
