import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { AddContentShellDialogs } from './AddContentShellDialogs';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import type { FileSlot } from '../../utils/fileUtils';

vi.mock('../BottomSheet', () => ({
  BottomSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null
}));
// フッターの取り込みの口が渡ってこないことを確かめるため、渡された props を覗く
const fileSlotTabsProps = vi.hoisted(() => ({
  last: undefined as Record<string, unknown> | undefined
}));
vi.mock('../add-purchase/FileSlotTabs', () => ({
  FileSlotTabs: (props: Record<string, unknown>) => {
    fileSlotTabsProps.last = props;
    return <div>FileSlotTabs</div>;
  }
}));
vi.mock('./metadata-import/MetadataImportDialog', () => ({ MetadataImportDialog: () => null }));
vi.mock('../common/ContentCardPreview', () => ({ ContentCardPreview: () => <div>Preview</div> }));
vi.mock('./carryover/CarryoverDialog', () => ({ CarryoverDialog: () => null }));
vi.mock('../add-purchase/NewTagDialog', () => ({ NewTagDialog: () => null }));
vi.mock('../common/UnsavedChangesModal', () => ({ UnsavedChangesModal: () => null }));

const slot = (over: Partial<FileSlot> = {}): FileSlot => ({
  id: 'main',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: '',
  ...over
});

function renderDialogs(
  fileSlots: FileSlot[],
  extra: {
    isPreviewOpen?: boolean;
    isConfirmOpen?: boolean;
    filesProps?: Record<string, unknown>;
    articleSections?: readonly InsertSection[];
  } = {}
) {
  const props = {
    isPreviewOpen: extra.isPreviewOpen ?? false,
    setIsPreviewOpen: vi.fn(),
    previewProps: {},
    filesProps: { files: { fileSlots, selectedSlotId: 'main' }, ...extra.filesProps },
    fileListModal: { state: null, files: { fileSlots }, onClose: vi.fn() },
    articleSections: extra.articleSections,
    newTagDialog: null,
    tagCategories: [],
    allTags: [],
    handleNewTagConfirm: vi.fn(),
    closeNewTagDialog: vi.fn(),
    isConfirmOpen: extra.isConfirmOpen ?? true,
    setIsConfirmOpen: vi.fn(),
    title: '記事だけの作品',
    handleConfirmed: vi.fn(),
    guard: {
      isBlocked: false,
      destinationKind: 'other',
      cancel: vi.fn(),
      proceed: vi.fn(),
      proceedWithCarryover: undefined
    },
    metadataDialogProps: {},
    collectedDialogProps: {},
    carryoverDialogProps: {},
    articleDialogs: {
      summary: null,
      failed: { open: false, failures: [], retrying: false, onRetry: vi.fn(), onSkip: vi.fn() }
    }
  } as unknown as ComponentProps<typeof AddContentShellDialogs>;
  render(
    <ArticleDraftsProvider>
      <AddContentShellDialogs {...props} />
    </ArticleDraftsProvider>
  );
}

describe('AddContentShellDialogs - 作成の確認', () => {
  it('どのスロットにも送るものが無ければ、バックグラウンドでアップロードの文を出さない', () => {
    renderDialogs([slot(), slot({ id: 'v1', type: 'variant' })]);
    expect(screen.getByText(/を作成します。/)).toBeInTheDocument();
    expect(screen.queryByText(/バックグラウンドでアップロード/)).not.toBeInTheDocument();
  });

  it('手元のファイルか採録の束があるスロットが 1 つでもあれば出す', () => {
    renderDialogs([slot(), slot({ id: 'v1', type: 'variant', files: [new File(['x'], 'a.png')] })]);
    expect(screen.getByText(/バックグラウンドでアップロード/)).toBeInTheDocument();
  });
});

describe('AddContentShellDialogs - ファイルのシート', () => {
  const importable = () => {
    const onOpenMetadata = vi.fn();
    return {
      onOpenMetadata,
      filesProps: { onOpenMetadata, canOpenImportDialog: (id: string) => id === 'main' }
    };
  };

  it('閉じている間は描かない', () => {
    renderDialogs([slot()], { isPreviewOpen: false, isConfirmOpen: false });
    expect(screen.queryByText('FileSlotTabs')).toBeNull();
  });

  it('開くと一覧を出し、取り込みの口は見出しの行にあって押すと選択中のスロットで開く', async () => {
    const { onOpenMetadata, filesProps } = importable();
    renderDialogs([slot()], { isPreviewOpen: true, isConfirmOpen: false, filesProps });
    expect(screen.getByText('FileSlotTabs')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'メタデータを取り込む' }));
    expect(onOpenMetadata).toHaveBeenCalledWith('main');
    // フッターには渡さない（二重に出さない）
    expect(fileSlotTabsProps.last).not.toHaveProperty('onOpenMetadata');
    expect(fileSlotTabsProps.last).not.toHaveProperty('canOpenImportDialog');
  });

  it('開けない時（canOpenImportDialog が false）は取り込みの口を出さない', () => {
    renderDialogs([slot()], {
      isPreviewOpen: true,
      isConfirmOpen: false,
      filesProps: { onOpenMetadata: vi.fn(), canOpenImportDialog: () => false }
    });
    expect(screen.queryByRole('button', { name: 'メタデータを取り込む' })).toBeNull();
  });

  it('記事のタブ中は挿入元のシートになり、一覧も取り込みの口も出さない', () => {
    const sections: InsertSection[] = [
      { kind: 'local', slotKey: 'main', label: '本体', mode: 'pages', files: [] }
    ];
    renderDialogs([slot()], {
      isPreviewOpen: true,
      isConfirmOpen: false,
      filesProps: importable().filesProps,
      articleSections: sections
    });
    expect(screen.getByRole('heading', { name: '画像・ファイルを挿入' })).toBeInTheDocument();
    expect(screen.queryByText('FileSlotTabs')).toBeNull();
    expect(screen.queryByRole('button', { name: 'メタデータを取り込む' })).toBeNull();
  });
});
