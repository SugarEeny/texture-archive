import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { KindDetachNotice } from './KindDetachNotice';

describe('KindDetachNotice', () => {
  it('外れるプランと価格記録の件数を出す', () => {
    render(<KindDetachNotice detached={{ planName: '500円プラン', priceRecordCount: 3 }} />);
    expect(screen.getByText('外れるもの')).toBeInTheDocument();
    expect(screen.getByText('プランの紐付け')).toBeInTheDocument();
    expect(screen.getByText('「500円プラン」')).toBeInTheDocument();
    expect(screen.getByText('価格記録 3 件の「期限」と「プラン」')).toBeInTheDocument();
    expect(screen.getByText('金額と日付は残ります')).toBeInTheDocument();
  });

  it('プランが無ければ価格記録だけ', () => {
    render(<KindDetachNotice detached={{ planName: null, priceRecordCount: 1 }} />);
    expect(screen.queryByText('プランの紐付け')).not.toBeInTheDocument();
    expect(screen.getByText('価格記録 1 件の「期限」と「プラン」')).toBeInTheDocument();
  });

  it('外れるものが無ければ何も出さない', () => {
    const { container } = render(
      <KindDetachNotice detached={{ planName: null, priceRecordCount: 0 }} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
