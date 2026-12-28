import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>('../../services/api');
  return { ...actual, api: { ...actual.api, preflightDownload: vi.fn() } };
});

import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import { CardDownloadModal } from './CardDownloadModal';

const content = createMockContentDetail({
  id: 1,
  title: '作品タイトル',
  files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })]
});

describe('CardDownloadModal', () => {
  it('取得中は読み込み中を出す', () => {
    render(<CardDownloadModal open content={null} isLoading error={null} onClose={vi.fn()} />);

    expect(screen.getByText('作品を読み込んでいます…')).toBeInTheDocument();
  });

  it('取得できたらダウンロードモーダルを出す', () => {
    render(
      <CardDownloadModal open content={content} isLoading={false} error={null} onClose={vi.fn()} />
    );

    expect(screen.getByLabelText('main')).toBeInTheDocument();
  });

  it('取得に失敗したら理由を出す', () => {
    render(
      <CardDownloadModal
        open
        content={null}
        isLoading={false}
        error='取得できません'
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent('取得できません');
  });

  it('閉じるで onClose を呼ぶ', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <CardDownloadModal
        open
        content={null}
        isLoading={false}
        error='取得できません'
        onClose={onClose}
      />
    );

    await user.click(screen.getByRole('button', { name: '閉じる' }));

    expect(onClose).toHaveBeenCalled();
  });

  it('open が false なら何も描画しない', () => {
    const { container } = render(
      <CardDownloadModal
        open={false}
        content={content}
        isLoading={false}
        error={null}
        onClose={vi.fn()}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
