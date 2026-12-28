import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PublisherIconPicker } from './PublisherIconPicker';

describe('PublisherIconPicker', () => {
  it('アイコンなしのとき placeholder が表示される', () => {
    render(<PublisherIconPicker onFileSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: /アイコンを選択/ })).toBeInTheDocument();
  });

  it('currentIconUrl があるとき img が表示される', () => {
    render(
      <PublisherIconPicker currentIconUrl='/api/media/publishers/1/icon' onFileSelect={vi.fn()} />
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', '/api/media/publishers/1/icon');
  });

  it('ファイル選択時に onFileSelect が呼ばれる', () => {
    const onFileSelect = vi.fn();
    render(<PublisherIconPicker onFileSelect={onFileSelect} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['dummy'], 'icon.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
  });

  it('アイコンがある状態でクリアボタンを押すと onFileSelect(null) が呼ばれる', () => {
    const onFileSelect = vi.fn();
    render(
      <PublisherIconPicker
        currentIconUrl='/api/media/publishers/1/icon'
        onFileSelect={onFileSelect}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    expect(onFileSelect).toHaveBeenCalledWith(null);
  });

  it('ファイルをドロップすると onFileSelect が呼ばれる', () => {
    const onFileSelect = vi.fn();
    render(<PublisherIconPicker onFileSelect={onFileSelect} />);
    const dropZone = screen.getByTestId('icon-drop-zone');
    const file = new File(['dummy'], 'icon.png', { type: 'image/png' });
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
  });

  it('ドラッグオーバー中にスタイルが変化する', () => {
    render(<PublisherIconPicker onFileSelect={vi.fn()} />);
    const dropZone = screen.getByTestId('icon-drop-zone');
    fireEvent.dragOver(dropZone);
    expect(dropZone.className).toContain('border-primary');
  });
});
