import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrphanWarning } from './OrphanWarning';

describe('OrphanWarning', () => {
  it('孤児が無ければ何も描画しない', () => {
    const { container } = render(
      <OrphanWarning orphans={{ items: [], bytes: 0, truncated: false }} />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('パスと容量を一覧表示する', () => {
    render(
      <OrphanWarning
        orphans={{
          items: [{ path: 'contents/purchase/53/352', bytes: 1024 }],
          bytes: 1024,
          truncated: false
        }}
      />
    );

    expect(screen.getByText('contents/purchase/53/352')).toBeInTheDocument();
    expect(screen.getByText('1.0 KB')).toBeInTheDocument();
  });

  it('削除ボタンは出さない（実データの可能性があるため手動確認に委ねる）', () => {
    render(
      <OrphanWarning
        orphans={{ items: [{ path: 'contents/x', bytes: 10 }], bytes: 10, truncated: false }}
      />
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('打ち切られた場合はその旨を伝える', () => {
    render(
      <OrphanWarning
        orphans={{ items: [{ path: 'contents/x', bytes: 10 }], bytes: 999, truncated: true }}
      />
    );

    expect(screen.getByText(/一部のみ表示/)).toBeInTheDocument();
  });
});
