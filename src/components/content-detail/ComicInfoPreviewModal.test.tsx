import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../services/api';
import { ComicInfoPreviewModal } from './ComicInfoPreviewModal';
import type { ComicInfoPreviewResponse } from '../../types/comicInfo';

vi.mock('../../services/api');

const baseResponse: ComicInfoPreviewResponse = {
  xml: '<ComicInfo><Manga>Unknown</Manga></ComicInfo>',
  reason: null,
  dropped: { creators: [], tags: [], pageTypes: [] },
  existing: 'none',
  currentHash: 'a'.repeat(64),
  writtenHash: null,
  writtenAt: null
};

beforeEach(() => {
  vi.mocked(api.getComicInfoPreview).mockReset();
  vi.mocked(api.getComicInfoPreview).mockResolvedValue(baseResponse);
  vi.mocked(api.writeComicInfo).mockReset();
});

describe('ComicInfoPreviewModal', () => {
  it('閉じている間は API を呼ばない', () => {
    render(<ComicInfoPreviewModal open={false} onOpenChange={vi.fn()} contentId={1} />);
    expect(api.getComicInfoPreview).not.toHaveBeenCalled();
  });

  it('読み込み中は「読み込み中…」を出す', async () => {
    vi.mocked(api.getComicInfoPreview).mockImplementation(() => new Promise(() => {}));
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByText('読み込み中…')).toBeInTheDocument();
  });

  it('xml が pre に出る', async () => {
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByText(baseResponse.xml as string)).toBeInTheDocument();
  });

  it('コピーで clipboard.writeText が xml で呼ばれ「コピーしました」が出る', async () => {
    // userEvent.setup() は navigator.clipboard に自前のスタブを差し込む（jsdom に無いため）。
    // その writeText を spy 化してアサーションに使う（差し替えると setup() 内部の getter と競合する）
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    await screen.findByText(baseResponse.xml as string);
    await user.click(screen.getByRole('button', { name: 'コピー' }));
    expect(writeText).toHaveBeenCalledWith(baseResponse.xml);
    expect(await screen.findByText('コピーしました')).toBeInTheDocument();
  });

  it.each([
    ['unsupported', 'この作品は書き出しに対応していません（cbz を 1 つ持つ漫画 / CG 集のみ）'],
    ['multi-file', 'ファイルが複数あるため対応していません'],
    ['no-pages', 'ページがありません']
  ] as const)('reason=%s のとき「%s」を出す', async (reason, label) => {
    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      xml: null,
      reason,
      dropped: { creators: [], tags: [], pageTypes: [] },
      existing: 'none',
      currentHash: null,
      writtenHash: null,
      writtenAt: null
    });
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it('dropped があると警告枠と各行を出す', async () => {
    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      ...baseResponse,
      dropped: { creators: ['A, B'], tags: ['タグ, X'], pageTypes: [3, 7] }
    });
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByText('ComicInfo に書けなかった項目')).toBeInTheDocument();
    expect(
      screen.getByText('役割が写せないクリエイター / カンマを含む名前: A, B')
    ).toBeInTheDocument();
    expect(screen.getByText('カンマを含むタグ: タグ, X')).toBeInTheDocument();
    expect(screen.getByText('語彙外の種別を落としたページ: 3, 7')).toBeInTheDocument();
  });

  it('dropped が空なら警告枠を出さない', async () => {
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    await screen.findByText(baseResponse.xml as string);
    expect(screen.queryByText('ComicInfo に書けなかった項目')).not.toBeInTheDocument();
  });

  it('existing が foreign なら xml の下に状態行（他ツール製の注記）を出す', async () => {
    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      ...baseResponse,
      existing: 'foreign'
    });
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(
      await screen.findByText(
        'この cbz には他のツールが作った ComicInfo.xml があります。書き込むと置き換わります'
      )
    ).toBeInTheDocument();
  });

  it('未書き込みなら状態行に「まだ cbz に書き込んでいません」を出す', async () => {
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByText('まだ cbz に書き込んでいません')).toBeInTheDocument();
  });

  it('失敗したらエラーメッセージを出す', async () => {
    vi.mocked(api.getComicInfoPreview).mockRejectedValue(new Error('boom'));
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(
      await screen.findByText('ComicInfo のプレビューを取得できませんでした')
    ).toBeInTheDocument();
  });

  it('xml がある時だけ書き込み footer（「cbz に書き込む」）を出す', async () => {
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    expect(await screen.findByRole('button', { name: 'cbz に書き込む' })).toBeInTheDocument();
  });

  it('xml が無い（reason あり）時は書き込み footer を出さない', async () => {
    vi.mocked(api.getComicInfoPreview).mockResolvedValue({
      xml: null,
      reason: 'unsupported',
      dropped: { creators: [], tags: [], pageTypes: [] },
      existing: 'none',
      currentHash: null,
      writtenHash: null,
      writtenAt: null
    });
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    await screen.findByText(
      'この作品は書き出しに対応していません（cbz を 1 つ持つ漫画 / CG 集のみ）'
    );
    expect(screen.queryByRole('button', { name: 'cbz に書き込む' })).not.toBeInTheDocument();
  });

  it('writing 中は backdrop クリックで閉じない', async () => {
    vi.mocked(api.writeComicInfo).mockImplementation(() => new Promise(() => {}));
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<ComicInfoPreviewModal open onOpenChange={onOpenChange} contentId={1} />);
    await user.click(await screen.findByRole('button', { name: 'cbz に書き込む' }));
    await user.click(await screen.findByRole('button', { name: '書き込む' }));
    expect(await screen.findByText('書き込んでいます…')).toBeInTheDocument();

    fireEvent.pointerDown(document.body, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('書き込み完了で api.getComicInfoPreview が再度呼ばれる', async () => {
    vi.mocked(api.writeComicInfo).mockResolvedValue({
      status: 'written',
      writtenHash: 'a'.repeat(64),
      writtenAt: '2024-03-08T00:00:00.000Z',
      fileSize: 100,
      existingBefore: 'none'
    });
    const user = userEvent.setup();
    render(<ComicInfoPreviewModal open onOpenChange={vi.fn()} contentId={1} />);
    await user.click(await screen.findByRole('button', { name: 'cbz に書き込む' }));
    await user.click(await screen.findByRole('button', { name: '書き込む' }));

    await waitFor(() => expect(screen.getByText('書き込みました')).toBeInTheDocument());
    expect(api.getComicInfoPreview).toHaveBeenCalledTimes(2);
  });
});
