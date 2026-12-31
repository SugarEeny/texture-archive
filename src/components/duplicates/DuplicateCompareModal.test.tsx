import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/services/api', () => ({
  api: {
    previewDuplicateFileSource: vi.fn(),
    applyDuplicateFileSource: vi.fn(),
    previewDuplicateMerge: vi.fn(),
    applyDuplicateMerge: vi.fn()
  }
}));

vi.mock('@/hooks/useContentsCache', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invalidateCache: vi.fn()
}));
vi.mock('@/utils/contentDeletionBus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  notifyContentsDeleted: vi.fn()
}));

import { api } from '@/services/api';
import { invalidateCache } from '@/hooks/useContentsCache';
import { notifyContentsDeleted } from '@/utils/contentDeletionBus';
import { DuplicateCompareModal } from './DuplicateCompareModal';
import {
  createMockDuplicateBrief,
  createMockDuplicatePair,
  createMockFileSourcePreview,
  createMockMergePreview
} from '@/test-utils/mockDuplicates';
import type { DuplicatePair } from '@/types/duplicates';

const previewLink = vi.mocked(api.previewDuplicateFileSource);
const applyLink = vi.mocked(api.applyDuplicateFileSource);
const previewMerge = vi.mocked(api.previewDuplicateMerge);
const applyMerge = vi.mocked(api.applyDuplicateMerge);

beforeEach(() => {
  vi.clearAllMocks();
  previewLink.mockResolvedValue(createMockFileSourcePreview());
  applyLink.mockResolvedValue({
    freedBytes: 2048,
    transferredProgress: 2,
    transferredBookmarks: 1,
    removedAnnotations: 4
  });
  previewMerge.mockResolvedValue(createMockMergePreview());
  applyMerge.mockResolvedValue({
    movedBookmarks: 2,
    movedProgress: 1,
    movedPriceRecords: 3,
    movedViewSessions: 4,
    removedAnnotations: 6
  });
});

async function renderModal(pair: DuplicatePair = createMockDuplicatePair()) {
  const onDone = vi.fn();
  const onOpenChange = vi.fn();
  let unmount = () => {};
  await act(async () => {
    ({ unmount } = render(
      <DuplicateCompareModal pair={pair} open onOpenChange={onOpenChange} onDone={onDone} />
    ));
  });
  return { onDone, onOpenChange, unmount };
}

const previewButton = () => screen.getByRole('button', { name: '下見' });
const applyButton = () => screen.getByRole('button', { name: '実行' });
// 確認ダイアログの実行ボタンはモードで名前が違う（link=共有を実行 / merge=削除して統合）
const confirmButton = () => screen.getByRole('button', { name: /共有を実行|削除して統合/ });

/** 下見 → 実行 → 確認ダイアログの実行、まで通す */
async function runThrough() {
  await userEvent.click(previewButton());
  await userEvent.click(applyButton());
  await userEvent.click(confirmButton());
}

