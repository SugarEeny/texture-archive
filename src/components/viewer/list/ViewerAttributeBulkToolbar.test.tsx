import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeBulkToolbar } from './ViewerAttributeBulkToolbar';
import type { BulkApplyProgress } from '../../../hooks/viewer/usePageAttributeBulkApply';

const IDLE: BulkApplyProgress = { status: 'idle', done: 0, total: 0, failedPages: [] };

function setup(over: Partial<React.ComponentProps<typeof ViewerAttributeBulkToolbar>> = {}) {
  const onTypeChange = vi.fn();
  const onSpreadChange = vi.fn();
  const onApply = vi.fn();
  const onClear = vi.fn();
  const onRetry = vi.fn();
  render(
    <ViewerAttributeBulkToolbar
      count={5}
      typeChoice='keep'
      onTypeChange={onTypeChange}
      spreadChoice='keep'
      onSpreadChange={onSpreadChange}
      onApply={onApply}
      onClear={onClear}
      progress={IDLE}
      onRetry={onRetry}
      {...over}
    />
  );
  return { onTypeChange, onSpreadChange, onApply, onClear, onRetry, user: userEvent.setup() };
}

describe('ViewerAttributeBulkToolbar', () => {
  it('種別・単独表示ともに keep のとき適用ボタン「5 ページに適用」は disabled', () => {
    setup();
    expect(screen.getByRole('button', { name: '5 ページに適用' })).toBeDisabled();
  });

  it('種別だけ選ぶと適用ボタンが enabled になる', () => {
    setup({ typeChoice: 'Story' });
    expect(screen.getByRole('button', { name: '5 ページに適用' })).not.toBeDisabled();
  });

  it('選択が 0 件のとき適用ボタン「0 ページに適用」は disabled', () => {
    setup({ typeChoice: 'Story', count: 0 });
    expect(screen.getByRole('button', { name: '0 ページに適用' })).toBeDisabled();
  });

  it('実行中は適用ボタンも消すボタンも disabled', () => {
    setup({
      typeChoice: 'Story',
      progress: { status: 'running', done: 1, total: 5, failedPages: [] }
    });
    expect(screen.getByRole('button', { name: '5 ページに適用' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '種別と単独表示を消す' })).toBeDisabled();
  });

  it('選択が 0 件のとき消すボタンも disabled', () => {
    setup({ count: 0 });
    expect(screen.getByRole('button', { name: '種別と単独表示を消す' })).toBeDisabled();
  });

  it('種別 eyebrow ラベルを表示する', () => {
    setup();
    expect(screen.getByText('種別')).toBeInTheDocument();
    expect(screen.getByText('単独表示')).toBeInTheDocument();
  });

  it('種別セレクトを変更すると onTypeChange("Story") が呼ばれる', async () => {
    const { onTypeChange, user } = setup();
    await user.click(screen.getByRole('combobox', { name: '種別' }));
    await user.click(await screen.findByRole('option', { name: '本編' }));
    expect(onTypeChange).toHaveBeenCalledWith('Story');
  });

  it('単独表示セレクトを変更すると onSpreadChange("pair") が呼ばれる', async () => {
    const { onSpreadChange, user } = setup();
    await user.click(screen.getByRole('combobox', { name: '単独表示' }));
    await user.click(await screen.findByRole('option', { name: '見開き可' }));
    expect(onSpreadChange).toHaveBeenCalledWith('pair');
  });

  it('候補リストは UnifiedModal のカードより前面（z-[80]）に開く', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('combobox', { name: '種別' }));
    const listbox = await screen.findByRole('listbox');
    expect(listbox).toHaveClass('z-[80]');
  });

  it('running のとき進捗ブロックの文言が出る', () => {
    setup({ progress: { status: 'running', done: 2, total: 5, failedPages: [] } });
    expect(screen.getByText('適用中')).toBeInTheDocument();
  });

  it('SP では Select が 2 列・全幅・36px になる', () => {
    setup();
    expect(screen.getByTestId('attribute-bulk-selects').className).toContain('@max-3xl:grid');
    expect(screen.getByTestId('attribute-bulk-selects').className).toContain(
      '@max-3xl:grid-cols-2'
    );

    // shadcn SelectTrigger の data-[size=sm]:h-8 は属性セレクタで詳細度 (0,2,0) が高く、
    // 通常のユーティリティクラスでは上書きできないため重要度修飾（!）で上書きする
    const typeTrigger = screen.getByRole('combobox', { name: '種別' });
    expect(typeTrigger.className).toContain('@max-3xl:w-full');
    expect(typeTrigger.className).toContain('@max-3xl:h-9!');
  });

  it('SP では操作行が主ボタン flex-1 + 区切り非表示になる', () => {
    setup();
    const applyButton = screen.getByRole('button', { name: /ページに適用/ });
    expect(applyButton.className).toContain('@max-3xl:flex-1');
    expect(applyButton.className).toContain('@max-3xl:h-10');

    expect(screen.getByTestId('attribute-bulk-divider').className).toContain('@max-3xl:hidden');
    expect(screen.getByTestId('attribute-bulk-actions').className).toContain(
      '@max-3xl:items-center'
    );
  });

  it('消すボタンは SP で短縮表示、アクセシブル名は常に「種別と単独表示を消す」', () => {
    setup();
    const btn = screen.getByRole('button', { name: '種別と単独表示を消す' });
    expect(btn).toHaveAccessibleName('種別と単独表示を消す');

    const longLabel = Array.from(btn.querySelectorAll('span')).find(
      (el) => el.textContent === '種別と単独表示を'
    );
    expect(longLabel?.className).toContain('@max-3xl:hidden');

    const iconWrap = btn.querySelector('span[aria-hidden]');
    expect(iconWrap?.className).toContain('@3xl:hidden');

    // buttonVariants の has-[>svg]:px-2.5 は display:none でも :has(> svg) にマッチするため、
    // アイコンを Button 直下に置くと PC の左右余白が 12px→10px に変わる。必ず span で包む
    expect(btn.querySelector(':scope > svg')).toBeNull();
  });
});
