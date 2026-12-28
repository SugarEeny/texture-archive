import { describe, it, expect } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { ArticleDraftsProvider } from '../../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../../contexts/ArticleDraftsContext';
import { MainArticleFileRow } from './MainArticleFileRow';

function Seed({ body }: { body: string }) {
  const { actions } = useArticleDraftsList();
  useEffect(() => {
    const key = actions.add('main');
    actions.edit(key, { body });
  }, [actions, body]);
  return null;
}

describe('MainArticleFileRow', () => {
  it('.md 1 件の行に字数と大きさの文言、ほかの形式を持てない注記を出す', async () => {
    await act(async () => {
      render(
        <ArticleDraftsProvider>
          <Seed body={'あ'.repeat(1234)} />
          <MainArticleFileRow sizeLabel='未アップロード' />
        </ArticleDraftsProvider>
      );
    });
    expect(screen.getByText('article.md')).toBeInTheDocument();
    expect(screen.getByText('1,234 字')).toBeInTheDocument();
    expect(screen.getByText('未アップロード')).toBeInTheDocument();
    expect(
      screen.getByText('記事の本文は 1 つの .md ファイル。ほかの形式のファイルは持てません')
    ).toBeInTheDocument();
  });

  it('本文を読み込む前は字数を出さない', () => {
    render(
      <ArticleDraftsProvider>
        <MainArticleFileRow sizeLabel='12 KB' />
      </ArticleDraftsProvider>
    );
    expect(screen.queryByText(/字$/)).toBeNull();
    expect(screen.getByText('12 KB')).toBeInTheDocument();
  });
});
