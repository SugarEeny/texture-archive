import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportDialogHead } from './ImportDialogHead';

function renderHead(overrides: Partial<Parameters<typeof ImportDialogHead>[0]> = {}) {
  const onClose = vi.fn();
  render(
    <ImportDialogHead
      title='魔女の旅'
      sourceLabel='ComicInfo.xml より'
      thumbnailUrl={null}
      thumbnailChecked={false}
      contentTypeId='manga'
      onClose={onClose}
      {...overrides}
    />
  );
  return { onClose, user: userEvent.setup() };
}

describe('ImportDialogHead', () => {
  it('題名・出所を出し、閉じるボタンで onClose を呼ぶ', async () => {
    const { onClose, user } = renderHead();

    expect(screen.getByText('魔女の旅')).toBeInTheDocument();
    expect(screen.getByText('ComicInfo.xml より')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('サムネイルがあり取り込みチェックが入っていれば画像を出す', () => {
    renderHead({ thumbnailUrl: 'https://example.com/thumb.jpg', thumbnailChecked: true });

    const img = screen.getByTestId('import-head-thumbnail');
    expect(img).toHaveAttribute('src', 'https://example.com/thumb.jpg');
    expect(screen.queryByTestId('content-type-placeholder')).not.toBeInTheDocument();
  });

  it('サムネイルがあってもチェックを外していればプレースホルダーに戻す', () => {
    renderHead({ thumbnailUrl: 'https://example.com/thumb.jpg', thumbnailChecked: false });

    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('ファイル由来（サムネイル無し）はプレースホルダーのまま', () => {
    renderHead({ thumbnailUrl: null, thumbnailChecked: true });

    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });
});
