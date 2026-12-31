import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { FolderImportItemDetailDto } from '@/types/folderImport';
import { MemberSamples } from './MemberSamples';

const detail = (sampleCount: number) =>
  ({
    files: [
      { name: '1.png', size: 1 },
      { name: '2.png', size: 1 }
    ],
    unchanged: true,
    sampleCount
  }) as FolderImportItemDetailDto;

describe('MemberSamples', () => {
  it('ファイルの一覧を引いている間も、画像を読んでいる間もスピナーを出す', () => {
    const { rerender } = render(<MemberSamples itemId={7} detail={null} isLoading />);
    expect(screen.getByRole('img', { name: '読み込み中' })).toBeInTheDocument();

    rerender(<MemberSamples itemId={7} detail={detail(2)} isLoading={false} />);
    expect(screen.queryByRole('img', { name: '読み込み中' })).not.toBeInTheDocument();
    expect(screen.getAllByTestId('thumb-spinner')).toHaveLength(2);
    fireEvent.load(screen.getByAltText('1.png'));
    expect(screen.getAllByTestId('thumb-spinner')).toHaveLength(1);
  });

  it('画像を読めなければ、回り続けずに失敗の印を出す', () => {
    render(<MemberSamples itemId={7} detail={detail(1)} isLoading={false} />);
    fireEvent.error(screen.getByAltText('1.png'));
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
    expect(screen.getByTestId('thumb-error')).toBeInTheDocument();
  });

  it('一覧を引けなかったとき・見本が無いときは、何も出さない', () => {
    const { container, rerender } = render(
      <MemberSamples itemId={7} detail={null} isLoading={false} />
    );
    expect(container.firstElementChild).toBeEmptyDOMElement();
    rerender(<MemberSamples itemId={7} detail={detail(0)} isLoading={false} />);
    expect(container.firstElementChild).toBeEmptyDOMElement();
  });
});
