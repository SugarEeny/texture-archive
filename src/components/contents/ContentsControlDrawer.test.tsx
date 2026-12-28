import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRef } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ContentsControlDrawer } from './ContentsControlDrawer';
import { MasterDataContext } from '../../contexts/MasterContext';
import type { MasterDataContextValue } from '../../contexts/MasterContext';
import { getContentsView, resetContentsViewStoreForTest } from '../../utils/contentsViewStore';
import { resetFilterTagDataForTest } from '../../hooks/useFilterTagData';
import { resetCustomViewsForTest } from '../../utils/customViewsStore';
import { createMockCustomView } from '../../test-utils/mockCustomView';
import { api } from '../../services/api';

// 価格フィルタは admin のみ表示（DatesGroup が useAuth を呼ぶ）
const authState = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: authState.isAdmin, logout: vi.fn() })
}));

vi.mock('../../services/api', () => ({
  api: {
    // マイリスト（useContentLists がマウント時に取得する）
    getContentLists: vi.fn().mockResolvedValue({ lists: [], items: [] }),
    // 統合済み id の統合先（適用中列が欠番チップのために 1 回引く）
    getFilterRedirects: vi.fn().mockResolvedValue({ tags: [], platforms: [] }),
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    getCustomViews: vi.fn().mockResolvedValue([]),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

const masterData: MasterDataContextValue = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'game', name: 'ゲーム' }
  ],
  maturityRatings: [{ id: 'r18', name: 'R18' }],
  platforms: [{ id: '1', name: 'サンプルストアA', type: 'purchase' }],
  archiveTypes: [],
  archiveTypeAssignments: [],
  creatorTypes: [],
  creatorsWithId: [],
  isLoaded: true,
  refresh: async () => {}
};

/** URL を DOM 経由で観測する（レンダー中に外側変数へ書くと react-hooks/globals に触れる） */
function LocationProbe() {
  return <div data-testid='location-search'>{useLocation().search}</div>;
}

const currentSearch = () => screen.getByTestId('location-search').textContent ?? '';

function renderDrawer(initialEntries = ['/contents']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <MasterDataContext.Provider value={masterData}>
        <LocationProbe />
        <ContentsControlDrawer panelRef={createRef<HTMLDivElement>()} onClose={() => {}} />
      </MasterDataContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authState.isAdmin = true;
  // 表示形式を切り替えるテストが localStorage へ書き込むため、毎回まっさらに戻す
  // （残っていると次のテストの「保存値と一致しているか」がずれる）
  localStorage.clear();
  resetContentsViewStoreForTest();
  resetFilterTagDataForTest();
  resetCustomViewsForTest();
  vi.mocked(api.getCustomViews).mockResolvedValue([]);
  vi.mocked(api.updateCustomViews).mockImplementation((views) => Promise.resolve(views));
});

