import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditSlotTabs } from './EditSlotTabs';
import { useZipContents } from '../../hooks/useZipContents';

vi.mock('../../hooks/useZipContents', () => ({
  useZipContents: vi.fn()
}));

vi.mock('../UnifiedModal', () => ({
  UnifiedModal: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role='dialog'>{children}</div> : null
}));
vi.mock('@/components/ui/dialog', () => ({
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}));

type Slots = Parameters<typeof EditSlotTabs>[0]['slots'];

// useEditFileSlots の完全な戻り値ではなくテストに必要な部分集合のため、一箇所で cast する
const makeSlots = (overrides: Record<string, unknown> = {}): Slots =>
  ({
    existingSlots: [
      {
        kind: 'existing-main' as const,
        id: 'main',
        label: 'ch1',
        contentId: undefined,
        files: [{ fileIndex: 0, fileName: 'main.cbz', length: null }],
        markedForDeletion: false
      },
      {
        kind: 'existing-variant' as const,
        id: 'variant_5',
        contentId: 5,
        label: 'dlc1',
        files: [],
        markedForDeletion: false
      }
    ],
    newVariantSlots: [],
    newFilesPerSlot: {} as Record<string, File[]>,
    deletedExistingFilesPerSlot: {} as Record<string, Set<number>>,
    updateExistingSlotLabel: vi.fn(),
    markForDeletion: vi.fn(),
    restoreVariant: vi.fn(),
    addFilesToExistingSlot: vi.fn(),
    removeNewFileFromExistingSlot: vi.fn(),
    resetExistingSlotChanges: vi.fn(),
    resetExistingSlotLabel: vi.fn(),
    isSlotLabelModified: vi.fn().mockReturnValue(false),
    addNewVariantSlot: vi.fn(),
    removeNewVariantSlot: vi.fn(),
    addFilesToNewVariant: vi.fn(),
    removeFileFromNewVariant: vi.fn(),
    updateNewVariantLabel: vi.fn(),
    deleteExistingFile: vi.fn(),
    restoreExistingFile: vi.fn(),
    hasDeletedExistingFiles: false,
    deletedVariantIds: [],
    allNewFileSlots: [],
    hasNewFilesForSlot: vi.fn().mockReturnValue(false),
    hasFileChanges: false,
    hasSlotChanges: false,
    ...overrides
  }) as unknown as Slots;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useZipContents).mockReset();
  vi.mocked(useZipContents).mockImplementation(() => ({
    zipContents: new Map(),
    collapsedZips: new Set(),
    setCollapsedZips: vi.fn(),
    resetZipContents: vi.fn()
  }));
});

