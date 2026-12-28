import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MainKindOrderField } from './MainKindOrderField';

const DEFAULT = ['images', 'video', 'audio', 'text', 'other'];

describe('MainKindOrderField', () => {
  it('5 行に番号・アイコン・ラベルを順に出す', () => {
    const { container } = render(<MainKindOrderField order={DEFAULT} onChange={vi.fn()} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    ['画像', '動画', '音声', '本文', 'その他'].forEach((label, i) => {
      expect(within(rows[i]).getByText(label)).toBeInTheDocument();
      expect(within(rows[i]).getByText(String(i + 1))).toBeInTheDocument();
    });
    expect(container.querySelectorAll('li svg.lucide').length).toBeGreaterThanOrEqual(5);
  });

  it('先頭の「上へ」と末尾の「下へ」は disabled、それ以外は押せる', () => {
    render(<MainKindOrderField order={DEFAULT} onChange={vi.fn()} />);
    const ups = screen.getAllByRole('button', { name: /上へ/ });
    const downs = screen.getAllByRole('button', { name: /下へ/ });
    expect(ups[0]).toBeDisabled();
    expect(ups[1]).toBeEnabled();
    expect(downs[4]).toBeDisabled();
    expect(downs[3]).toBeEnabled();
  });

  it('押すと並べ替えた配列で onChange が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<MainKindOrderField order={DEFAULT} onChange={onChange} />);
    await userEvent.click(screen.getAllByRole('button', { name: /上へ/ })[2]);
    expect(onChange).toHaveBeenLastCalledWith(['images', 'audio', 'video', 'text', 'other']);
    await userEvent.click(screen.getAllByRole('button', { name: /下へ/ })[0]);
    expect(onChange).toHaveBeenLastCalledWith(['video', 'images', 'audio', 'text', 'other']);
  });

  it('壊れた設定値（重複・欠け・未知）でも 5 行に正規化して出す', () => {
    render(<MainKindOrderField order={['audio', 'audio', 'movie', 'images']} onChange={vi.fn()} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('音声'),
      expect.stringContaining('画像'),
      expect.stringContaining('動画'),
      expect.stringContaining('本文'),
      expect.stringContaining('その他')
    ]);
  });
});
