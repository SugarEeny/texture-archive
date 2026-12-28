import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import { CurrentKindRow } from './CurrentKindRow';

describe('CurrentKindRow', () => {
  it('今の種類とサイト・持ち主を 1 行に出す', () => {
    const detail = createMockContentDetail({
      platformType: 'subscription',
      platformName: 'サブスクA',
      authorName: '月影すみれ'
    });
    render(<CurrentKindRow detail={detail} />);
    expect(screen.getByText('今の種類')).toBeInTheDocument();
    expect(screen.getByText('サブスク')).toBeInTheDocument();
    expect(screen.getByText('サブスクA · 作者 月影すみれ')).toBeInTheDocument();
  });

  it('サイトも持ち主も無ければ種類だけ', () => {
    render(<CurrentKindRow detail={createMockContentDetail({ platformType: 'social_media' })} />);
    expect(screen.getByText('SNS')).toBeInTheDocument();
    expect(screen.queryByText(/·/)).not.toBeInTheDocument();
  });
});
