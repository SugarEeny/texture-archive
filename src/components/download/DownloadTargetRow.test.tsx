import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DownloadTargetRow } from './DownloadTargetRow';
import type { DownloadTarget } from '../../utils/downloadTargets';

const target = (isAudio: boolean): DownloadTarget => ({
  contentId: 1,
  label: '本体',
  isMain: true,
  files: [
    {
      fileIndex: 0,
      fileName: isAudio ? '0001.mp3' : '0001.zip',
      originalName: isAudio ? '夜明け.mp3' : '壁紙.zip',
      length: null,
      fileSize: 100
    },
    { fileIndex: 1, fileName: '0002.bin', length: null, fileSize: 100 }
  ]
});

const renderRow = (isAudio: boolean) =>
  render(
    <DownloadTargetRow
      target={target(isAudio)}
      checkState='none'
      expanded
      onToggleExpanded={vi.fn()}
      onToggleTarget={vi.fn()}
      onToggleFile={vi.fn()}
      isFileChecked={() => false}
      selectedCount={0}
      isAudio={isAudio}
    />
  );

describe('DownloadTargetRow: 元の名前', () => {
  it('元の名前を見せ、title には保存名を残す。無い行は保存名', () => {
    renderRow(false);
    expect(screen.getByText('壁紙.zip')).toHaveAttribute('title', '0001.zip');
    expect(screen.getByText('0002.bin')).toHaveAttribute('title', '0002.bin');
  });

  it('音声は元の名前（拡張子なし）', () => {
    renderRow(true);
    expect(screen.getByText('夜明け')).toHaveAttribute('title', '0001.mp3');
  });
});
