import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DiskSummaryCard } from './DiskSummaryCard';

function renderCard(over: { disk?: { total: number; free: number; used: number } | null } = {}) {
  return render(
    <DiskSummaryCard
      disk={over.disk === undefined ? { total: 1000, free: 400, used: 600 } : over.disk}
      dataTotal={250}
      scannedAt={null}
      busy={false}
      onRescan={vi.fn()}
    />
  );
}

describe('DiskSummaryCard', () => {
  it('バーの3領域に対応する凡例を表示する', () => {
    renderCard();

    expect(screen.getByText('TextureArchive の使用量')).toBeInTheDocument();
    expect(screen.getByText('250 B')).toBeInTheDocument();
    // 他のデータ = used - dataTotal
    expect(screen.getByText('他のデータ')).toBeInTheDocument();
    expect(screen.getByText('350 B')).toBeInTheDocument();
    expect(screen.getByText('空き')).toBeInTheDocument();
    expect(screen.getByText('400 B')).toBeInTheDocument();
  });

  it('総容量を見出しに添える', () => {
    renderCard();

    expect(screen.getByText('全 1000 B')).toBeInTheDocument();
  });

  it('走査値がディスク使用量を上回っても他のデータは負にならない', () => {
    render(
      <DiskSummaryCard
        disk={{ total: 1000, free: 400, used: 600 }}
        dataTotal={620}
        scannedAt={null}
        busy={false}
        onRescan={vi.fn()}
      />
    );

    expect(screen.getByText('0 B')).toBeInTheDocument();
  });

  it('ディスク情報が無ければ取得不可を伝える', () => {
    renderCard({ disk: null });

    expect(screen.getByText(/ディスク情報を取得できませんでした/)).toBeInTheDocument();
    expect(screen.queryByText('空き')).not.toBeInTheDocument();
  });
});
