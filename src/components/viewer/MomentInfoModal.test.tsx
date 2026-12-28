import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MomentInfoModal } from './MomentInfoModal';
import type { ContentDetailBookmark } from '../../types/ui';

vi.mock('./PageMetaTagPicker', () => ({ PageMetaTagPicker: () => null }));

function makeBookmark(over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark {
  return {
    id: 1,
    fileIndex: 2,
    positionStart: 0,
    positionEnd: null,
    comment: 'もと',
    createdAt: '',
    ...over
  };
}

describe('MomentInfoModal 曲単体モード', () => {
  it('kind=file なら点/範囲を出さず、そのまま保存すると isRange=false / startMs=0', async () => {
    const onSaveMoment = vi.fn().mockResolvedValue(undefined);
    render(
      <MomentInfoModal
        open
        onOpenChange={() => {}}
        startMs={12345}
        bookmark={makeBookmark({ kind: 'file' })}
        onSaveMoment={onSaveMoment}
      />
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(onSaveMoment).toHaveBeenCalled());
    const [pos, bm] = onSaveMoment.mock.calls[0];
    expect(pos).toBe(0);
    expect(bm).toMatchObject({ isRange: false, startMs: 0, comment: 'もと' });
  });

  it('kind=position なら従来どおり点/範囲を出す', () => {
    render(
      <MomentInfoModal
        open
        onOpenChange={() => {}}
        startMs={5000}
        bookmark={makeBookmark({ kind: 'position', positionStart: 5000 })}
        onSaveMoment={vi.fn()}
      />
    );
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });
});
