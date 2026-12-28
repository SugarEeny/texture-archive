import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ContentRowTitle } from './ContentRowTitle';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

describe('ContentRowTitle', () => {
  it('タイトルと作者を出す', () => {
    render(
      <ContentRowTitle
        product={createMockPurchaseContent({ title: '作品A', publisherName: 'サークルX' })}
      />
    );
    expect(screen.getByText('作品A')).toBeInTheDocument();
    expect(screen.getByText('サークルX')).toBeInTheDocument();
  });

  it('プラットフォーム名は作者の後ろに「 · 」付きで置く（狭い幅でだけ見える）', () => {
    render(
      <ContentRowTitle
        product={createMockPurchaseContent({ publisherName: 'サークルX', platformName: 'DLsite' })}
      />
    );
    const span = screen.getByTestId('row-title-platform');
    // toHaveTextContent は空白を正規化して先頭の空白を落とすので textContent で見る
    expect(span.textContent).toBe(' · DLsite');
    expect(span.className).toContain('hidden');
    expect(span.className).toContain('@max-[560px]:inline');
    // 作者の p の中、作者の文字より後ろに居る
    expect(span.parentElement).toHaveTextContent('サークルX · DLsite');
  });

  it('作者が空なら区切りを出さない', () => {
    render(
      <ContentRowTitle
        product={createMockPurchaseContent({ publisherName: '', platformName: 'DLsite' })}
      />
    );
    expect(screen.getByTestId('row-title-platform').textContent).toBe('DLsite');
  });

  it('プラットフォーム名が無ければ span ごと出さない', () => {
    render(
      <ContentRowTitle
        product={createMockPurchaseContent({ publisherName: 'サークルX', platformName: '' })}
      />
    );
    expect(screen.queryByTestId('row-title-platform')).not.toBeInTheDocument();
  });

  it('狭い幅ではタイトルを 2 行まで折り返し、2 行分の高さを確保して mask を外す', () => {
    render(<ContentRowTitle product={createMockPurchaseContent({ title: '作品A' })} />);
    const title = screen.getByText('作品A');
    expect(title.className).toContain('@max-[560px]:whitespace-normal');
    expect(title.className).toContain('@max-[560px]:line-clamp-2');
    expect(title.className).toContain('@max-[560px]:h-10');
    expect(title.closest('[data-testid="row-title"]')?.className).toContain(
      '@max-[560px]:[mask-image:none]'
    );
  });

  it('作者は 1 行で truncate する（狭い幅）', () => {
    render(<ContentRowTitle product={createMockPurchaseContent({ publisherName: 'サークルX' })} />);
    expect(screen.getByTestId('row-title-author').className).toContain('@max-[560px]:truncate');
  });
});
