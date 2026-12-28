import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VariantContentTypeField } from './VariantContentTypeField';

const value = { images: 'cg', audio: 'voice' } as const;

describe('VariantContentTypeField', () => {
  it('画像と音声の 2 行だけを出し、現在値を選択表示する', () => {
    render(<VariantContentTypeField value={value} onChange={vi.fn()} />);
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
    expect(screen.getByRole('combobox', { name: '画像' })).toHaveTextContent('CG集');
    expect(screen.getByRole('combobox', { name: '音声' })).toHaveTextContent('音声作品');
  });

  it('候補は 画像 = 漫画 / CG集 / 画像、音声 = 音声作品 / オーディオ', async () => {
    render(<VariantContentTypeField value={value} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('combobox', { name: '画像' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      '漫画',
      'CG集',
      '画像'
    ]);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('combobox', { name: '音声' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      '音声作品',
      'オーディオ'
    ]);
  });

  it('変えると種類を保ったまま新しい値で onChange が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<VariantContentTypeField value={value} onChange={onChange} />);
    await userEvent.click(screen.getByRole('combobox', { name: '画像' }));
    await userEvent.click(screen.getByRole('option', { name: '漫画' }));
    expect(onChange).toHaveBeenCalledWith({ images: 'manga', audio: 'voice' });
  });
});
