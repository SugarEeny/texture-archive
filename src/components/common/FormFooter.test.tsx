import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormFooter } from './FormFooter';
import type { FileSlot } from '../../utils/fileUtils';

const mainSlot: FileSlot = { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' };

describe('FormFooter - disabled prop', () => {
  it('disabled を渡さないとき、送信ボタンは有効', () => {
    render(
      <FormFooter
        selectedSlot={mainSlot}
        isSubmitting={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
        submitLabel='更新する'
      />
    );
    expect(screen.getByRole('button', { name: '更新する' })).not.toBeDisabled();
  });

  it('disabled={false} のとき、送信ボタンは有効', () => {
    render(
      <FormFooter
        selectedSlot={mainSlot}
        isSubmitting={false}
        disabled={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
        submitLabel='更新する'
      />
    );
    expect(screen.getByRole('button', { name: '更新する' })).not.toBeDisabled();
  });

  it('disabled={true} のとき、送信ボタンは disabled', () => {
    render(
      <FormFooter
        selectedSlot={mainSlot}
        isSubmitting={false}
        disabled={true}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
        submitLabel='更新する'
      />
    );
    expect(screen.getByRole('button', { name: '更新する' })).toBeDisabled();
  });

  it('isSubmitting={true} のとき disabled={false} でも送信ボタンは disabled', () => {
    render(
      <FormFooter
        selectedSlot={mainSlot}
        isSubmitting={true}
        disabled={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
        submitLabel='更新する'
      />
    );
    expect(screen.getByRole('button', { name: /更新中/ })).toBeDisabled();
  });
});

describe('FormFooter - スマホ幅（@container/shell < 700px）', () => {
  const variantSlot: FileSlot = {
    id: 'v1',
    type: 'variant',
    files: [],
    label: '',
    contentTypeId: ''
  };
  const renderFooter = (slot: FileSlot) =>
    render(
      <FormFooter
        selectedSlot={slot}
        isSubmitting={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
      />
    );

  it('面を敷かない見た目のクラス（bg-background / rounded-none / px-4）を /shell で持つ', () => {
    const { container } = renderFooter(mainSlot);
    const cls = (container.firstElementChild as HTMLElement).className.split(/\s+/);
    for (const c of ['bg-background', 'rounded-none', 'px-4']) {
      expect(cls).toContain(`@max-[700px]/shell:${c}`);
    }
    // PC は従来のまま
    expect(cls).toContain('bg-card');
    expect(cls).toContain('px-6');
    expect(cls).toContain('border-t');
  });

  it('キャンセル / 作成は高さ 40px・幅比 1 : 1.4', () => {
    renderFooter(mainSlot);
    const cancel = screen.getByRole('button', { name: 'キャンセル' }).className;
    const submit = screen.getByRole('button', { name: '作品を作成' }).className;
    expect(cancel).toContain('@max-[700px]/shell:h-10');
    expect(cancel).toContain('@max-[700px]/shell:flex-[1]');
    expect(submit).toContain('@max-[700px]/shell:h-10');
    expect(submit).toContain('@max-[700px]/shell:flex-[1.4]');
  });

  it('バリアント選択中は「本体の編集に戻る」が上の段に全幅で 1 本', () => {
    const { container } = renderFooter(variantSlot);
    const back = screen.getByRole('button', { name: '本体の編集に戻る' });
    expect(back.className).toContain('@max-[700px]/shell:w-full');
    expect((container.firstElementChild as HTMLElement).className).toContain(
      '@max-[700px]/shell:flex-col'
    );
    // 戻るボタンのほうが DOM 上で先（縦積みで上）
    const cancel = screen.getByRole('button', { name: 'キャンセル' });
    expect(back.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('本体のときは戻るボタンの段を出さない', () => {
    renderFooter(mainSlot);
    expect(screen.queryByRole('button', { name: '本体の編集に戻る' })).toBeNull();
  });
});

describe('FormFooter - leadingSlot', () => {
  it('leadingSlot を渡すと左に出し、差分スロットでも「本体の編集に戻る」を出さない', () => {
    render(
      <FormFooter
        selectedSlot={{ ...mainSlot, id: 'v1', type: 'variant' }}
        isSubmitting={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        onBackToMain={vi.fn()}
        leadingSlot={<span>記事の案内</span>}
      />
    );
    expect(screen.getByText('記事の案内')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '本体の編集に戻る' })).toBeNull();
  });
});

describe('FormFooter - すべてクリア', () => {
  const variantSlot: FileSlot = { ...mainSlot, id: 'v1', type: 'variant' };
  const base = {
    isSubmitting: false,
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
    onBackToMain: vi.fn()
  };

  it('onClearAll 未指定ならボタンを出さない', () => {
    render(<FormFooter {...base} selectedSlot={mainSlot} />);
    expect(screen.queryByRole('button', { name: 'すべてクリア' })).toBeNull();
  });

  it('本体スロットで onClearAll を渡すと出て、押すと呼ばれる', () => {
    const onClearAll = vi.fn();
    render(<FormFooter {...base} selectedSlot={mainSlot} onClearAll={onClearAll} />);
    screen.getByRole('button', { name: 'すべてクリア' }).click();
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('clearAllDisabled / isSubmitting で disabled', () => {
    const { rerender } = render(
      <FormFooter {...base} selectedSlot={mainSlot} onClearAll={vi.fn()} clearAllDisabled />
    );
    expect(screen.getByRole('button', { name: 'すべてクリア' })).toBeDisabled();
    rerender(<FormFooter {...base} selectedSlot={mainSlot} onClearAll={vi.fn()} isSubmitting />);
    expect(screen.getByRole('button', { name: 'すべてクリア' })).toBeDisabled();
  });

  it('バリアント選択時・leadingSlot ありのときは出さない', () => {
    const { rerender } = render(
      <FormFooter {...base} selectedSlot={variantSlot} onClearAll={vi.fn()} />
    );
    expect(screen.queryByRole('button', { name: 'すべてクリア' })).toBeNull();
    rerender(
      <FormFooter
        {...base}
        selectedSlot={mainSlot}
        onClearAll={vi.fn()}
        leadingSlot={<span>案内</span>}
      />
    );
    expect(screen.queryByRole('button', { name: 'すべてクリア' })).toBeNull();
  });
});
