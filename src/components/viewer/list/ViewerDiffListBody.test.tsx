import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffListBody } from './ViewerDiffListBody';
import type { useDiffGroups } from '../../../hooks/viewer/useDiffGroups';
import type { DiffGroupPageRef, DiffGroupsResponse } from '../../../types/diffGroups';

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

let mockIsAdmin = true;
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: mockIsAdmin })
}));

type DiffGroupsProp = Pick<
  ReturnType<typeof useDiffGroups>,
  'loaded' | 'data' | 'groups' | 'memberContentIds' | 'status' | 'edited' | 'edit' | 'recompute'
>;

const page = (contentId: number, p: number): DiffGroupPageRef => ({ contentId, page: p });

function makeDiffGroups(over: Partial<DiffGroupsProp> = {}): DiffGroupsProp {
  return {
    loaded: true,
    data: null,
    groups: [],
    memberContentIds: [1],
    status: null,
    edited: false,
    edit: vi.fn().mockResolvedValue(true),
    recompute: vi.fn().mockResolvedValue({ ok: true, truncated: false, pageCount: 0 }),
    ...over
  };
}

const noVariantLabel = () => undefined;

function renderBody(over: Partial<React.ComponentProps<typeof ViewerDiffListBody>> = {}) {
  const onGoto = vi.fn();
  const onGotoVariant = vi.fn();
  const props = {
    contentId: 1,
    totalPages: 10,
    currentPage: 1,
    diffGroups: makeDiffGroups(),
    variantLabelFor: noVariantLabel,
    onGoto,
    onGotoVariant,
    ...over
  };
  const utils = render(<ViewerDiffListBody {...props} />);
  return { ...utils, onGoto, onGotoVariant, diffGroups: props.diffGroups };
}

beforeEach(() => {
  mockIsAdmin = true;
});

