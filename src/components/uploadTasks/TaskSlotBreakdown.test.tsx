import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaskSlotBreakdown } from './TaskSlotBreakdown';
import type { UploadTaskSlot } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

describe('TaskSlotBreakdown', () => {
  it('スロットの呼び名（名前が無ければ本体 / 差分）とファイル・サイズを出す', () => {
    const slots: UploadTaskSlot[] = [
      { type: 'main', label: null, files: [{ name: 'a.cbz', size: 1024 }], omittedCount: 0 },
      { type: 'variant', label: null, files: [{ name: 'b.cbz', size: 2048 }], omittedCount: 0 },
      { type: 'variant', label: 'English', files: [{ name: 'c.cbz', size: 3 }], omittedCount: 0 }
    ];
    render(<TaskSlotBreakdown slots={slots} />);
    expect(screen.getByText('本体')).toBeInTheDocument();
    expect(screen.getByText('差分')).toBeInTheDocument();
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getByText('1.0 KB')).toBeInTheDocument();
    expect(screen.getByText('c.cbz')).toBeInTheDocument();
  });

  it('打ち切った分は「ほか N 件」、束は作品ファイルの 1 行', () => {
    render(
      <TaskSlotBreakdown
        slots={[
          {
            type: 'main',
            label: null,
            files: [],
            omittedCount: 30,
            collected: { kind: 'images', fileCount: 4, totalBytes: 2048 }
          }
        ]}
      />
    );
    expect(screen.getByText('ほか 30 件')).toBeInTheDocument();
    expect(screen.getByText(/^作品ファイル（.+ 4 .+）$/)).toBeInTheDocument();
  });

  it('ファイルが無いスロットは「ファイルなし」', () => {
    render(
      <TaskSlotBreakdown slots={[{ type: 'main', label: null, files: [], omittedCount: 0 }]} />
    );
    expect(screen.getByText('ファイルなし')).toBeInTheDocument();
  });
});
