import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DetailFileListRow } from './DetailFileListRow';
import type { ContentDetailFile } from '../../types/ui';

const file = (over: Partial<ContentDetailFile> = {}): ContentDetailFile => ({
  fileIndex: 0,
  fileName: '0001.mp4',
  length: 60000,
  fileSize: null,
  ...over
});

const renderRow = (f: ContentDetailFile, isAudio = false) =>
  render(
    <DetailFileListRow contentId={1} file={f} progress={undefined} isTimed isAudio={isAudio} />
  );

describe('DetailFileListRow: 元の名前', () => {
  it('元の名前を見せ、title には保存名を残す', () => {
    renderRow(file({ originalName: '本編.mp4' }));
    const label = screen.getByText('本編.mp4');
    expect(label).toHaveAttribute('title', '0001.mp4');
    expect(screen.queryByText('0001.mp4')).not.toBeInTheDocument();
  });

  it('元の名前が無ければ保存名（従来どおり）', () => {
    renderRow(file());
    expect(screen.getByText('0001.mp4')).toHaveAttribute('title', '0001.mp4');
  });

  it('音声は曲名が無ければ元の名前（拡張子なし）を保存名より優先する', () => {
    renderRow(file({ fileName: '0001.mp3', originalName: '夜明け.mp3' }), true);
    expect(screen.getByText('夜明け')).toHaveAttribute('title', '0001.mp3');
  });
});
