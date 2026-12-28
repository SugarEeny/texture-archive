import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ProcessingOverlay } from './ProcessingOverlay';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

describe('ProcessingOverlay', () => {
  it('uploading 時にスピナーとラベルを表示する', () => {
    const info: ProcessingInfo = {
      status: 'uploading',
      progress: 60,
      label: 'アップロード中 60%…'
    };
    const { container } = render(<ProcessingOverlay info={info} />);
    expect(screen.getByText('アップロード中 60%…')).toBeInTheDocument();
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeInTheDocument();
  });

  it('finalizing 時にラベルを表示する', () => {
    const info: ProcessingInfo = { status: 'finalizing', progress: 100, label: '仕上げ中…' };
    render(<ProcessingOverlay info={info} />);
    expect(screen.getByText('仕上げ中…')).toBeInTheDocument();
  });

  it('finalizing + hashing ラベルを表示できる', () => {
    const info: ProcessingInfo = {
      status: 'finalizing',
      progress: 50,
      label: 'ハッシュ計算中 20/40…',
      determinate: true
    };
    render(<ProcessingOverlay info={info} />);
    expect(screen.getByText('ハッシュ計算中 20/40…')).toBeInTheDocument();
  });

  it('failed 時に赤テキストでラベルを表示する', () => {
    const info: ProcessingInfo = { status: 'failed', progress: 0, label: '失敗' };
    render(<ProcessingOverlay info={info} />);
    const label = screen.getByText('失敗');
    expect(label).toBeInTheDocument();
    expect(label.closest('[data-status="failed"]')).toBeInTheDocument();
  });

  it('awaiting_resume 時に黄色系でラベルを表示する', () => {
    const info: ProcessingInfo = {
      status: 'awaiting_resume',
      progress: 0,
      label: 'ファイル再選択待ち'
    };
    render(<ProcessingOverlay info={info} />);
    expect(screen.getByText('ファイル再選択待ち')).toBeInTheDocument();
    expect(screen.getByTestId('processing-overlay')).toBeInTheDocument();
  });

  it('aria-label でアクセシビリティを提供する', () => {
    const info: ProcessingInfo = {
      status: 'uploading',
      progress: 50,
      label: 'アップロード中 50%…'
    };
    render(<ProcessingOverlay info={info} />);
    expect(screen.getByTestId('processing-overlay')).toHaveAttribute(
      'aria-label',
      'アップロード中 50%…'
    );
  });
});
