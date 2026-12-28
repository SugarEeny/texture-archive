import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VariantDiffList } from './VariantDiffList';
import type { VariantDiff } from '../../hooks/useContentDiff';

const base: VariantDiff = {
  key: 'variant_1',
  label: 'バリアント1',
  isNew: false,
  fileAddedCount: 0,
  contentTypeChanged: false,
  maturityChanged: false,
  scoreChanged: false,
  thumbnailChanged: false,
  thumbnailUrl: null,
  contentTypeId: null,
  creatorsAdded: [],
  creatorsRemoved: [],
  tagsAdded: [],
  tagsRemoved: []
};

describe('VariantDiffList', () => {
  it('空配列は何も描画しない', () => {
    const { container } = render(<VariantDiffList items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('ファイル追加件数を表示する', () => {
    render(<VariantDiffList items={[{ ...base, fileAddedCount: 2 }]} />);
    expect(screen.getByText(/ファイル.*2/)).toBeTruthy();
  });

  it('作品形式変更を表示する', () => {
    render(<VariantDiffList items={[{ ...base, contentTypeChanged: true }]} />);
    expect(screen.getByText(/作品形式/)).toBeTruthy();
  });

  it('レーティング変更を表示する', () => {
    render(<VariantDiffList items={[{ ...base, maturityChanged: true }]} />);
    expect(screen.getByText(/レーティング/)).toBeTruthy();
  });

  it('クリエイター追加名を表示する', () => {
    render(<VariantDiffList items={[{ ...base, creatorsAdded: [{ id: 2, name: '作者B' }] }]} />);
    expect(screen.getByText(/作者B/)).toBeTruthy();
  });

  it('クリエイター削除名を表示する', () => {
    render(<VariantDiffList items={[{ ...base, creatorsRemoved: [{ id: 1, name: '作者A' }] }]} />);
    expect(screen.getByText(/作者A/)).toBeTruthy();
  });

  it('タグ追加名を表示する', () => {
    render(<VariantDiffList items={[{ ...base, tagsAdded: ['新タグ'] }]} />);
    expect(screen.getByText(/新タグ/)).toBeTruthy();
  });

  it('タグ削除名を表示する', () => {
    render(<VariantDiffList items={[{ ...base, tagsRemoved: ['古タグ'] }]} />);
    expect(screen.getByText(/古タグ/)).toBeTruthy();
  });

  it('新規バリアントは「新規」を表示する', () => {
    render(<VariantDiffList items={[{ ...base, isNew: true, fileAddedCount: 1 }]} />);
    expect(screen.getByText(/新規/)).toBeTruthy();
  });

  it('バリアントのラベルを表示する', () => {
    render(<VariantDiffList items={[{ ...base, contentTypeChanged: true }]} />);
    expect(screen.getByText(/バリアント1/)).toBeTruthy();
  });

  it('32px の小サムネ: URL があれば画像、無ければ画像なし', () => {
    const { rerender } = render(
      <VariantDiffList items={[{ ...base, thumbnailUrl: '/t.webp', fileAddedCount: 1 }]} />
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', '/t.webp');
    rerender(<VariantDiffList items={[{ ...base, fileAddedCount: 1 }]} />);
    expect(screen.getByTestId('square-thumb').querySelector('img')).toBeNull();
    expect(screen.getByTestId('square-thumb').parentElement).toHaveClass('size-8');
  });

  it('ラベルが無ければ「(ラベルなし)」、サムネの変更も行に出す', () => {
    render(<VariantDiffList items={[{ ...base, label: null, thumbnailChanged: true }]} />);
    expect(screen.getByText('(ラベルなし)')).toBeInTheDocument();
    expect(screen.getByText('サムネイルを変更')).toBeInTheDocument();
  });

  it('文言: ファイル N 件を追加 / 評価を変更', () => {
    render(<VariantDiffList items={[{ ...base, fileAddedCount: 12, scoreChanged: true }]} />);
    expect(screen.getByText('ファイル 12 件を追加')).toBeInTheDocument();
    expect(screen.getByText('評価を変更')).toBeInTheDocument();
  });

  it('タグ・クリエイターは追加 / 削除のチップで出る', () => {
    render(
      <VariantDiffList
        items={[
          {
            ...base,
            tagsAdded: ['青春'],
            tagsRemoved: ['日常'],
            creatorsRemoved: [{ id: null, name: '朝霧 凪' }]
          }
        ]}
      />
    );
    expect(screen.getByText('青春').closest('[data-testid=tag]')).toHaveClass('text-success');
    expect(screen.getByText('日常')).toHaveClass('line-through');
    expect(screen.getByText('朝霧 凪')).toHaveClass('line-through');
    expect(screen.getAllByText('削除').every((e) => e.classList.contains('sr-only'))).toBe(true);
  });
});
