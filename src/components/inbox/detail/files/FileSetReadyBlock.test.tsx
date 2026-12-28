import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileSetReadyBlock } from './FileSetReadyBlock';
import type { FileSetPanelView } from '@/utils/collected/collectedFileSetView';

function readyViewOf(
  overrides: Partial<Extract<FileSetPanelView, { kind: 'ready' }>> = {}
): Extract<FileSetPanelView, { kind: 'ready' }> {
  return {
    kind: 'ready',
    summaryLabel: '画像 40 枚・10.0 MB',
    completedAtLabel: '2026/09/24 10:45 に完了',
    hasPreview: false,
    concurrentReceiving: false,
    ...overrides
  };
}

describe('FileSetReadyBlock', () => {
  it('要約・完了日時を出す', () => {
    render(
      <FileSetReadyBlock collectedId={1} kind='images' view={readyViewOf()} onDelete={vi.fn()} />
    );
    expect(screen.getByText('画像 40 枚・10.0 MB')).toBeInTheDocument();
    expect(screen.getByText('2026/09/24 10:45 に完了')).toBeInTheDocument();
  });

  it('images かつ hasPreview なら先頭ページの配信 URL を img に出す', () => {
    render(
      <FileSetReadyBlock
        collectedId={7}
        kind='images'
        view={readyViewOf({ hasPreview: true })}
        onDelete={vi.fn()}
      />
    );
    const img = screen.getByRole('img', { name: '画像 40 枚・10.0 MB' });
    expect(img).toHaveAttribute('src', '/api/inbox/collected/7/files/0');
  });

  it('images でも hasPreview=false なら img を出さない（プレースホルダーのまま）', () => {
    // ContentTypePlaceholder も role="img" の div を出すため、実 <img> 要素の有無で見る
    const { container } = render(
      <FileSetReadyBlock
        collectedId={7}
        kind='images'
        view={readyViewOf({ hasPreview: false })}
        onDelete={vi.fn()}
      />
    );
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('text は hasPreview に関わらず img を出さない', () => {
    const { container } = render(
      <FileSetReadyBlock
        collectedId={7}
        kind='text'
        view={readyViewOf({ hasPreview: true, summaryLabel: '本文 1 件・2.0 KB' })}
        onDelete={vi.fn()}
      />
    );
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('並走の注記はここでは出さない（FileSetStatusRows の担当）', () => {
    render(
      <FileSetReadyBlock
        collectedId={1}
        kind='images'
        view={readyViewOf({ concurrentReceiving: true })}
        onDelete={vi.fn()}
      />
    );
    expect(screen.queryByText(/新しい作品ファイルを受信中/)).not.toBeInTheDocument();
  });

  it('削除ボタンを押すと onDelete を呼ぶ（引数なし）', async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(
      <FileSetReadyBlock collectedId={1} kind='images' view={readyViewOf()} onDelete={onDelete} />
    );
    await user.click(screen.getByRole('button', { name: /削除/ }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe('FileSetReadyBlock - psd / clip を含む images', () => {
  it('previewIndex の位置を出す', () => {
    render(
      <FileSetReadyBlock
        collectedId={7}
        kind='images'
        view={readyViewOf({ hasPreview: true, previewIndex: 3 })}
      />
    );
    expect(screen.getByRole('img', { name: '画像 40 枚・10.0 MB' })).toHaveAttribute(
      'src',
      '/api/inbox/collected/7/files/3'
    );
  });

  it('出せる画像が無ければ img を出さず形式ラベルの枠を出す', () => {
    const { container } = render(
      <FileSetReadyBlock
        collectedId={7}
        kind='images'
        view={readyViewOf({ hasPreview: true, previewIndex: null, formatLabel: 'PSD' })}
      />
    );
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('rendered-format-box')).toHaveTextContent('PSD');
  });
});
