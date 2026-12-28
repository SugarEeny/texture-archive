import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoFileRow } from './VideoFileRow';
import type { ContentDetailFile } from '../../../types/ui';

vi.mock('../../../services/api', () => ({
  api: {
    getVideoFrameUrl: (id: number, fi: number, ms: number) =>
      `/api/contents/${id}/video/frame?fileIndex=${fi}&t=${ms}`
  }
}));

const file = (over: Partial<ContentDetailFile> = {}): ContentDetailFile => ({
  fileIndex: 0,
  fileName: 'episode_01.mp4',
  length: 270000,
  fileSize: null,
  ...over
});

type RowProps = Parameters<typeof VideoFileRow>[0];

const renderRow = (over: Partial<RowProps> = {}) => {
  const props: RowProps = {
    contentId: 1,
    offsetMs: 3000,
    file: file(),
    index: 0,
    isCurrent: false,
    onSelect: vi.fn(),
    ...over
  };
  return render(
    <ul>
      <VideoFileRow {...props} />
    </ul>
  );
};

describe('VideoFileRow', () => {
  it('ファイル名と長さ(length)を表示する', () => {
    renderRow();
    expect(screen.getByText('episode_01.mp4')).toBeInTheDocument();
    expect(screen.getByText('4:30')).toBeInTheDocument();
  });

  it('fileName が null なら「ファイル N」を表示', () => {
    renderRow({ file: file({ fileName: null }), index: 2 });
    expect(screen.getByText('ファイル 3')).toBeInTheDocument();
  });

  it('length が null なら長さを表示しない', () => {
    renderRow({ file: file({ length: null }) });
    expect(screen.queryByText(/:/)).toBeNull();
  });

  it('非現在行は番号(index+1)を表示', () => {
    renderRow({ index: 4, isCurrent: false });
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('現在行は番号でなくアイコン(svg)を表示', () => {
    const { container } = renderRow({ index: 0, isCurrent: true });
    expect(screen.queryByText('1')).toBeNull();
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('クリックで onSelect(index) を呼ぶ', () => {
    const onSelect = vi.fn();
    renderRow({ index: 1, onSelect });
    fireEvent.click(screen.getByText('episode_01.mp4'));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('offsetMs=3000: 長尺ファイルは t=3000 のフレームサムネ URL を img src にセットする', () => {
    renderRow({ file: file({ fileIndex: 2, length: 270000 }), offsetMs: 3000 });
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/video/frame?fileIndex=2&t=3000');
  });

  it('offsetMs=3000: 短尺ファイルは length/2 にクランプした t でサムネ URL を作る', () => {
    // length=4000ms → Math.floor(4000/2)=2000 < 3000 → t=2000
    renderRow({ file: file({ fileIndex: 0, length: 4000 }), offsetMs: 3000 });
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/video/frame?fileIndex=0&t=2000');
  });

  it('offsetMs=3000: length が null なら t=3000 のフォールバック URL を使う', () => {
    renderRow({ file: file({ fileIndex: 1, length: null }), offsetMs: 3000 });
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/video/frame?fileIndex=1&t=3000');
  });

  it('offsetMs=5000: 長尺ファイルは t=5000 でリクエストする', () => {
    renderRow({ file: file({ fileIndex: 0, length: 270000 }), offsetMs: 5000 });
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/video/frame?fileIndex=0&t=5000');
  });

  it('offsetMs=5000: 短尺ファイル(length:4000)は length/2=2000 にクランプされる', () => {
    renderRow({ file: file({ fileIndex: 0, length: 4000 }), offsetMs: 5000 });
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/video/frame?fileIndex=0&t=2000');
  });
});
