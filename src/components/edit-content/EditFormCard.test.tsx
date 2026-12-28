import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EditFormCard } from './EditFormCard';

describe('EditFormCard', () => {
  it('children を表示する', () => {
    render(
      <EditFormCard>
        <div>子要素</div>
      </EditFormCard>
    );
    expect(screen.getByText('子要素')).toBeInTheDocument();
  });

  it('見出しの行（「コンテンツ情報」・ラベル欄）を持たない。タブが見出しの役目を持つ', () => {
    render(<EditFormCard>内容</EditFormCard>);
    expect(screen.queryByText('コンテンツ情報')).toBeNull();
    expect(screen.queryByRole('button', { name: /ラベルを編集/ })).toBeNull();
  });
});
