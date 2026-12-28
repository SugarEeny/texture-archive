import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ContentRowInlineMeta, ContentRowNarrowDate } from './ContentRowInlineMeta';
import {
  createMockPurchaseContent,
  createMockSubscriptionContent
} from '../../test-utils/mockContent';

describe('ContentRowInlineMeta', () => {
  // 日付はサムネの下（ContentRowNarrowDate）へ移した。横 1 行に星・価格・日付を並べると
  // 375px で価格の入る幅が残らず「プレミアム」が 1 文字に潰れたため
  it('評価と価格を出し、日付は出さない', () => {
    render(
      <ContentRowInlineMeta
        product={createMockPurchaseContent({
          rating: 4,
          price: 1000,
          currency: 'JPY',
          createdAt: '2024-03-12T00:00:00.000Z'
        })}
      />
    );
    expect(screen.getByTestId('inline-score')).toBeInTheDocument();
    expect(screen.getByTestId('inline-price')).toHaveTextContent('¥1,000');
    expect(screen.queryByTestId('inline-added-at')).not.toBeInTheDocument();
  });

  it('サブスクは tier が価格より優先される', () => {
    render(
      <ContentRowInlineMeta
        product={createMockSubscriptionContent({ price: 500, subscriptionTier: 'ゴールド' })}
      />
    );
    expect(screen.getByTestId('inline-price')).toHaveTextContent('ゴールド');
  });

  it('値が無いものは要素ごと出さず、容れ物は h-5 で残る', () => {
    render(<ContentRowInlineMeta product={createMockPurchaseContent()} />);
    expect(screen.queryByTestId('inline-score')).not.toBeInTheDocument();
    expect(screen.queryByTestId('inline-price')).not.toBeInTheDocument();
    expect(screen.queryByTestId('inline-added-at')).not.toBeInTheDocument();
    expect(screen.queryByTestId('inline-deleted-at')).not.toBeInTheDocument();
    const root = screen.getByTestId('row-inline-meta');
    expect(root.className).toContain('h-5');
  });

  it('PC では隠し、狭い幅で横 1 行に出す', () => {
    render(<ContentRowInlineMeta product={createMockPurchaseContent()} />);
    const cls = screen.getByTestId('row-inline-meta').className;
    expect(cls).toContain('hidden');
    expect(cls).toContain('@max-[560px]:flex');
  });
});

describe('ContentRowNarrowDate', () => {
  it('追加日を出し、PC では隠して狭い幅でだけ出す', () => {
    render(
      <ContentRowNarrowDate
        product={createMockPurchaseContent({ createdAt: '2024-03-12T00:00:00.000Z' })}
      />
    );
    const added = screen.getByTestId('inline-added-at');
    expect(added).toHaveTextContent('2024-03-12');
    expect(added.className).toContain('hidden');
    expect(added.className).toContain('@max-[560px]:flex');
  });

  // サムネ 108 + gap 6 + 日付 14 = 行の内側 128px。text-[11px] の既定の行間（1.5 = 16.5px）だと
  // 列が 130.5px になり行が 156px に伸びて等高の 152px を崩す
  it('行の高さを 14px（leading-3.5）に固定する', () => {
    render(
      <ContentRowNarrowDate
        product={createMockPurchaseContent({ createdAt: '2024-03-12T00:00:00.000Z' })}
      />
    );
    expect(screen.getByTestId('inline-added-at').className).toContain('leading-3.5');
  });

  it('isTrash なら追加日でなく削除日（Trash2）を出す', () => {
    render(
      <ContentRowNarrowDate
        isTrash
        product={createMockPurchaseContent({
          createdAt: '2024-03-12T00:00:00.000Z',
          deletedAt: '2024-05-06T00:00:00.000Z'
        })}
      />
    );
    const del = screen.getByTestId('inline-deleted-at');
    expect(del.querySelector('svg')).toHaveClass('lucide-trash-2');
    expect(screen.queryByTestId('inline-added-at')).not.toBeInTheDocument();
  });

  it('日付が無ければ何も出さない', () => {
    const { container } = render(
      <ContentRowNarrowDate product={createMockPurchaseContent({ createdAt: '' })} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
