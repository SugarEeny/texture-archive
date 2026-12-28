import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedImportBanner } from './CollectedImportBanner';

describe('CollectedImportBanner', () => {
  it('採録の題名を候補として案内し、取り込む / 解除を伝える', async () => {
    const onImport = vi.fn();
    const onDismiss = vi.fn();
    render(<CollectedImportBanner title='魔女の旅' onImport={onImport} onDismiss={onDismiss} />);

    expect(screen.getByRole('status')).toHaveTextContent('採録「魔女の旅」を候補にしています');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '取り込む' }));
    await user.click(screen.getByRole('button', { name: '解除' }));
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('取り込み済みなら保存後に紐付ける旨に変わる', () => {
    render(
      <CollectedImportBanner title='魔女の旅' applied onImport={vi.fn()} onDismiss={vi.fn()} />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '採録「魔女の旅」を取り込みました。保存後に紐付けます'
    );
    expect(screen.getByRole('button', { name: 'もう一度取り込む' })).toBeInTheDocument();
  });
});