describe('ContentsControlDrawer', () => {
  it('フィルター / 並び替え / 表示 の3タブで切り替え、既定はフィルター', async () => {
    renderDrawer();

    expect(await screen.findByRole('tab', { name: /フィルター/ })).toHaveAttribute(
      'data-state',
      'active'
    );
    expect(screen.getByRole('tab', { name: /並び替え/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^表示/ })).toBeInTheDocument();
  });

  it('フィルタータブのチップを押すと、適用ボタンを介さず URL に反映される', async () => {
    const user = userEvent.setup();
    renderDrawer();

    // 中身は lazy 読み込みなので出現を待つ。セクションは畳まれていないのでそのまま押せる
    await user.click(await screen.findByRole('button', { name: '漫画' }));

    expect(currentSearch()).toContain('ct=manga');
  });

  it('タグ一致モードの OR / AND を押すと URL の tagMode が変わる', async () => {
    const user = userEvent.setup();
    renderDrawer();

    const group = await screen.findByRole('radiogroup', { name: 'タグ一致モード' });
    expect(within(group).getByRole('radio', { name: 'OR' })).toHaveAttribute(
      'aria-checked',
      'true'
    );

    await user.click(within(group).getByRole('radio', { name: 'AND' }));
    expect(currentSearch()).toContain('tagMode=and');
    expect(within(group).getByRole('radio', { name: 'AND' })).toHaveAttribute(
      'aria-checked',
      'true'
    );

    await user.click(within(group).getByRole('radio', { name: 'OR' }));
    expect(currentSearch()).not.toContain('tagMode=and');
  });

  // 現在値は見出しではなく適用中列に集約した（2026-11）。ピル自身の選択表示と適用中チップの 2 か所に出る
  it('セクション見出しに現在値を出さない', async () => {
    renderDrawer(['/contents?ct=manga']);

    expect(await screen.findByText('作品形式')).toBeInTheDocument();
    expect(screen.queryByText('指定なし')).not.toBeInTheDocument();
    // 「漫画」はピル（選択中）と適用中チップの 1 つずつで、見出し側には出ない
    expect(screen.getAllByText('漫画')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '漫画', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '「漫画」を外す' })).toBeInTheDocument();
  });

  it('最小化の操作を持たない（開く / 閉じるだけ）', async () => {
    renderDrawer();

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByRole('button', { name: /最小化|展開/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('効いている条件の件数をタブに出す', async () => {
    renderDrawer(['/contents?ct=manga&smin=4&sort=rating:desc']);

    // フィルタはカテゴリ単位で2件（コンテンツタイプ・スコア）、並び替えは1件
    expect(await screen.findByRole('tab', { name: /フィルター\s*2/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /並び替え\s*1/ })).toBeInTheDocument();
    // 表示設定は「効いている/いない」の概念が無いので件数を出さない
    expect(screen.getByRole('tab', { name: /^表示$/ })).toBeInTheDocument();
  });

  it('並び替えタブで項目を追加すると即座に URL の sort に入る', async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(await screen.findByRole('tab', { name: /並び替え/ }));
    await user.click(screen.getByRole('button', { name: 'スコア' }));

    expect(currentSearch()).toContain('sort=rating%3Adesc');
  });

  // 通常一覧では deletedAt が全件 null で並びが id 順に縮退するだけなので候補に出さない
  it('並び替えタブの「削除日」はゴミ箱でだけ候補に出る', async () => {
    const user = userEvent.setup();
    const { unmount } = renderDrawer();
    await user.click(await screen.findByRole('tab', { name: /並び替え/ }));
    expect(screen.queryByRole('button', { name: '削除日' })).not.toBeInTheDocument();
    unmount();

    renderDrawer(['/trash']);
    await user.click(await screen.findByRole('tab', { name: /並び替え/ }));
    expect(screen.getByRole('button', { name: '削除日' })).toBeInTheDocument();
  });

  it('表示タブの表示形式はラジオで、選ぶと即座にストアへ反映される', async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(await screen.findByRole('tab', { name: /^表示/ }));
    await user.click(screen.getByRole('radio', { name: /タイル/ }));

    expect(getContentsView().viewMode).toBe('tile');
  });

  it('条件が何も無ければフッターを出さない（保存する中身が無いため）', async () => {
    renderDrawer();

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByRole('button', { name: 'ビューとして保存' })).not.toBeInTheDocument();
  });

  // カスタムビューはサイドバーが /contents? へ遷移し withViewContext も /contents 以外で no-op に
  // なるため、ゴミ箱で保存できても開き直せない。出さないことで期待を裏切らないようにする
  it('ゴミ箱では条件があってもフッター（ビュー保存）を出さない', async () => {
    renderDrawer(['/trash?ct=manga&sort=rating:desc']);

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByRole('button', { name: 'ビューとして保存' })).not.toBeInTheDocument();
  });

  it('条件があるとき、名前を付けてカスタムビューとして保存できる', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?ct=manga&sort=rating:desc']);

    await user.click(await screen.findByRole('button', { name: 'ビューとして保存' }));
    await user.type(screen.getByRole('textbox', { name: 'ビュー名' }), '未読の漫画');
    await user.click(screen.getByRole('button', { name: '保存' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({
        name: '未読の漫画',
        query: 'ct=manga&sort=rating%3Adesc',
        view: getContentsView()
      })
    ]);
    // 保存したビューを開いている状態になる
    expect(currentSearch()).toContain('view=');
  });

  it('名前が空のままでは保存できない', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?ct=manga']);

    await user.click(await screen.findByRole('button', { name: 'ビューとして保存' }));

    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
  });

  it('ビューを開いていて保存値と一致していればフッターを出さない', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ query: 'ct=manga' })]);
    renderDrawer(['/contents?view=view-1&ct=manga']);

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByText('未保存の変更')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ビューとして保存' })).not.toBeInTheDocument();
  });

  it('ビューの条件を変えると「未保存の変更」と [戻す][更新] が出る', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ query: 'ct=manga' })]);
    renderDrawer(['/contents?view=view-1&ct=game']);

    expect(await screen.findByText('未保存の変更')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '更新' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '戻す' })).toBeInTheDocument();
  });

  it('[更新] で現在の条件と表示設定が保存される', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ query: 'ct=manga' })]);
    renderDrawer(['/contents?view=view-1&ct=game&sort=title:asc']);

    await user.click(await screen.findByRole('button', { name: '更新' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-1', query: 'ct=game&sort=title%3Aasc' })
    ]);
  });

  it('[戻す] で URL が保存値へ戻る（検索語は消さない）', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getCustomViews).mockResolvedValue([
      createMockCustomView({ query: 'ct=manga&sort=rating:desc' })
    ]);
    renderDrawer(['/contents?view=view-1&ct=game&q=残る']);

    await user.click(await screen.findByRole('button', { name: '戻す' }));

    expect(currentSearch()).toContain('ct=manga');
    expect(currentSearch()).toContain('sort=rating%3Adesc');
    expect(currentSearch()).toContain('q=');
    expect(vi.mocked(api.updateCustomViews)).not.toHaveBeenCalled();
  });

  // 保存済みビューは条件を長く持ち続けるため、参照先のマスタが後から消えることがある。
  // 何も見えないのに 0 件、という状態を作らない
  it('マスタから消えたタグは「削除済み」チップとして見え、外すと URL からも消える', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getAllTags).mockResolvedValue([
      {
        id: 5,
        name: '残っているタグ',
        categoryId: null,
        primaryParentTitle: null,
        parentIds: [],
        usageCount: 0,
        aliases: []
      }
    ]);
    renderDrawer(['/contents?tag=5,12']);

    expect(await screen.findByText('削除済み(#12)')).toBeInTheDocument();
    // 残っている方は適用中チップ（✕ 付き）として通常どおり出る
    expect(
      screen.getByRole('button', { name: '「タグ 残っているタグ」を外す' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '削除済みのタグ #12 を外す' }));

    expect(currentSearch()).toContain('tag=5');
    expect(currentSearch()).not.toContain('12');
  });

  it('マスタから消えたプラットフォームも「削除済み」チップとして見える', async () => {
    renderDrawer(['/contents?pid=1,99']);

    expect(await screen.findByText('削除済み(#99)')).toBeInTheDocument();
  });

  it('統合済みのプラットフォームは「統合済み: 旧 → 新」で出る', async () => {
    vi.mocked(api.getFilterRedirects).mockResolvedValue({
      tags: [],
      platforms: [{ fromId: 5, fromName: '旧PF', to: { id: 1, name: 'サンプルストアA' } }]
    });
    renderDrawer(['/contents?pid=5']);

    expect(await screen.findByText('統合済み: 旧PF → サンプルストアA')).toBeInTheDocument();
    expect(vi.mocked(api.getFilterRedirects)).toHaveBeenCalledWith({
      tagIds: [],
      platformIds: [5]
    });
  });

  it('削除されたマイリストは欠番チップで出て、✕ で list だけ URL から消える', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?list=999&ct=manga']);

    expect(await screen.findByText('削除済み(#999)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除済みのリスト #999 を外す' }));

    expect(currentSearch()).not.toContain('list=');
    expect(currentSearch()).toContain('ct=manga');
  });

  it('タグ取得前は既存の選択を削除済み扱いしない', async () => {
    vi.mocked(api.getAllTags).mockResolvedValue([]);
    renderDrawer(['/contents?tag=12']);

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByText('削除済み(#12)')).not.toBeInTheDocument();
  });

  it('適用中チップの ✕ で、その条件のキーだけ URL から消える', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?ct=manga&smin=4']);

    await user.click(await screen.findByRole('button', { name: '「漫画」を外す' }));

    expect(currentSearch()).not.toContain('ct=');
    expect(currentSearch()).toContain('smin=4');
  });

  it('条件が 0 件なら適用中列を出さない', async () => {
    renderDrawer();

    await screen.findByRole('tab', { name: /フィルター/ });
    expect(screen.queryByText('適用中')).not.toBeInTheDocument();
  });

  it('適用中列はフィルタータブの中だけに出る', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?ct=manga']);

    expect(await screen.findByText('適用中')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /並び替え/ }));
    expect(screen.queryByText('適用中')).not.toBeInTheDocument();
  });

  it('「すべてクリア」で絞り込みと並び替えの両方が URL から消える', async () => {
    const user = userEvent.setup();
    renderDrawer(['/contents?ct=manga&sort=rating:desc&q=残る']);

    await user.click(await screen.findByRole('button', { name: 'すべてクリア' }));

    expect(currentSearch()).not.toContain('ct=');
    expect(currentSearch()).not.toContain('sort=');
    // 検索語は絞り込み条件ではないので消さない
    expect(currentSearch()).toContain('q=');
  });

  describe('フィルタータブの 4 グループ', () => {
    it('所蔵 / 作品の属性 / 評価・消化 / 日付・価格 の見出しが出る', () => {
      renderDrawer();
      for (const name of ['所蔵', '作品の属性', '評価・消化', '日付・価格']) {
        expect(screen.getByRole('heading', { name })).toBeInTheDocument();
      }
    });

    it('消化は 未消化 / 途中 / 消化済み の 3 択で、押すと URL の progress が変わる', async () => {
      const user = userEvent.setup();
      renderDrawer();
      expect(screen.getByRole('button', { name: '未消化' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '途中' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '消化済み' }));
      expect(new URLSearchParams(currentSearch()).get('progress')).toBe('completed');
    });

    it('非 admin では価格が出ず、最後の見出しは「日付」', () => {
      authState.isAdmin = false;
      renderDrawer();
      expect(screen.queryByTestId('filter-section-price')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: '日付' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: '日付・価格' })).not.toBeInTheDocument();
    });

    it('admin では価格が出て、最後の見出しは「日付・価格」', () => {
      renderDrawer();
      expect(screen.getByTestId('filter-section-price')).toBeInTheDocument();
    });
  });
});