describe('残す側の既定', () => {
  it('合計ファイルサイズが大きい方が既定で残る', async () => {
    await renderModal();
    // 作品B が 5000 バイト（作品A は 1000）
    expect(screen.getByRole('button', { name: '作品A を残す' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '作品B を残す' })).not.toBeInTheDocument();
  });

  it('残す側を変えると貸し元 / 借り手が入れ替わる', async () => {
    await renderModal();
    await userEvent.click(screen.getByRole('button', { name: '作品A を残す' }));
    await userEvent.click(previewButton());
    expect(previewLink).toHaveBeenCalledWith({ borrowerId: 2, lenderId: 1 });
  });

  // 「こちらを残す」は消える側にしか出ない。残す側を切り替えると出る場所が入れ替わる
  it('「こちらを残す」は消える側にだけ出て、切り替えると場所が入れ替わる', async () => {
    await renderModal();
    expect(screen.getByRole('button', { name: '作品A を残す' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '作品B を残す' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '作品A を残す' }));

    expect(screen.queryByRole('button', { name: '作品A を残す' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作品B を残す' })).toBeInTheDocument();
  });
});

describe('方法の選択', () => {
  // 選択中は面(bg-primary-soft)+文字色で示す。塗り(bg-primary 単独)にしない
  it('選択中の方式ボタンは bg-primary-soft を持ち、塗り（bg-primary 単独）ではない', async () => {
    await renderModal();
    const selected = screen.getByRole('button', { name: '方法 実体の共有' });
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(selected.className).toContain('bg-primary-soft');
    expect(selected.className.split(' ')).not.toContain('bg-primary');
  });

  // 確認ダイアログの実行ボタンもモードに追随する（「実行する」の一律名から変更）
  it('確認ダイアログのボタン名がモードで違う', async () => {
    const { unmount } = await renderModal();
    await userEvent.click(previewButton());
    await userEvent.click(applyButton());
    expect(screen.getByRole('button', { name: '共有を実行' })).toBeInTheDocument();
    unmount();

    await renderModal();
    await userEvent.click(screen.getByRole('button', { name: '方法 片方を削除' }));
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    expect(screen.getByRole('button', { name: '削除して統合' })).toBeInTheDocument();
  });
});

describe('下見のゲート', () => {
  it('下見をするまで実行できない', async () => {
    await renderModal();
    expect(applyButton()).toBeDisabled();
  });

  it('下見をすると実行できるようになる', async () => {
    await renderModal();
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    expect(screen.getByTestId('duplicate-preview-summary')).toHaveTextContent('2.0 KB');
  });

  it('ボタンはスクロールする本文の外に残り、下見の件数は見える位置まで動かす', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    await renderModal();
    await userEvent.click(previewButton());
    const summary = await screen.findByTestId('duplicate-preview-summary');
    expect(scroll.mock.instances).toContain(summary);
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toContainElement(summary);
    expect(body).not.toContainElement(applyButton());
    scroll.mockRestore();
  });

  // 見た件数と実行内容がずれるのが最悪なので、選択を変えたら下見をやり直させる
  it('下見のあと残す側を変えると実行できなくなる', async () => {
    await renderModal();
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: '作品A を残す' }));
    expect(applyButton()).toBeDisabled();
    expect(screen.queryByTestId('duplicate-preview-summary')).not.toBeInTheDocument();
  });

  it('下見のあと操作の種類を変えると実行できなくなる', async () => {
    await renderModal();
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: '方法 片方を削除' }));
    expect(applyButton()).toBeDisabled();
  });

  it('通らない組み合わせ（200 + ok:false）は理由を出して実行させない', async () => {
    previewLink.mockResolvedValue(
      createMockFileSourcePreview({
        ok: false,
        reason: 'already-linked',
        message: 'すでに実体を参照しています'
      })
    );
    await renderModal();
    await userEvent.click(previewButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('すでに実体を参照しています');
    expect(applyButton()).toBeDisabled();
  });
});

describe('実体を寄せる', () => {
  it('進捗としおりの既定は「引き継ぎ」', async () => {
    await renderModal();
    expect(screen.getByRole('button', { name: '進捗 引き継ぎ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'ブックマーク 引き継ぎ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  // A の 3 番目と B の 3 番目が同じ中身とは限らない
  it('ファイル数が違う場合は既定が「捨てる」になり理由も出る', async () => {
    const pair = createMockDuplicatePair({
      a: createMockDuplicateBrief({ id: 1, title: '作品A', fileCount: 1, totalBytes: 1000 }),
      b: createMockDuplicateBrief({ id: 2, title: '作品B', fileCount: 3, totalBytes: 5000 })
    });
    await renderModal(pair);

    expect(screen.getByRole('button', { name: '進捗 破棄' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('alert')).toHaveTextContent('ファイル数が違うため');
  });

  it('選んだ進捗・しおりの扱いがそのまま送られる', async () => {
    const { onDone } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'ブックマーク 破棄' }));
    await runThrough();

    await waitFor(() =>
      expect(applyLink).toHaveBeenCalledWith({
        borrowerId: 1,
        lenderId: 2,
        progress: 'transfer',
        bookmarks: 'discard'
      })
    );
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('実体を「作品B」に共有'));
  });

  it('確認ダイアログに影響量が出る', async () => {
    await renderModal();
    await userEvent.click(previewButton());
    await userEvent.click(applyButton());

    const summary = await screen.findByTestId('duplicate-confirm-summary');
    expect(summary).toHaveTextContent('「作品A」のファイル実体を削除');
    expect(screen.getByText('・ファイル 3 件を削除')).toBeInTheDocument();
    expect(screen.getByText('・注釈 4 件を削除')).toBeInTheDocument();
  });
});

describe('統合削除', () => {
  async function openMergeWithPreview() {
    const rendered = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: '方法 片方を削除' }));
    await userEvent.click(previewButton());
    await screen.findByTestId('duplicate-merge-diff');
    return rendered;
  }

  it('下見の前は項目の採用を選べない', async () => {
    await renderModal();
    await userEvent.click(screen.getByRole('button', { name: '方法 片方を削除' }));
    expect(screen.queryByTestId('duplicate-merge-diff')).not.toBeInTheDocument();
  });

  it('差分のある項目だけ並び、同じ項目は折りたたまれる', async () => {
    await openMergeWithPreview();
    expect(screen.getByText('タイトル')).toBeInTheDocument();
    expect(screen.getByText('評価')).toBeInTheDocument();
    // same: true の「ラベル」は details の中
    expect(screen.getByText('差分の無い項目 1 件')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ラベル の採用 残す側' })).not.toBeInTheDocument();
  });

  it('タグは union も選べるが単値の項目は 2 択', async () => {
    await openMergeWithPreview();
    expect(screen.getByRole('button', { name: 'タグ の採用 両方' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'タイトル の採用 両方' })).not.toBeInTheDocument();
  });

  it('選んだ採用が adopt として送られる', async () => {
    const { onDone } = await openMergeWithPreview();
    await userEvent.click(screen.getByRole('button', { name: '評価 の採用 消える側' }));
    await userEvent.click(screen.getByRole('button', { name: 'タグ の採用 両方' }));

    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() =>
      expect(applyMerge).toHaveBeenCalledWith({
        keepId: 2,
        dropId: 1,
        adopt: { score: 'drop', tags: 'union' }
      })
    );
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('「作品B」に統合'));
  });

  it('採用を選ばなければ adopt は空（残す側の値を保つ）', async () => {
    await openMergeWithPreview();
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() =>
      expect(applyMerge).toHaveBeenCalledWith({ keepId: 2, dropId: 1, adopt: {} })
    );
  });

  it('本実行の 409 はエラーとして出し、成功扱いにしない', async () => {
    applyMerge.mockRejectedValue(new Error('他の作品がこの作品のファイル実体を参照しています'));
    const { onDone } = await openMergeWithPreview();
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        '他の作品がこの作品のファイル実体を参照しています'
      )
    );
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('根拠の表示', () => {
  it('一致の根拠と別プラットフォーム版であることを出す', async () => {
    await renderModal();
    expect(screen.getByTestId('duplicate-compare-reason')).toHaveTextContent(
      '代表点 14/16 点が一致'
    );
    expect(screen.getByText(/別プラットフォーム/)).toHaveTextContent('DLsite ↔ FANZA');
  });
});

