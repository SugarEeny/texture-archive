import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CustomViewsSection } from './CustomViewsSection';
import { resetCustomViewsForTest } from '../../utils/customViewsStore';
import { createMockCustomView } from '../../test-utils/mockCustomView';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getCustomViews: vi.fn(),
    updateCustomViews: vi.fn()
  }
}));

const viewA = createMockCustomView({ query: 'ct=manga&sort=rating:desc' });
const viewB = createMockCustomView({ id: 'view-2', name: '今月買ったもの', query: 'pt=purchase' });

const navigate = vi.fn();

// Radix のメニューは開いている間 body の pointer-events を切るため、既定のチェックを外す
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

function renderSection(initialEntries = ['/contents'], pathname = '/contents') {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <CustomViewsSection pathname={pathname} navigate={navigate} />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCustomViewsForTest();
  vi.mocked(api.getCustomViews).mockResolvedValue([viewA, viewB]);
  vi.mocked(api.updateCustomViews).mockImplementation((views) => Promise.resolve(views));
});

describe('CustomViewsSection', () => {
  it('保存済みのビューを保存順に並べる', async () => {
    renderSection();

    expect(await screen.findByText('未読の漫画')).toBeInTheDocument();
    expect(screen.getByText('今月買ったもの')).toBeInTheDocument();
  });

  it('ビューが1件も無ければ何も出さない', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([]);
    const { container } = renderSection();

    await vi.waitFor(() => expect(api.getCustomViews).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('押すと保存済みの条件を展開した URL へ遷移する（検索語やバナーは引き継がない）', async () => {
    const user = setupUser();
    renderSection(['/contents?q=検索語&publisher=3&ct=game']);

    await user.click(await screen.findByText('未読の漫画'));

    expect(navigate).toHaveBeenCalledWith('/contents?view=view-1&ct=manga&sort=rating%3Adesc');
  });

  it('開いているビューだけを選択状態にする', async () => {
    renderSection(['/contents?view=view-2&pt=purchase']);

    expect(await screen.findByRole('button', { name: '今月買ったもの' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('button', { name: '未読の漫画' })).not.toHaveAttribute('aria-current');
  });

  it('/contents 以外を見ているときはどれも選択状態にしない', async () => {
    renderSection(['/contents/12?view=view-2'], '/contents/12');

    expect(await screen.findByRole('button', { name: '今月買ったもの' })).not.toHaveAttribute(
      'aria-current'
    );
  });

  // 子アイテムを預かっている間は、詳細ページにいても現在地はこのビュー
  it('子アイテムを渡されたら該当ビューの行の下に描画し、その行を選択状態にする', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/12?view=view-2']}>
        <CustomViewsSection
          pathname='/contents/12'
          navigate={navigate}
          subItem={<span data-testid='sub'>作品名</span>}
        />
      </MemoryRouter>
    );

    const sub = await screen.findByTestId('sub');
    expect(sub.closest('[data-testid="custom-view-group"]')).toHaveTextContent('今月買ったもの');
    expect(screen.getByRole('button', { name: '今月買ったもの' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('保存済みのアイコンを行に描画する', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ icon: 'star' })]);
    const { container } = renderSection();

    // lucide はアイコンごとに `lucide-<キー>` クラスを付ける
    await vi.waitFor(() => expect(container.querySelector('.lucide-star')).toBeInTheDocument());
  });

  it('メニューからリネームできる', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: 'ビューを編集' }));
    const input = screen.getByRole('textbox', { name: 'ビュー名' });
    await user.clear(input);
    await user.type(input, '未読のマンガ');
    await user.click(screen.getByRole('button', { name: '保存' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-1', name: '未読のマンガ' }),
      expect.objectContaining({ id: 'view-2' })
    ]);
  });

  it('編集ダイアログは現在のアイコンを選択した状態で開く', async () => {
    const user = setupUser();
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ icon: 'heart' })]);
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: 'ビューを編集' }));

    expect(screen.getByRole('radio', { name: 'ハート' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '星' })).toHaveAttribute('aria-checked', 'false');
  });

  it('編集ダイアログでアイコンと名前を同時に変更できる', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: 'ビューを編集' }));
    await user.click(screen.getByRole('radio', { name: '星' }));
    const input = screen.getByRole('textbox', { name: 'ビュー名' });
    await user.clear(input);
    await user.type(input, 'お気に入り');
    await user.click(screen.getByRole('button', { name: '保存' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-1', name: 'お気に入り', icon: 'star' }),
      expect.objectContaining({ id: 'view-2' })
    ]);
  });

  it('メニューから削除できる', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: '削除' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-2' })
    ]);
  });

  it('メニューから複製すると元の直下に「〜 のコピー」が入る', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: '複製' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-1' }),
      expect.objectContaining({ name: '未読の漫画 のコピー', query: 'ct=manga&sort=rating:desc' }),
      expect.objectContaining({ id: 'view-2' })
    ]);
  });

  it('メニューの「上へ」で直前のビューと入れ替わる', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '今月買ったもの の操作' }));
    await user.click(screen.getByRole('menuitem', { name: '上へ' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-2' }),
      expect.objectContaining({ id: 'view-1' })
    ]);
  });

  it('メニューの「下へ」で直後のビューと入れ替わる', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: '下へ' }));

    expect(vi.mocked(api.updateCustomViews)).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'view-2' }),
      expect.objectContaining({ id: 'view-1' })
    ]);
  });

  // 端であることが押す前に分かるようにする（押しても何も起きない項目を残さない）
  it('先頭の「上へ」と末尾の「下へ」は押せない', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    expect(screen.getByRole('menuitem', { name: '上へ' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: '下へ' })).not.toHaveAttribute('aria-disabled');
  });

  it('開いているビューを削除したら素の一覧へ戻す（存在しない view を指したまま残さない）', async () => {
    const user = setupUser();
    renderSection(['/contents?view=view-1&ct=manga']);

    await user.click(await screen.findByRole('button', { name: '未読の漫画 の操作' }));
    await user.click(screen.getByRole('menuitem', { name: '削除' }));

    expect(navigate).toHaveBeenCalledWith('/contents');
  });
});
