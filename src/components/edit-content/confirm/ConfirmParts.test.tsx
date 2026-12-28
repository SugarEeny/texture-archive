import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Tags } from 'lucide-react';
import { ConfirmSection } from './ConfirmSection';
import { ConfirmValue } from './ConfirmValue';
import { ConfirmTagChip, ConfirmCreatorChip } from './ConfirmChips';
import { ConfirmWarnings } from './ConfirmWarnings';
import type { ConfirmEntitySources } from './confirmEntityVisual';
import type { EditConfirmView } from './buildEditConfirmView';

const sources: ConfirmEntitySources = {
  publishers: [],
  creators: [
    {
      id: 10,
      name: '水瀬 ひかり',
      distinguishingText: null,
      iconPath: 'c/icon-1.webp',
      imageUrl: null,
      totalCount: 0,
      countsByContentType: {},
      aliases: []
    }
  ],
  series: [],
  platforms: []
};

describe('ConfirmSection', () => {
  it('見出しと添え字を出す', () => {
    render(<ConfirmSection icon={Tags} title='バリアント' caption='3 件 ・ 新規 1' />);
    expect(screen.getByText('バリアント')).toBeInTheDocument();
    expect(screen.getByText('3 件 ・ 新規 1')).toBeInTheDocument();
  });
});

describe('ConfirmValue', () => {
  it('empty は「未設定」、評価なしは「未評価」', () => {
    const { rerender } = render(<ConfirmValue value={{ type: 'empty' }} sources={sources} />);
    expect(screen.getByText('未設定')).toHaveClass('text-muted-foreground');
    rerender(<ConfirmValue value={{ type: 'score', score: null }} sources={sources} />);
    expect(screen.getByText('未評価')).toBeInTheDocument();
  });

  it('score は数値を出す', () => {
    render(<ConfirmValue value={{ type: 'score', score: 4 }} sources={sources} />);
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('entity は画像が無ければ頭文字、kindLabel があれば種類付き', () => {
    render(
      <ConfirmValue
        value={{
          type: 'entity',
          ref: { kind: 'publishers', id: null, name: '蒼月出版' },
          kindLabel: 'サークル'
        }}
        sources={sources}
      />
    );
    expect(screen.getByText('サークル')).toBeInTheDocument();
    expect(screen.getByText('蒼')).toBeInTheDocument();
  });

  it('thumb は SquareThumb で画像を出す', () => {
    render(<ConfirmValue value={{ type: 'thumb', url: '/t.webp' }} sources={sources} />);
    expect(screen.getByRole('img')).toHaveAttribute('src', '/t.webp');
    expect(screen.getByTestId('square-thumb')).toBeInTheDocument();
  });
});

describe('ConfirmChips', () => {
  it('追加タグは success 配色で「追加」を sr-only で持つ', () => {
    render(<ConfirmTagChip name='青春' change='add' />);
    const tag = screen.getByTestId('tag');
    expect(tag).toHaveClass('bg-success-soft', 'text-success');
    expect(tag).not.toHaveClass('bg-muted');
    expect(screen.getByText('追加')).toHaveClass('sr-only');
  });

  it('削除タグは muted で取り消し線、「削除」を sr-only で持つ', () => {
    render(<ConfirmTagChip name='日常' change='del' />);
    expect(screen.getByTestId('tag')).toHaveClass('text-muted-foreground');
    expect(screen.getByText('日常')).toHaveClass('line-through');
    expect(screen.getByText('削除')).toHaveClass('sr-only');
  });

  it('クリエイターは id が合えば画像、無ければ頭文字', () => {
    const { rerender } = render(
      <ConfirmCreatorChip
        creator={{ id: 10, name: '水瀬 ひかり' }}
        change='add'
        sources={sources}
      />
    );
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      '/api/media/creators/10/icon?v=icon-1.webp'
    );
    rerender(
      <ConfirmCreatorChip creator={{ id: null, name: '朝霧 凪' }} change='del' sources={sources} />
    );
    expect(screen.getByText('朝')).toHaveClass('bg-card', 'border');
    expect(screen.getByText('朝霧 凪')).toHaveClass('line-through');
    expect(screen.getByText('削除')).toHaveClass('sr-only');
  });
});

describe('ConfirmWarnings', () => {
  const none: EditConfirmView['warnings'] = {
    showWarnings: false,
    fileRebuild: null,
    slotDelete: null
  };

  it('警告が無ければ何も描かない', () => {
    const { container } = render(<ConfirmWarnings warnings={none} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('2 種を条件どおり出し、削除スロット名はチップで出る', () => {
    const { rerender } = render(
      <ConfirmWarnings
        warnings={{
          showWarnings: true,
          fileRebuild: { title: 'ファイルを再構築します', description: '説明' },
          slotDelete: null
        }}
      />
    );
    expect(screen.getByText('ファイルを再構築します')).toBeInTheDocument();
    expect(screen.queryByText(/スロット/)).not.toBeInTheDocument();
    rerender(
      <ConfirmWarnings
        warnings={{
          showWarnings: true,
          fileRebuild: null,
          slotDelete: {
            title: 'スロット 2 件を削除します',
            description: '説明',
            labels: ['A', 'B']
          }
        }}
      />
    );
    expect(screen.getByText('スロット 2 件を削除します')).toBeInTheDocument();
    expect(screen.queryByText('ファイルを再構築します')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('tag').map((t) => t.textContent)).toEqual(['A', 'B']);
  });
});
