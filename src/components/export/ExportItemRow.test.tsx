import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Database } from 'lucide-react';
import { ExportItemRow } from './ExportItemRow';
import type { ExportItem } from './exportItems';

const item: ExportItem = {
  id: 'db',
  label: 'データベース',
  description: 'データベースの全内容',
  icon: Database,
  caution: '全ユーザーの認証情報を含みます'
};

describe('ExportItemRow', () => {
  it('名前・説明・注意書きを出す', () => {
    render(
      <ExportItemRow item={item} isDownloading={false} disabled={false} onDownload={vi.fn()} />
    );

    expect(screen.getByText('データベース')).toBeInTheDocument();
    expect(screen.getByText('データベースの全内容')).toBeInTheDocument();
    expect(screen.getByText('全ユーザーの認証情報を含みます')).toBeInTheDocument();
  });

  it('caution が無い種目には注意書きの行を出さない', () => {
    const { caution: _caution, ...withoutCaution } = item;
    render(
      <ExportItemRow
        item={withoutCaution}
        isDownloading={false}
        disabled={false}
        onDownload={vi.fn()}
      />
    );

    expect(screen.queryByText('全ユーザーの認証情報を含みます')).not.toBeInTheDocument();
  });

  it('ボタンを押すと onDownload が呼ばれる', async () => {
    const onDownload = vi.fn();
    render(
      <ExportItemRow item={item} isDownloading={false} disabled={false} onDownload={onDownload} />
    );

    await userEvent.click(screen.getByRole('button'));

    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it('取得中は「生成中」を出して押せなくする', () => {
    render(<ExportItemRow item={item} isDownloading disabled onDownload={vi.fn()} />);

    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveTextContent('生成中');
  });

  it('他の種目が取得中のときも押せない（生成中表示は出さない）', () => {
    render(<ExportItemRow item={item} isDownloading={false} disabled onDownload={vi.fn()} />);

    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveTextContent('ダウンロード');
  });
});
