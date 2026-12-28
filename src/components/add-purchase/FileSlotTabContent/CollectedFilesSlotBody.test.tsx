import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CollectedFilesSlotBody } from './CollectedFilesSlotBody';
import type { CollectedSlotFiles } from '../../../utils/collected/collectedTypes';

function makeCollectedFiles(overrides: Partial<CollectedSlotFiles> = {}): CollectedSlotFiles {
  return {
    collectedId: 7,
    setId: 3,
    kind: 'images',
    fileCount: 40,
    totalBytes: 10 * 1024 * 1024,
    exts: ['jpg'],
    platformName: 'サンプル書店',
    externalId: 'SB-014820',
    ...overrides
  };
}

describe('CollectedFilesSlotBody - 5 種類の束', () => {
  const cases = [
    ['audio', '音声 2 本・2.0 KB'],
    ['video', '動画 2 本・2.0 KB'],
    ['other', 'その他 2 件・2.0 KB'],
    ['text', '本文 2 件・2.0 KB']
  ] as const;

  it.each(cases)('%s の束は種類のアイコンと要約を出し、img は出さない', (kind, summary) => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles({ kind, fileCount: 2, totalBytes: 2048, exts: [] })}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    expect(screen.getByText(summary)).toBeInTheDocument();
    expect(screen.getByTestId('collected-kind-icon')).toHaveAttribute('data-kind', kind);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('images は先頭ページのサムネで、種類のアイコン枠は出さない', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    expect(screen.queryByTestId('collected-kind-icon')).not.toBeInTheDocument();
  });

  it('置き換え確認の文言も種類の呼び名と単位で出す', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles({ kind: 'audio', fileCount: 2, exts: [] })}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    fireEvent.drop(screen.getByTestId('collected-files-slot-body'), {
      dataTransfer: { files: [new File(['x'], 'a.mp3')] }
    });
    expect(screen.getByText(/作品ファイル（音声2本）/)).toBeInTheDocument();
  });
});

describe('CollectedFilesSlotBody', () => {
  it('出所・外部ID・要約を表示する', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    expect(screen.getByText('サンプル書店 の作品ファイル')).toBeInTheDocument();
    expect(screen.getByText('外部ID SB-014820')).toBeInTheDocument();
    expect(screen.getByText('画像 40 枚・10.0 MB')).toBeInTheDocument();
  });

  it('外部ID の行は @xs 未満で畳む（hidden + @xs:block）', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    const externalIdRow = screen.getByText('外部ID SB-014820');
    expect(externalIdRow.className).toContain('hidden');
    expect(externalIdRow.className).toContain('@xs:block');
  });

  it('images なら先頭ページの配信 URL を img に出す', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    const img = screen.getByRole('img', { name: '画像40枚' });
    expect(img).toHaveAttribute('src', '/api/inbox/collected/7/files/0');
  });

  it('text なら img を出さない（プレースホルダーのまま）', () => {
    const { container } = render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles({ kind: 'text', fileCount: 1, exts: ['txt'] })}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('外すボタンを押すと onRemove を引数なしで呼ぶ', () => {
    const onRemove = vi.fn();
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={onRemove}
        onReplace={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '外す' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledWith();
  });

  it('ファイルをドロップすると置き換え確認が出て通常表示が消える', () => {
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );
    const dropTarget = screen.getByTestId('collected-files-slot-body');
    const newFile = new File(['data'], 'local.jpg', { type: 'image/jpeg' });
    fireEvent.drop(dropTarget, { dataTransfer: { files: [newFile] } });

    expect(
      screen.getByText(
        '手元のファイルに置き換えますか？ 作品ファイル（画像40枚）は使われなくなります'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('サンプル書店 の作品ファイル')).not.toBeInTheDocument();
  });

  it('置き換え確認でキャンセルすると通常表示に戻り onReplace は呼ばれない', () => {
    const onReplace = vi.fn();
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={onReplace}
      />
    );
    const dropTarget = screen.getByTestId('collected-files-slot-body');
    const newFile = new File(['data'], 'local.jpg', { type: 'image/jpeg' });
    fireEvent.drop(dropTarget, { dataTransfer: { files: [newFile] } });
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));

    expect(screen.getByText('サンプル書店 の作品ファイル')).toBeInTheDocument();
    expect(onReplace).not.toHaveBeenCalled();
  });

  it('置き換え確認で「置き換える」を押すとドロップされたファイルで onReplace が呼ばれる', () => {
    const onReplace = vi.fn();
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles()}
        onRemove={vi.fn()}
        onReplace={onReplace}
      />
    );
    const dropTarget = screen.getByTestId('collected-files-slot-body');
    const newFile = new File(['data'], 'local.jpg', { type: 'image/jpeg' });
    fireEvent.drop(dropTarget, { dataTransfer: { files: [newFile] } });
    fireEvent.click(screen.getByRole('button', { name: '置き換える' }));

    expect(onReplace).toHaveBeenCalledTimes(1);
    const [receivedFiles] = onReplace.mock.calls[0] as [FileList | File[]];
    expect(Array.from(receivedFiles)).toEqual([newFile]);
    // 確定後は確認 UI が消える（次段配線で collectedFiles が外れて別表示になる前提だが、
    // このコンポーネント単体でも確認状態を引きずらない）
    expect(screen.queryByText(/手元のファイルに置き換えますか/)).not.toBeInTheDocument();
  });
});

describe('CollectedFilesSlotBody - psd / clip を含む images', () => {
  const renderBody = (over: Partial<CollectedSlotFiles>) =>
    render(
      <CollectedFilesSlotBody
        collectedFiles={makeCollectedFiles(over)}
        onRemove={vi.fn()}
        onReplace={vi.fn()}
      />
    );

  it('previewIndex の位置を img に出す', () => {
    const { container } = renderBody({ previewIndex: 2, formatLabel: null });
    expect(container.querySelector('img')).toHaveAttribute('src', '/api/inbox/collected/7/files/2');
  });

  it('出せる画像が無ければ img を出さず形式ラベルの枠を出す', () => {
    const { container } = renderBody({ previewIndex: null, formatLabel: 'CLIP' });
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('rendered-format-box')).toHaveTextContent('CLIP');
  });
});
