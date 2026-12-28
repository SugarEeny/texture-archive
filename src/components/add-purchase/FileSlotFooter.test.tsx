import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileSlotFooter } from './FileSlotFooter';
import type { FileSlot } from '../../utils/fileUtils';
import { createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

function makeSlot(id: string, files: File[], type: 'main' | 'variant' = 'main'): FileSlot {
  return { id, type, files, label: '', contentTypeId: '' };
}

describe('FileSlotFooter', () => {
  const onOpenModal = vi.fn();

  beforeEach(() => {
    onOpenModal.mockClear();
  });

  it('ファイルが0件でもフッターは表示される', () => {
    const { container } = render(
      <FileSlotFooter fileSlots={[makeSlot('main', [])]} onOpenModal={onOpenModal} />
    );
    expect(container.firstChild).not.toBeNull();
  });

  it('ファイルが0件のとき件数・容量テキストは表示しない', () => {
    render(<FileSlotFooter fileSlots={[makeSlot('main', [])]} onOpenModal={onOpenModal} />);
    expect(screen.queryByText(/件/)).not.toBeInTheDocument();
  });

  it('onOpenModal が無いとき拡大表示ボタンは表示しない', () => {
    const f = new File(['a'], 'a.jpg');
    render(<FileSlotFooter fileSlots={[makeSlot('main', [f])]} />);
    expect(screen.queryByTitle('リストを拡大表示')).not.toBeInTheDocument();
  });

  it('ファイルあり: 合計件数を表示する', () => {
    const f1 = new File(['a'], 'a.jpg');
    const f2 = new File(['b'], 'b.jpg');
    const slots = [makeSlot('main', [f1]), makeSlot('v1', [f2], 'variant')];
    render(<FileSlotFooter fileSlots={slots} onOpenModal={onOpenModal} />);
    expect(screen.getByText(/2 件/)).toBeInTheDocument();
  });

  it('ファイルあり: 合計容量を表示する', () => {
    // 1024 bytes → "1.0 KB"
    const f = new File([new ArrayBuffer(1024)], 'big.jpg');
    render(<FileSlotFooter fileSlots={[makeSlot('main', [f])]} onOpenModal={onOpenModal} />);
    expect(screen.getByText(/1\.0 KB/)).toBeInTheDocument();
  });

  it('モーダルボタンのタイトルは「リストを拡大表示」', () => {
    const f = new File(['a'], 'a.jpg');
    render(<FileSlotFooter fileSlots={[makeSlot('main', [f])]} onOpenModal={onOpenModal} />);
    expect(screen.getByTitle('リストを拡大表示')).toBeInTheDocument();
  });

  it('モーダルボタンクリックで onOpenModal が呼ばれる', async () => {
    const user = userEvent.setup();
    const f = new File(['a'], 'a.jpg');
    render(<FileSlotFooter fileSlots={[makeSlot('main', [f])]} onOpenModal={onOpenModal} />);
    await user.click(screen.getByRole('button', { name: /リストを拡大表示/ }));
    expect(onOpenModal).toHaveBeenCalledTimes(1);
  });

  // 採録の作品ファイルは手元の File を持たないので、件数・容量は宣言から数える。
  // 拡大ボタンの出し分けは呼び出し側（onOpenModal の有無）が決める
  it('作品ファイルだけのスロットは件数・容量を宣言から数える', () => {
    const slot: FileSlot = {
      ...makeSlot('main', []),
      collectedFiles: createMockCollectedSlotFiles({ fileCount: 40, totalBytes: 2048 })
    };
    render(<FileSlotFooter fileSlots={[slot]} />);

    expect(screen.getByText('40 件 / 2.0 KB')).toBeInTheDocument();
  });
});
