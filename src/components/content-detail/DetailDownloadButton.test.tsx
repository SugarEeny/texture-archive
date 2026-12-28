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
import { DetailDownloadButton } from './DetailDownloadButton';

const content = createMockContentDetail({
  id: 1,
  title: '作品タイトル',
  files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'content.cbz' })]
});

describe('DetailDownloadButton', () => {
  it('押すとダウンロードモーダルを開く', async () => {
    const user = userEvent.setup();
    render(<DetailDownloadButton content={content} />);

    await user.click(screen.getByRole('button', { name: 'ダウンロード' }));

    expect(screen.getByRole('heading', { name: 'ダウンロード' })).toBeInTheDocument();
    expect(screen.getByLabelText('main')).toBeInTheDocument();
  });

  it('開くまではモーダルを描画しない', () => {
    render(<DetailDownloadButton content={content} />);

    expect(screen.queryByRole('heading', { name: 'ダウンロード' })).not.toBeInTheDocument();
  });
});
