import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExternalRefBlock } from './ExternalRefBlock';

function buildForm(overrides: Partial<Parameters<typeof ExternalRefBlock>[0]['form']> = {}) {
  return {
    externalId: '',
    setExternalId: vi.fn(),
    url: '',
    setUrl: vi.fn(),
    ...overrides
  };
}

describe('ExternalRefBlock', () => {
  it('外部作品IDと商品ページ URL のラベルを表示する', () => {
    render(<ExternalRefBlock form={buildForm()} />);
    expect(screen.getByLabelText('外部作品ID')).toBeInTheDocument();
    expect(screen.getByLabelText('商品ページ URL')).toBeInTheDocument();
  });

  it('form の値を入力欄に表示する', () => {
    const form = buildForm({ externalId: 'AB123456', url: 'https://example.com/work' });
    render(<ExternalRefBlock form={form} />);
    expect(screen.getByLabelText('外部作品ID')).toHaveValue('AB123456');
    expect(screen.getByLabelText('商品ページ URL')).toHaveValue('https://example.com/work');
  });

  it('入力すると setExternalId / setUrl が呼ばれる', () => {
    const form = buildForm();
    render(<ExternalRefBlock form={form} />);
    fireEvent.change(screen.getByLabelText('外部作品ID'), { target: { value: 'RJ999' } });
    fireEvent.change(screen.getByLabelText('商品ページ URL'), {
      target: { value: 'https://example.com/' }
    });
    expect(form.setExternalId).toHaveBeenCalledWith('RJ999');
    expect(form.setUrl).toHaveBeenCalledWith('https://example.com/');
  });

  it('ネイティブ URL 検証で保存がブロックされないよう type は url にしない', () => {
    render(<ExternalRefBlock form={buildForm()} />);
    expect(screen.getByLabelText('商品ページ URL')).toHaveAttribute('type', 'text');
  });

  it('modifiedFields に含まれない間はリセットボタンを出さない', () => {
    render(
      <ExternalRefBlock form={buildForm()} modifiedFields={new Set()} onResetField={vi.fn()} />
    );
    expect(screen.queryByRole('button', { name: '外部作品IDをリセット' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '商品ページ URLをリセット' })
    ).not.toBeInTheDocument();
  });

  it('modifiedFields に含まれるとリセットボタンを出し onResetField を呼ぶ', () => {
    const onResetField = vi.fn();
    render(
      <ExternalRefBlock
        form={buildForm()}
        modifiedFields={new Set(['externalId', 'url'])}
        onResetField={onResetField}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '外部作品IDをリセット' }));
    expect(onResetField).toHaveBeenCalledWith('externalId');
    fireEvent.click(screen.getByRole('button', { name: '商品ページ URLをリセット' }));
    expect(onResetField).toHaveBeenCalledWith('url');
  });
});
