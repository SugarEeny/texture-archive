import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../contexts/AuthContext';
import { ContentDetailBody } from './ContentDetailBody';
import { relationsApi } from '../../services/api/relationsApi';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';
import type { ContentRelationDto, RelationWork } from '../../types/contentRelation';

vi.mock('../../hooks/useProcessingStatus', () => ({ useProcessingStatus: () => null }));
vi.mock('../../services/api/relationsApi', () => ({
  relationsApi: {
    addRelation: vi.fn(),
    updateRelation: vi.fn(),
    removeRelation: vi.fn(),
    findUrlMatches: vi.fn(async () => [])
  }
}));

const work = (over: Partial<RelationWork> = {}): RelationWork => ({
  id: 20,
  title: '挿絵集',
  thumbnailUrl: null,
  contentTypeId: 'image',
  platformName: 'pixiv',
  volNumber: null,
  progressPercent: 45,
  isCompleted: false,
  uploadState: null,
  ...over
});

const owned: ContentRelationDto = {
  id: 1,
  role: 'illustration',
  note: '第3章の場面',
  work: work(),
  external: null
};
const sequel: ContentRelationDto = {
  id: 2,
  role: 'sequel',
  note: '月額プランで公開',
  work: null,
  external: { title: '第二話', url: 'https://fanbox.test/2', host: 'fanbox.test' }
};

const detail = (over: Partial<ContentDetail> = {}) =>
  createMockContentDetail({
    id: 10,
    title: '第一話',
    relations: [sequel, owned],
    nextWork: { source: 'relation', relation: sequel },
    ...over
  });

function Path() {
  return <div data-testid='path'>{useLocation().pathname}</div>;
}

