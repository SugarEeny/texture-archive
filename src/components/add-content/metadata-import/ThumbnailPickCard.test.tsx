import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThumbnailPickCard, type ThumbnailPickCardOption } from './ThumbnailPickCard';

const EXTENSION: ThumbnailPickCardOption = {
  source: 'extension',
  url: '/api/inbox/collected/12/thumbnail',
  title: '拡張のサムネイル',
  caption: '採録に添付'
};

const FILES: ThumbnailPickCardOption = {
  source: 'files',
  url: '/api/inbox/collected/12/files/0',
  title: '作品ファイル 1枚目',
  caption: '画像40枚のうち先頭'
};

describe('ThumbnailPickCard - 候補ゼロ・1件', () => {
  it('候補が無ければ何も描かない', () => {
    const { container } = render(
      <ThumbnailPickCard options={[]} value='extension' onChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('候補が1件なら静的に出す（ラジオは無い）', () => {
    render(<ThumbnailPickCard options={[EXTENSION]} value='extension' onChange={vi.fn()} />);
    expect(screen.getByTestId('thumbnail-pick-static')).toBeInTheDocument();
    expect(screen.getByText('拡張のサムネイル')).toBeInTheDocument();
    expect(screen.getByText('採録に添付')).toBeInTheDocument();
    expect(screen.getByAltText('拡張のサムネイル')).toHaveAttribute(
      'src',
      '/api/inbox/collected/12/thumbnail'
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});

describe('ThumbnailPickCard - 候補2件', () => {
  it('2つの候補をラジオで出す。現在の value が選択されている', async () => {
    await act(async () => {
      render(
        <ThumbnailPickCard options={[EXTENSION, FILES]} value='extension' onChange={vi.fn()} />
      );
    });
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios[0]).toBeChecked();
    expect(radios[1]).not.toBeChecked();
    expect(screen.getByText('拡張のサムネイル')).toBeInTheDocument();
    expect(screen.getByText('作品ファイル 1枚目')).toBeInTheDocument();
  });

  it('もう一方を押すと onChange にその source を渡す', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(
        <ThumbnailPickCard options={[EXTENSION, FILES]} value='extension' onChange={onChange} />
      );
    });
    await user.click(screen.getByText('作品ファイル 1枚目'));
    expect(onChange).toHaveBeenCalledWith('files');
  });

  it('value が files なら files 側が選択されている', async () => {
    await act(async () => {
      render(<ThumbnailPickCard options={[EXTENSION, FILES]} value='files' onChange={vi.fn()} />);
    });
    const radios = screen.getAllByRole('radio');
    expect(radios[0]).not.toBeChecked();
    expect(radios[1]).toBeChecked();
  });

  it('各候補のサムネイル画像を alt=title で出す', async () => {
    await act(async () => {
      render(
        <ThumbnailPickCard options={[EXTENSION, FILES]} value='extension' onChange={vi.fn()} />
      );
    });
    expect(screen.getByAltText('拡張のサムネイル')).toHaveAttribute(
      'src',
      '/api/inbox/collected/12/thumbnail'
    );
    expect(screen.getByAltText('作品ファイル 1枚目')).toHaveAttribute(
      'src',
      '/api/inbox/collected/12/files/0'
    );
  });
});