describe('実行後の後片付け', () => {
  // 一覧はページごとにキャッシュを持つので、消した作品は無効化しないと
  // 戻ったときに残ったまま見える（リロードで消えるのはキャッシュが捨てられるから）
  const cacheMock = vi.mocked(invalidateCache);
  const deletedMock = vi.mocked(notifyContentsDeleted);

  /** 統合削除を選んで下見まで通す（上の describe のヘルパーはスコープ外） */
  async function openMerge() {
    const rendered = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: '方法 片方を削除' }));
    await userEvent.click(previewButton());
    await screen.findByTestId('duplicate-merge-diff');
    return rendered;
  }

  it('統合削除のあと、他ページの一覧キャッシュを無効化する', async () => {
    applyMerge.mockResolvedValue({
      movedBookmarks: 0,
      movedProgress: 0,
      movedPriceRecords: 0,
      movedViewSessions: 0,
      removedAnnotations: 0
    });
    await openMerge();
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() => expect(cacheMock).toHaveBeenCalled());
  });

  it('統合削除のあと、消えた作品を常駐機能へ伝える', async () => {
    // 再生キューに残ると、存在しない作品を参照し続ける
    applyMerge.mockResolvedValue({
      movedBookmarks: 0,
      movedProgress: 0,
      movedPriceRecords: 0,
      movedViewSessions: 0,
      removedAnnotations: 0
    });
    await openMerge();
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    // 既定の残す側は合計サイズが大きい b(id=2)。消えるのは a(id=1)
    await waitFor(() => expect(deletedMock).toHaveBeenCalledWith([1], { permanent: true }));
  });

  it('実体寄せのあとも同じ後片付けをする', async () => {
    // 借り手は消えないが実体を失うので、一覧の表示（サイズ等）が変わり、
    // 再生キューからも外さないと存在しないファイルを参照し続ける
    applyLink.mockResolvedValue({
      freedBytes: 1000,
      transferredProgress: 0,
      transferredBookmarks: 0,
      removedAnnotations: 0
    });
    await renderModal();
    await userEvent.click(previewButton());
    await screen.findByTestId('duplicate-preview-summary');
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() => expect(cacheMock).toHaveBeenCalled());
    expect(deletedMock).toHaveBeenCalledWith([1], { permanent: false });
  });

  it('失敗したときは後片付けをしない', async () => {
    applyMerge.mockRejectedValue(new Error('整理できません'));
    await openMerge();
    await userEvent.click(applyButton());
    await userEvent.click(confirmButton());

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(cacheMock).not.toHaveBeenCalled();
    expect(deletedMock).not.toHaveBeenCalled();
  });
});
