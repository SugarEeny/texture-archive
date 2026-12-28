import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConfirmRelationRows } from './ConfirmRelationRows';

describe('ConfirmRelationRows', () => {
  it('追加 / 変更 / 解除を件数つきで分けて出し、無い種類は出さない', () => {
    render(
      <ConfirmRelationRows
        rows={[
          { kind: 'added', text: '続き「A」' },
          { kind: 'removed', text: '関連「B」' },
          { kind: 'removed', text: '関連「C」' }
        ]}
      />
    );
    expect(screen.getByText('追加（1）')).toBeInTheDocument();
    expect(screen.getByText('解除（2）')).toBeInTheDocument();
    expect(screen.getByText('関連「C」')).toBeInTheDocument();
    expect(screen.queryByText(/変更（/)).not.toBeInTheDocument();
  });
});