describe('EditSlotTabs - タブの帯は持たない', () => {
  it('タブ行は Shell の全幅の行なので、tab も + も出さない', () => {
    render(<EditSlotTabs slots={makeSlots()} />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button', { name: '新規バリアントを追加' })).toBeNull();
    expect(screen.queryByRole('button', { name: '削除マーク' })).toBeNull();
  });

  it('「すべて削除」は追加ページだけ。編集ページには出さない', () => {
    render(<EditSlotTabs slots={makeSlots()} selectedSlotId='main' />);
    expect(screen.queryByRole('button', { name: /すべて削除/ })).toBeNull();
  });
});

describe('EditSlotTabs - フッター', () => {
  it('変更ありのスロットでフッターのリセット → resetExistingSlotChanges', async () => {
    const newFile = new File(['x'], 'a.png');
    const slots = makeSlots({ newFilesPerSlot: { main: [newFile] } });
    render(<EditSlotTabs slots={slots} />);
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(slots.resetExistingSlotChanges).toHaveBeenCalledWith('main');
  });

  it('差分なし既存スロットではリセットボタンが表示されない', () => {
    const slots = makeSlots(); // newFilesPerSlot も deletedExistingFilesPerSlot も空
    render(<EditSlotTabs slots={slots} />);
    expect(screen.queryByRole('button', { name: 'リセット' })).not.toBeInTheDocument();
  });

  it('onOpenFileList があればフッターの一覧ボタンで呼ぶ', async () => {
    const onOpenFileList = vi.fn();
    render(<EditSlotTabs slots={makeSlots()} onOpenFileList={onOpenFileList} />);
    await userEvent.click(screen.getByRole('button', { name: 'リストを拡大表示' }));
    expect(onOpenFileList).toHaveBeenCalledTimes(1);
  });

  it('onOpenFileList が無ければ一覧ボタンを出さない（開けるかの判定は Shell 側）', () => {
    render(<EditSlotTabs slots={makeSlots()} />);
    expect(screen.queryByRole('button', { name: 'リストを拡大表示' })).not.toBeInTheDocument();
  });
});

describe('EditSlotTabs - archiveEntriesPerSlot 伝達', () => {
  it('archiveEntriesPerSlot を渡すと対応スロットのアーカイブエントリが表示される', () => {
    const entries = [{ name: 'pages/001.jpg', size: 512 }];
    const archiveEntriesPerSlot = { main: new Map([[0, entries]]) };
    render(<EditSlotTabs slots={makeSlots()} archiveEntriesPerSlot={archiveEntriesPerSlot} />);
    expect(screen.getByText('001.jpg')).toBeInTheDocument();
  });
});

describe('EditSlotTabs - 新規ファイルのアーカイブエントリ表示', () => {
  it('新規バリアントスロットのアーカイブファイルのエントリが表示される', async () => {
    const cbzFile = new File(['x'], 'book.cbz');
    const mockMap = new Map([
      [`new-variant-1_book.cbz_${cbzFile.size}`, [{ name: 'pages/001.jpg', size: 200 }]]
    ]);
    vi.mocked(useZipContents).mockReturnValue({
      zipContents: mockMap,
      collapsedZips: new Set(),
      setCollapsedZips: vi.fn(),
      resetZipContents: vi.fn()
    });
    const slots = makeSlots({
      newVariantSlots: [{ id: 'new-variant-1', label: 'DLC', files: [cbzFile], contentTypeId: '' }]
    });
    render(<EditSlotTabs slots={slots} selectedSlotId='new-variant-1' />);
    expect(screen.getByText('001.jpg')).toBeInTheDocument();
  });

  it('既存スロットの新規アーカイブファイルのエントリが表示される', () => {
    const cbzFile = new File(['x'], 'new.cbz');
    const mockMap = new Map([
      [`main_new.cbz_${cbzFile.size}`, [{ name: 'pages/p01.jpg', size: 100 }]]
    ]);
    vi.mocked(useZipContents).mockReturnValue({
      zipContents: mockMap,
      collapsedZips: new Set(),
      setCollapsedZips: vi.fn(),
      resetZipContents: vi.fn()
    });
    const slots = makeSlots({ newFilesPerSlot: { main: [cbzFile] } });
    render(<EditSlotTabs slots={slots} />);
    expect(screen.getByText('p01.jpg')).toBeInTheDocument();
  });
});

describe('EditSlotTabs - selectedSlotId', () => {
  it('選択中のスロットのファイルだけを表示し、selectedSlotId の変更に追従する', () => {
    const { rerender } = render(<EditSlotTabs slots={makeSlots()} selectedSlotId='main' />);
    expect(screen.getByText('main.cbz')).toBeInTheDocument();
    rerender(<EditSlotTabs slots={makeSlots()} selectedSlotId='variant_5' />);
    expect(screen.queryByText('main.cbz')).toBeNull();
  });

  it('selectedSlotId が無い / 存在しないときは先頭のスロット', () => {
    render(<EditSlotTabs slots={makeSlots()} selectedSlotId='gone' />);
    expect(screen.getByText('main.cbz')).toBeInTheDocument();
  });
});

describe('EditSlotTabs - 記事タブ', () => {
  const tab = (active: boolean) => ({ active, body: <div>挿入元の本文</div> });

  it('active の間は中身を body に差し替え、スロットのファイル欄とフッターを出さない', () => {
    const { rerender } = render(<EditSlotTabs slots={makeSlots()} articleTab={tab(false)} />);
    expect(screen.queryByText('挿入元の本文')).toBeNull();
    expect(screen.getByTestId('file-count-text')).toBeInTheDocument();
    rerender(<EditSlotTabs slots={makeSlots()} articleTab={tab(true)} />);
    expect(screen.getByText('挿入元の本文')).toBeInTheDocument();
    expect(screen.queryByTestId('file-count-text')).toBeNull();
  });
});
