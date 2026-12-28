import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RadioGroup } from '@/components/ui/radio-group';
import { CollectedArticleMainRow, type ArticleMainInfo } from './CollectedArticleMainRow';

const base: ArticleMainInfo = {
  charCount: 8420,
  refCounts: { images: 5, audio: 1 },
  state: {
    available: true,
    checked: true,
    selectable: true,
    disabledReason: null,
    defaultMain: false
  }
};

function setup(info: ArticleMainInfo, selected = false) {
  const onValueChange = vi.fn();
  render(
    <RadioGroup value={selected ? 'article' : 'none'} onValueChange={onValueChange}>
      <ul>
        <CollectedArticleMainRow info={info} selected={selected} />
      </ul>
    </RadioGroup>
  );
  return onValueChange;
}

describe('CollectedArticleMainRow', () => {
  it('文字数と参照の件数を出す', () => {
    setup(base);
    expect(screen.getByText('記事本文 8,420 文字')).toBeInTheDocument();
    expect(screen.getByText('画像 5 件・音声 1 件を参照 · 作品自身の本文')).toBeInTheDocument();
  });

  it('動画・その他の参照も数え、0 件の種類は出さない', () => {
    setup({ ...base, refCounts: { images: 2, video: 1, other: 3 } });
    expect(
      screen.getByText('画像 2 件・動画 1 件・その他 3 件を参照 · 作品自身の本文')
    ).toBeInTheDocument();
  });

  it('参照が無ければ「作品自身の本文」だけ', () => {
    setup({ ...base, refCounts: {} });
    expect(screen.getByText('作品自身の本文')).toBeInTheDocument();
  });

  it('チェックはカードを映すだけで操作できない', () => {
    setup(base);
    const cb = screen.getByRole('checkbox', { name: '記事本文を取り込む' });
    expect(cb).toBeChecked();
    expect(cb).toBeDisabled();
  });

  it('選べるときラジオを押すと onValueChange("article")', async () => {
    const onValueChange = setup(base);
    await userEvent.click(screen.getByRole('radio', { name: '記事本文を本体にする' }));
    expect(onValueChange).toHaveBeenCalledWith('article');
  });

  it('選択中は面（data-checked）と注記が出る', () => {
    setup(base, true);
    expect(screen.getByTestId('collected-article-main-row')).toHaveAttribute('data-checked');
    expect(
      screen.getByText('作品形式は「記事」になり、チェックした束はすべて差分へ載ります')
    ).toBeInTheDocument();
  });

  it('カードが外れていればラジオ無効 + 「記事本文を取り込むと選べます」', () => {
    setup({
      ...base,
      state: { ...base.state, checked: false, selectable: false, disabledReason: 'unchecked' }
    });
    expect(screen.getByRole('radio', { name: '記事本文を本体にする' })).toBeDisabled();
    expect(screen.getByText('記事本文を取り込むと選べます')).toBeInTheDocument();
  });

  it('メインに手元のファイルがあれば無効 + 注記', () => {
    setup({
      ...base,
      state: { ...base.state, selectable: false, disabledReason: 'localFiles' }
    });
    expect(screen.getByRole('radio', { name: '記事本文を本体にする' })).toBeDisabled();
    expect(screen.getByTestId('collected-article-main-note')).toHaveTextContent('手元のファイル');
  });
});
