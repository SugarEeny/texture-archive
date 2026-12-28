import { describe, it, expect } from 'vitest';
import { videoFileLabel } from './videoFileLabel';
import type { ContentDetailFile } from '../types/ui';

const file = (over: Partial<ContentDetailFile> = {}): ContentDetailFile => ({
  fileIndex: 0,
  fileName: '0001.mp4',
  length: null,
  fileSize: null,
  ...over
});

describe('videoFileLabel', () => {
  it('元の名前があれば元の名前、無ければ保存名', () => {
    expect(videoFileLabel(file({ originalName: '本編.mp4' }), 0)).toBe('本編.mp4');
    expect(videoFileLabel(file(), 0)).toBe('0001.mp4');
    expect(videoFileLabel(file({ originalName: null }), 0)).toBe('0001.mp4');
  });

  it('どちらも無ければ「ファイル N」（1 始まり）', () => {
    expect(videoFileLabel(file({ fileName: null }), 2)).toBe('ファイル 3');
  });
});
