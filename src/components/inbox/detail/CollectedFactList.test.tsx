import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CollectedFactList } from './CollectedFactList';

describe('CollectedFactList', () => {
  it('行があれば見出しとラベル・値を出す', () => {
    render(
      <CollectedFactList
        heading='基本'
        rows={[
          { label: '公開日', value: '2026/03/01' },
          { label: '定価', value: '1,320 JPY' }
        ]}
      />
    );
    expect(screen.getByText('基本')).toBeInTheDocument();
    expect(screen.getByText('公開日')).toBeInTheDocument();
    expect(screen.getByText('2026/03/01')).toBeInTheDocument();
    expect(screen.getByText('定価')).toBeInTheDocument();
    expect(screen.getByText('1,320 JPY')).toBeInTheDocument();
  });

  it('行が無ければ何も描かない', () => {
    const { container } = render(<CollectedFactList heading='基本' rows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
