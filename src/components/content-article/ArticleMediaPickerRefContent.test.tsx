import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArticleMediaPickerPages } from './ArticleMediaPickerPages';
import { ArticleMediaPickerFiles } from './ArticleMediaPickerFiles';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import { api } from '../../services/api';

vi.mock('../../services/api');

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getContentPageUrl).mockImplementation(
    (id, n) => `/api/contents/${id}/page/${n}?q=thumb`
  );
  vi.mocked(api.getContentPageMetas).mockResolvedValue({ metas: [] });
});

describe('ArticleMediaPickerPages: refContentId（差分の作品のページを挿す）', () => {
  const diff = createMockContentDetail({ id: 9, contentTypeId: 'manga', totalPages: 4 });

  it('refContentId を渡すと ta:content/<ID>/page/N を返し、メタと URL は対象の作品の id で取る', async () => {
    const onPick = vi.fn();
    render(<ArticleMediaPickerPages content={diff} refContentId={9} onPick={onPick} />);

    await userEvent.click(screen.getByRole('button', { name: 'ページ3' }));

    expect(onPick).toHaveBeenCalledWith('![ページ3](ta:content/9/page/3)');
    expect(api.getContentPageMetas).toHaveBeenCalledWith(9);
    expect(api.getContentPageUrl).toHaveBeenCalledWith(9, 3, 'thumb');
  });

  it('refContentId を渡さなければ従来どおり ta:page/N', async () => {
    const onPick = vi.fn();
    render(<ArticleMediaPickerPages content={diff} onPick={onPick} />);

    await userEvent.click(screen.getByRole('button', { name: 'ページ3' }));

    expect(onPick).toHaveBeenCalledWith('![ページ3](ta:page/3)');
  });
});

describe('ArticleMediaPickerFiles: refContentId（差分の作品のファイルを挿す）', () => {
  const diff = createMockContentDetail({
    id: 9,
    contentTypeId: 'voice',
    files: [
      createMockContentDetailFile({
        fileIndex: 0,
        fileName: '0001.wav',
        originalName: '声.wav',
        length: null
      })
    ]
  });

  it('refContentId を渡すと ta:content/<ID>/file/N を返す（alt は元の名前）', async () => {
    const onPick = vi.fn();
    render(<ArticleMediaPickerFiles content={diff} refContentId={9} onPick={onPick} />);

    await userEvent.click(screen.getByRole('button', { name: /声\.wav/ }));

    expect(onPick).toHaveBeenCalledWith('![声.wav](ta:content/9/file/0)');
  });

  it('refContentId を渡さなければ従来どおり ta:file/N', async () => {
    const onPick = vi.fn();
    render(<ArticleMediaPickerFiles content={diff} onPick={onPick} />);

    await userEvent.click(screen.getByRole('button', { name: /声\.wav/ }));

    expect(onPick).toHaveBeenCalledWith('![声.wav](ta:file/0)');
  });
});

describe('ArticleMediaPickerPages: グリッド', () => {
  const manga = (totalPages: number) =>
    createMockContentDetail({ id: 7, contentTypeId: 'manga', totalPages });

  it('ページグリッドを出し、メタ由来のファイル名を title に持つ。選ぶと page 参照を返す', async () => {
    vi.mocked(api.getContentPageMetas).mockResolvedValue({
      metas: [{ page: 3, width: 800, height: 1200, filePath: '1.cbz', fileName: '003.jpg' }]
    });
    const onPick = vi.fn();
    render(<ArticleMediaPickerPages content={manga(5)} onPick={onPick} />);

    await waitFor(() => expect(screen.getByTitle('003.jpg')).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /^ページ\d+$/ })).toHaveLength(5);
    expect(api.getContentPageUrl).toHaveBeenCalledWith(7, 3, 'thumb');

    await userEvent.click(screen.getByRole('button', { name: 'ページ3' }));
    expect(onPick).toHaveBeenCalledWith('![ページ3](ta:page/3)');
  });

  it('getContentPageMetas が失敗してもグリッドは描画され選択できる', async () => {
    vi.mocked(api.getContentPageMetas).mockRejectedValue(new Error('boom'));
    const onPick = vi.fn();
    render(<ArticleMediaPickerPages content={manga(4)} onPick={onPick} />);

    await userEvent.click(await screen.findByRole('button', { name: 'ページ2' }));
    expect(onPick).toHaveBeenCalledWith('![ページ2](ta:page/2)');
  });

  it('100 ページを超えるとページ番号ジャンプでスクロールし、以下では入力を出さない', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { unmount } = render(<ArticleMediaPickerPages content={manga(120)} onPick={vi.fn()} />);

    await userEvent.type(screen.getByLabelText('ページ番号'), '42');
    await userEvent.click(screen.getByRole('button', { name: '移動' }));
    expect(scrollIntoView).toHaveBeenCalled();
    expect(scrollIntoView.mock.instances[0]).toBe(screen.getByRole('button', { name: 'ページ42' }));
    unmount();

    render(<ArticleMediaPickerPages content={manga(5)} onPick={vi.fn()} />);
    expect(screen.queryByLabelText('ページ番号')).not.toBeInTheDocument();
  });

  it('totalPages が 0 なら空メッセージを出し、メタも取らない', () => {
    render(<ArticleMediaPickerPages content={manga(0)} onPick={vi.fn()} />);
    expect(screen.getByText('表示できるページがありません')).toBeInTheDocument();
    expect(api.getContentPageMetas).not.toHaveBeenCalled();
  });
});

describe('ArticleMediaPickerFiles: 一覧', () => {
  const video = (files: ReturnType<typeof createMockContentDetailFile>[]) =>
    createMockContentDetail({ id: 7, contentTypeId: 'video', files });

  it('長さを出し、選ぶと file 参照（0 始まり）を返す', async () => {
    const onPick = vi.fn();
    render(
      <ArticleMediaPickerFiles
        content={video([
          createMockContentDetailFile({ fileIndex: 0, fileName: 'ep01.mp4', length: 65000 }),
          createMockContentDetailFile({ fileIndex: 1, fileName: 'ep02.mp4', length: null })
        ])}
        onPick={onPick}
      />
    );
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(api.getContentPageMetas).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /ep02\.mp4/ }));
    expect(onPick).toHaveBeenCalledWith('![ep02.mp4](ta:file/1)');
  });

  it('元の名前があれば行に見せ、挿入する alt も元の名前にする（参照は fileIndex のまま）', async () => {
    const onPick = vi.fn();
    render(
      <ArticleMediaPickerFiles
        content={video([
          createMockContentDetailFile({
            fileIndex: 0,
            fileName: '0001.mp4',
            originalName: '第1話.mp4',
            length: null
          }),
          createMockContentDetailFile({ fileIndex: 1, fileName: '0002.mp4', length: null })
        ])}
        onPick={onPick}
      />
    );
    expect(screen.queryByText('0001.mp4')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /0002\.mp4/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /第1話\.mp4/ }));
    expect(onPick).toHaveBeenCalledWith('![第1話.mp4](ta:file/0)');
  });

  it('files が空なら空メッセージを出す', () => {
    render(<ArticleMediaPickerFiles content={video([])} onPick={vi.fn()} />);
    expect(screen.getByText('ファイルがありません')).toBeInTheDocument();
  });
});