function renderBody(content = detail(), isAdmin = true) {
  return render(
    <AuthContext.Provider value={{ isAdmin } as unknown as AuthContextValue}>
      <MemoryRouter initialEntries={['/contents/10']}>
        <Path />
        <ContentDetailBody content={content} />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

const card = () => screen.getByTestId('next-work-card');
const openTab = () => userEvent.click(screen.getByRole('tab', { name: /^関連/ }));
const openHeadlineMenu = () =>
  userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
const openRowMenu = (title: string) =>
  userEvent.click(screen.getByRole('button', { name: `「${title}」の関連付けの操作` }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('続きの作品カード', () => {
  it('未所持はホスト名・メモと、別タブで開くリンクを出す', () => {
    renderBody();
    const c = within(card());
    expect(c.getByText('続きの作品')).toBeInTheDocument();
    expect(c.getByText('第二話')).toBeInTheDocument();
    expect(c.getByText('未所持')).toBeInTheDocument();
    expect(c.getByText('fanbox.test')).toBeInTheDocument();
    expect(c.getByText('月額プランで公開')).toBeInTheDocument();
    const link = c.getByRole('link', { name: 'サイトを開く' });
    expect(link).toHaveAttribute('href', 'https://fanbox.test/2');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('http(s) でない URL にはリンクを出さない', () => {
    const bad = { ...sequel, external: { ...sequel.external!, url: 'javascript:alert(1)' } };
    renderBody(
      detail({
        relations: [bad as ContentRelationDto],
        nextWork: { source: 'relation', relation: bad as ContentRelationDto }
      })
    );
    expect(within(card()).queryByRole('link')).toBeNull();
  });

  it('所持は形式・プラットフォーム・進捗を出し、「開く」で詳細へ移る', async () => {
    const relation = { ...owned, role: 'sequel' as const };
    renderBody(detail({ relations: [relation], nextWork: { source: 'relation', relation } }));
    const c = within(card());
    expect(c.getByText('45%')).toBeInTheDocument();
    expect(c.getByText(/pixiv/)).toBeInTheDocument();
    await userEvent.click(c.getByRole('button', { name: '開く' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/contents/20');
  });

  it('処理中の相手はその旨を出す', () => {
    renderBody(
      detail({
        relations: [],
        nextWork: { source: 'series', work: work({ uploadState: 'finalizing', volNumber: 2 }) }
      })
    );
    expect(within(card()).getByText('アップロード処理中')).toBeInTheDocument();
  });

  it('シリーズの次の巻は巻数を添え、操作は出さない', () => {
    renderBody(
      detail({
        relations: [],
        nextWork: { source: 'series', work: work({ title: '第二巻', volNumber: 2 }) }
      })
    );
    const c = within(card());
    expect(c.getByText('シリーズの次の巻')).toBeInTheDocument();
    expect(c.getByText('第2巻')).toBeInTheDocument();
    expect(c.queryByRole('button', { name: /関連付けの操作/ })).toBeNull();
  });

  it('続きが無ければ何も出さない', () => {
    renderBody(detail({ relations: [owned], nextWork: null }));
    expect(screen.queryByTestId('next-work-card')).toBeNull();
  });
});

describe('関連タブ', () => {
  it('続きの 1 件を除いた行と件数を出し、所持の行は詳細へ移る', async () => {
    renderBody();
    expect(screen.getByRole('tab', { name: /^関連/ })).toHaveTextContent('1');
    await openTab();
    const rows = screen.getAllByTestId('relation-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('挿絵集');
    await userEvent.click(within(rows[0]).getByText('挿絵集'));
    expect(screen.getByTestId('path')).toHaveTextContent('/contents/20');
  });

  it('残りが無ければタブを出さない', () => {
    renderBody(detail({ relations: [sequel] }));
    expect(screen.queryByRole('tab', { name: /^関連/ })).toBeNull();
  });
});

describe('管理者でない人', () => {
  it('追加・編集・解除を出さない', async () => {
    renderBody(detail(), false);
    expect(screen.queryByRole('button', { name: /関連付けの操作/ })).toBeNull();
    await openTab();
    expect(screen.queryByRole('button', { name: /関連付けの操作/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '関連付けを追加' })).toBeNull();
    // 「other」の作品は編集も無いので、⋮ そのものが出ない
    expect(screen.queryByRole('button', { name: 'この作品の操作' })).toBeNull();
  });
});

describe('操作', () => {
  it('0 件でも見出しの ⋮ から追加ダイアログを開ける', async () => {
    renderBody(detail({ relations: [], nextWork: null }));
    await openHeadlineMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: '関連付けを追加' }));
    expect(await screen.findByRole('heading', { name: '関連付けを追加' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('タブの下の「関連付けを追加」でも開ける', async () => {
    renderBody();
    await openTab();
    await userEvent.click(screen.getByRole('button', { name: '関連付けを追加' }));
    expect(await screen.findByRole('heading', { name: '関連付けを追加' })).toBeInTheDocument();
  });

  it('置き換えは未所持の行にだけ出す', async () => {
    renderBody();
    await openRowMenu('第二話');
    expect(
      await screen.findByRole('menuitem', { name: '登録済みの作品に置き換える' })
    ).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await openTab();
    await openRowMenu('挿絵集');
    await screen.findByRole('menuitem', { name: '編集' });
    expect(screen.queryByRole('menuitem', { name: '登録済みの作品に置き換える' })).toBeNull();
  });

  it('編集の保存はカードの表示をその場で差し替える', async () => {
    const updated = { ...sequel, note: '公開終了' };
    vi.mocked(relationsApi.updateRelation).mockResolvedValue({
      relations: [updated as ContentRelationDto, owned],
      nextWork: { source: 'relation', relation: updated as ContentRelationDto }
    });
    renderBody();
    await openRowMenu('第二話');
    await userEvent.click(await screen.findByRole('menuitem', { name: '編集' }));
    await userEvent.click(await screen.findByRole('button', { name: '保存' }));
    await waitFor(() => expect(within(card()).getByText('公開終了')).toBeInTheDocument());
    expect(relationsApi.updateRelation).toHaveBeenCalledWith(10, 2, expect.anything());
  });

  it('解除は確認してから送り、行と件数が消える', async () => {
    vi.mocked(relationsApi.removeRelation).mockResolvedValue({
      relations: [sequel],
      nextWork: { source: 'relation', relation: sequel }
    });
    renderBody();
    await openTab();
    await openRowMenu('挿絵集');
    await userEvent.click(await screen.findByRole('menuitem', { name: '解除' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('相手の作品は削除されません');
    expect(relationsApi.removeRelation).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: '解除する' }));
    await waitFor(() => expect(screen.queryByRole('tab', { name: /^関連/ })).toBeNull());
    expect(relationsApi.removeRelation).toHaveBeenCalledWith(10, 1);
  });
});