describe('ViewerDiffListBody', () => {
  it('未計算なら空状態 none が出る', () => {
    renderBody({ diffGroups: makeDiffGroups({ status: 'none' }) });
    expect(screen.getByTestId('diff-empty-state')).toBeInTheDocument();
    expect(screen.getByText('未計算です')).toBeInTheDocument();
  });

  it('0 組なら空状態 empty が出る', () => {
    renderBody({ diffGroups: makeDiffGroups({ status: 'computed', groups: [] }) });
    expect(screen.getByTestId('diff-empty-state')).toBeInTheDocument();
    expect(screen.getByText('差分グループはありません')).toBeInTheDocument();
  });

  it('グループが2件あれば「グループ 1」「グループ 2」の見出しで描かれる', () => {
    const groups: DiffGroupsResponse['groups'] = [
      { groupNo: 0, pages: [page(1, 1), page(1, 2)] },
      { groupNo: 3, pages: [page(1, 5), page(1, 6)] }
    ];
    renderBody({ diffGroups: makeDiffGroups({ status: 'computed', groups }) });
    expect(screen.getByText('グループ 1')).toBeInTheDocument();
    expect(screen.getByText('グループ 2')).toBeInTheDocument();
  });

  it('状態行に組数・枚数が出る', () => {
    const groups: DiffGroupsResponse['groups'] = [
      { groupNo: 0, pages: [page(1, 1), page(1, 2)] },
      { groupNo: 1, pages: [page(1, 5), page(1, 6), page(1, 7)] }
    ];
    renderBody({ diffGroups: makeDiffGroups({ status: 'computed', groups }) });
    expect(screen.getByText(/2 組 \/ 5 枚/)).toBeInTheDocument();
  });

  it('同じ作品のページをタップすると onGoto が呼ばれる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const user = userEvent.setup();
    const { onGoto, onGotoVariant } = renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups })
    });
    await user.click(screen.getByRole('button', { name: '3 ページ' }));
    expect(onGoto).toHaveBeenCalledWith(3);
    expect(onGotoVariant).not.toHaveBeenCalled();
  });

  it('別作品のページをタップすると onGotoVariant が呼ばれる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(2, 4)] }];
    const user = userEvent.setup();
    const { onGoto, onGotoVariant } = renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups })
    });
    await user.click(screen.getByRole('button', { name: '4 ページ' }));
    expect(onGotoVariant).toHaveBeenCalledWith(2, 4);
    expect(onGoto).not.toHaveBeenCalled();
  });

  it('「選択」を押すとタップがジャンプでなく選択になる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const user = userEvent.setup();
    const { onGoto } = renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups })
    });
    await user.click(screen.getByRole('button', { name: '選択' }));
    await user.click(screen.getByRole('button', { name: '3 ページ' }));
    expect(onGoto).not.toHaveBeenCalled();
    expect(screen.getByTestId('diff-selection-bar')).toBeInTheDocument();
    expect(screen.getByText(/選択中/)).toBeInTheDocument();
  });

  it('選択後「まとめる」を押すと edit(merge, refs) が呼ばれ、成功後に選択が空になる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const editMock = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();
    renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups, edit: editMock })
    });
    await user.click(screen.getByRole('button', { name: '選択' }));
    await user.click(screen.getByRole('button', { name: '3 ページ' }));
    await user.click(screen.getByRole('button', { name: '4 ページ' }));
    await user.click(screen.getByRole('button', { name: 'まとめる' }));

    expect(editMock).toHaveBeenCalledWith('merge', [page(1, 3), page(1, 4)]);
    // 選択モード自体は維持されるが、選択の中身は空になる（グループ構造が変わったため）
    await waitFor(() => {
      expect(screen.getByTestId('diff-selection-bar').textContent).toContain('0');
    });
  });

  it('選択後「グループから外す」を押すと edit(remove, refs) が呼ばれる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const editMock = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();
    renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups, edit: editMock })
    });
    await user.click(screen.getByRole('button', { name: '選択' }));
    await user.click(screen.getByRole('button', { name: '3 ページ' }));
    await user.click(screen.getByRole('button', { name: 'グループから外す' }));

    expect(editMock).toHaveBeenCalledWith('remove', [page(1, 3)]);
  });

  it('選択したページがどのグループにも属さないとき「グループから外す」は disabled', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const user = userEvent.setup();
    renderBody({
      contentId: 1,
      totalPages: 10,
      diffGroups: makeDiffGroups({ status: 'computed', groups })
    });
    await user.click(screen.getByRole('button', { name: '選択' }));
    // グループ外のページ（未所属）を開いて選択する
    await user.click(screen.getByText('この作品でグループに入っていないページ（8）'));
    await user.click(screen.getByRole('button', { name: '1 ページ' }));

    expect(screen.getByRole('button', { name: 'グループから外す' })).toBeDisabled();
  });

  it('再計算が conflict なら確認段が出て、確定すると recompute(true) が呼ばれる', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const recomputeMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'conflict' })
      .mockResolvedValueOnce({ ok: true, truncated: false, pageCount: 4 });
    const user = userEvent.setup();
    renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups, recompute: recomputeMock })
    });
    await user.click(screen.getByRole('button', { name: /再計算/ }));
    expect(await screen.findByTestId('diff-recompute-confirm')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '手直しを捨てて計算し直す' }));
    expect(recomputeMock).toHaveBeenNthCalledWith(2, true);
  });

  it('再計算が失敗したら理由を出し、一覧はそのまま残る', async () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    const recomputeMock = vi.fn().mockResolvedValue({ ok: false, reason: 'error' });
    const user = userEvent.setup();
    renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups, recompute: recomputeMock })
    });
    await user.click(screen.getByRole('button', { name: /再計算/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('計算に失敗しました');
    expect(screen.getByText('グループ 1', { exact: false })).toBeInTheDocument();
  });

  it('非 admin は選択・再計算の操作が一切出ない', () => {
    mockIsAdmin = false;
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(1, 4)] }];
    renderBody({ diffGroups: makeDiffGroups({ status: 'computed', groups }) });
    expect(screen.queryByRole('button', { name: '選択' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /再計算/ })).not.toBeInTheDocument();
  });

  it('家族が2件以上のとき variantLabelFor の結果がサムネイルへ出る', () => {
    const groups: DiffGroupsResponse['groups'] = [{ groupNo: 0, pages: [page(1, 3), page(2, 3)] }];
    renderBody({
      contentId: 1,
      diffGroups: makeDiffGroups({ status: 'computed', groups, memberContentIds: [1, 2] }),
      variantLabelFor: (contentId: number) => (contentId === 2 ? 'variant1' : undefined)
    });
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });

  it('再計算が truncated なら注記が出る', async () => {
    const recomputeMock = vi.fn().mockResolvedValue({ ok: true, truncated: true, pageCount: 9999 });
    const user = userEvent.setup();
    renderBody({
      diffGroups: makeDiffGroups({ status: 'none', recompute: recomputeMock })
    });
    await user.click(screen.getByRole('button', { name: '今すぐ計算' }));
    expect(await screen.findByText('ページ数が多いため一部だけ調べました')).toBeInTheDocument();
  });
});
