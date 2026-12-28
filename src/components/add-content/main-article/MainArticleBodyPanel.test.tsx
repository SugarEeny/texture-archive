import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { ArticleDraftsProvider } from '../../../contexts/ArticleDraftsProvider';
import { useArticleDraftsList } from '../../../contexts/ArticleDraftsContext';
import { MainArticleBodyPanel } from './MainArticleBodyPanel';

function Seed({ body }: { body: string }) {
  const { actions } = useArticleDraftsList();
  useEffect(() => {
    const key = actions.add('main');
    actions.edit(key, { body });
  }, [actions, body]);
  return null;
}

async function setup(props: { title?: string; showIssue?: boolean; body?: string } = {}) {
  const onEditInfo = vi.fn();
  await act(async () => {
    render(
      <ArticleDraftsProvider>
        <Seed body={props.body ?? ''} />
        <MainArticleBodyPanel
          title={props.title ?? ''}
          showIssue={props.showIssue ?? false}
          onEditInfo={onEditInfo}
        >
          <div>エディタ</div>
        </MainArticleBodyPanel>
      </ArticleDraftsProvider>
    );
  });
  return { onEditInfo };
}

describe('MainArticleBodyPanel', () => {
  it('「題名 = 作品名」の行を出し、「情報で編集」で情報へ戻す', async () => {
    const { onEditInfo } = await setup({ title: '私の作品' });
    expect(screen.getByText('題名')).toBeInTheDocument();
    expect(screen.getByText('私の作品')).toBeInTheDocument();
    expect(screen.getByText('= 作品名')).toBeInTheDocument();
    expect(screen.getByText('エディタ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '情報で編集' }));
    expect(onEditInfo).toHaveBeenCalledTimes(1);
  });

  it('作品名が空なら入力を促す', async () => {
    await setup();
    expect(screen.getByText('作品名を入力してください')).toBeInTheDocument();
  });

  it('検証に落ちた直後で本文が空なら理由を出し、本文があれば出さない', async () => {
    await setup({ showIssue: true });
    expect(screen.getByRole('alert')).toHaveTextContent('本文を入力してください');
  });

  it('検証に落ちていなければ空でも理由を出さない', async () => {
    await setup({ showIssue: false });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('本文を直すと理由が消える', async () => {
    await setup({ showIssue: true, body: '本文' });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
