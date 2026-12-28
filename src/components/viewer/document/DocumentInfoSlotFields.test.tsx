import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import { DocumentInfoSlotFields } from './DocumentInfoSlotFields';

function setup() {
  const onChange = vi.fn();
  render(
    <DocumentInfoSlotFields settings={DEFAULT_DOCUMENT_VIEWER_SETTINGS} onChange={onChange} />
  );
  return { onChange, user: userEvent.setup() };
}

describe('DocumentInfoSlotFields', () => {
  it('6枠ぶんのセレクトを現在値で表示する（既定: 上中央=章 / 左下=ページ / 右下=時計）', () => {
    setup();
    expect(screen.getByLabelText('上段 左')).toHaveTextContent('なし');
    expect(screen.getByLabelText('上段 中央')).toHaveTextContent('章タイトル');
    expect(screen.getByLabelText('上段 右')).toHaveTextContent('なし');
    expect(screen.getByLabelText('下段 左')).toHaveTextContent('ページ');
    expect(screen.getByLabelText('下段 中央')).toHaveTextContent('なし');
    expect(screen.getByLabelText('下段 右')).toHaveTextContent('現在時刻');
  });

  it('選択すると該当スロットだけの patch を返す', async () => {
    const { onChange, user } = setup();

    await user.click(screen.getByLabelText('上段 左'));
    await user.click(await screen.findByRole('option', { name: '作品タイトル' }));

    expect(onChange).toHaveBeenCalledWith({ infoTopLeft: 'title' });
  });

  // UnifiedModal は backdrop z-[60] / カード z-[70]。Select の既定 z-50 のままだと候補が
  // カードの背後に開いて見えず、次のクリックが backdrop に当たってモーダルごと閉じる
  it('候補リストはモーダル（z-[70]）より前面に開く', async () => {
    const { user } = setup();

    await user.click(screen.getByLabelText('上段 左'));
    const listbox = await screen.findByRole('listbox');

    expect(listbox).toHaveClass('z-[80]');
  });

  it('中央スロットも独立して変更できる', async () => {
    const { onChange, user } = setup();

    await user.click(screen.getByLabelText('下段 中央'));
    await user.click(await screen.findByRole('option', { name: 'ページ' }));

    expect(onChange).toHaveBeenCalledWith({ infoBottomCenter: 'page' });
  });
});
