import { forwardRef, useImperativeHandle } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnifiedModal } from '../UnifiedModal';
import { FileListModalContent, FILE_LIST_MODAL_CLASS } from './FileListModalContent';
import { localArchiveContentKey } from './buildPickerRows';
import type { PickerSource } from './pickerTypes';

vi.mock('react-virtuoso', () => ({
  Virtuoso: forwardRef(function V(
    {
      data,
      itemContent,
      context,
      components
    }: {
      data: unknown[];
      itemContent: (i: number, item: unknown, ctx: unknown) => React.ReactNode;
      context: unknown;
      components: { List: React.ComponentType<{ children: React.ReactNode }> };
    },
    ref
  ) {
    useImperativeHandle(ref, () => ({ scrollIntoView: vi.fn() }));
    const List = components.List;
    return (
      <List>
        {data.map((item, i) => (
          <div key={i}>{itemContent(i, item, context)}</div>
        ))}
      </List>
    );
  })
}));
vi.mock('../../utils/zipEntry', () => ({
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));
vi.mock('../../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(() => new Promise(() => {})),
    getVideoFrameUrl: vi.fn(() => '/f'),
    getContentPageUrl: vi.fn((id: number, p: number) => `/c/${id}/p/${p}`)
  }
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
});

const file = (name: string, size?: number) => {
  const f = new File(['x'], name);
  if (size != null) Object.defineProperty(f, 'size', { value: size });
  return f;
};
const src = (o: Partial<PickerSource> = {}): PickerSource => ({
  slotId: 's',
  localFiles: [],
  zipContents: new Map(),
  ...o
});

function setup(
  source: PickerSource,
  over: Partial<React.ComponentProps<typeof FileListModalContent>> = {}
) {
  const h = { onClose: vi.fn(), onPick: vi.fn() };
  render(
    <UnifiedModal open onOpenChange={() => {}} className={FILE_LIST_MODAL_CLASS}>
      <FileListModalContent isOpen source={source} {...h} {...over} />
    </UnifiedModal>
  );
  return h;
}

describe('FileListModalContent', () => {
  it('開くと先頭のサムネにできる行が選ばれ、フッターに名前と主ボタンが出る', () => {
    setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    const footer = screen.getByRole('button', { name: 'サムネイルに設定して閉じる' });
    expect(footer).toBeEnabled();
    expect(screen.getAllByText('a.jpg').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'ファイル一覧' })).toBeInTheDocument();
  });

  it('別の行を選ぶと、フッターの主ボタンでその画像が onPick に渡り閉じる', async () => {
    const b = file('b.jpg');
    const { onPick, onClose } = setup(src({ localFiles: [file('a.jpg'), b] }));
    await userEvent.click(screen.getByText('b.jpg'));
    await userEvent.click(screen.getByRole('button', { name: 'サムネイルに設定して閉じる' }));
    await waitFor(() =>
      expect(onPick).toHaveBeenCalledWith({ kind: 'file', file: b, previewUrl: 'blob:x' })
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('画像行のダブルクリックで即設定して閉じる', async () => {
    const a = file('a.jpg');
    const { onPick, onClose } = setup(src({ localFiles: [a] }));
    await userEvent.dblClick(screen.getAllByRole('option')[0]);
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it('50MB 超の画像は理由を出して主ボタンを無効にする', () => {
    setup(src({ localFiles: [file('big.png', 60 * 1024 * 1024)] }));
    expect(
      screen.getByText('大きすぎるためサムネイルにできません（50MB まで）')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'サムネイルに設定して閉じる' })).toBeDisabled();
  });

  it('現在のサムネイルなら主ボタンが「再設定して閉じる」', () => {
    const a = file('a.jpg');
    setup(src({ localFiles: [a] }), { current: { file: a } });
    expect(screen.getByRole('button', { name: '再設定して閉じる' })).toBeInTheDocument();
  });

  it('書庫 1 つだけなら最初から中に入って開き、戻るで最上位へ・選択は残る', async () => {
    const zip = file('book.cbz');
    const zipContents = new Map([
      [
        localArchiveContentKey('s', zip),
        [
          { name: 'p1.jpg', size: 1 },
          { name: 'p2.jpg', size: 1 }
        ]
      ]
    ]);
    setup(src({ localFiles: [zip], zipContents }));
    expect(screen.getByText('2 件')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: /戻る/ }));
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(within(options[0]).getByText('book.cbz')).toBeInTheDocument();
  });

  it('絞り込みで行が減る（かなを区別しない）', async () => {
    setup(src({ localFiles: [file('ひらがな.jpg'), file('other.jpg')] }));
    await userEvent.type(screen.getByLabelText('ファイル名で絞り込み'), 'ヒラガナ');
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('onRemoveLocalFile があれば選択行に削除ボタンが出て、添字を渡す', async () => {
    const onRemoveLocalFile = vi.fn();
    setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }), { onRemoveLocalFile });
    await userEvent.click(screen.getByText('b.jpg'));
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onRemoveLocalFile).toHaveBeenCalledWith(1);
  });

  it('onRemoveLocalFile が無ければ削除ボタンは出ない', () => {
    setup(src({ localFiles: [file('a.jpg')] }));
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('SP: 行をタップするとプレビュー面へ移り（見出しに戻るボタン）、戻ると一覧面へ戻る', async () => {
    setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    expect(screen.queryByRole('button', { name: '一覧へ戻る' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('b.jpg'));
    expect(screen.getByRole('button', { name: '一覧へ戻る' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    expect(screen.queryByRole('button', { name: '一覧へ戻る' })).not.toBeInTheDocument();
  });

  it('SP の面の切り替えは max-sm:hidden で行う（JS のメディアクエリを使わない）', async () => {
    setup(src({ localFiles: [file('a.jpg')] }));
    const list = screen.getByRole('listbox').closest('.w-80') as HTMLElement;
    expect(list.className).not.toContain('max-sm:hidden');
    await userEvent.click(screen.getByRole('option'));
    expect(list.className).toContain('max-sm:hidden');
  });

  it('動画を選ぶと操作帯が出て、フッターに「のフレームを設定します」が出る', async () => {
    setup(src({ localFiles: [file('a.mp4')] }));
    expect(screen.getByLabelText('再生位置')).toBeInTheDocument();
    expect(screen.getByText(/のフレームを設定します/)).toBeInTheDocument();
  });

  it('何も選べない（pickable な行が無い）ときは空状態・主ボタン無効', () => {
    setup(src({ localFiles: [file('a.txt')] }));
    expect(screen.getByTestId('preview-empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'サムネイルに設定して閉じる' })).toBeDisabled();
  });

  it('閉じるボタンで onClose', async () => {
    const { onClose } = setup(src({ localFiles: [file('a.jpg')] }));
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('音声行は選択でき、音声プレビューを出す', () => {
    setup(src({ localFiles: [file('a.mp3')] }));
    expect(screen.getByTestId('preview-audio')).toBeInTheDocument();
  });
});
