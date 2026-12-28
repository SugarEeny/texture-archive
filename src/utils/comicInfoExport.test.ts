import { describe, it, expect } from 'vitest';
import { canExportComicInfo } from './comicInfoExport';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../test-utils/mockContentDetail';

describe('canExportComicInfo', () => {
  it('manga + 単一 cbz は true', () => {
    const content = createMockContentDetail({
      contentTypeId: 'manga',
      path: '/data/contents/1',
      files: [createMockContentDetailFile({ fileName: 'book.cbz' })]
    });
    expect(canExportComicInfo(content)).toBe(true);
  });

  it('cg は true', () => {
    const content = createMockContentDetail({
      contentTypeId: 'cg',
      path: '/data/contents/1',
      files: [createMockContentDetailFile({ fileName: 'book.cbz' })]
    });
    expect(canExportComicInfo(content)).toBe(true);
  });

  it('video は false', () => {
    const content = createMockContentDetail({
      contentTypeId: 'video',
      path: '/data/contents/1',
      files: [createMockContentDetailFile({ fileName: 'movie.mp4' })]
    });
    expect(canExportComicInfo(content)).toBe(false);
  });

  it('PDF backed は false', () => {
    const content = createMockContentDetail({
      contentTypeId: 'manga',
      path: '/data/contents/1',
      files: [createMockContentDetailFile({ fileName: 'book.pdf' })]
    });
    expect(canExportComicInfo(content)).toBe(false);
  });

  it('files が 2 件は false', () => {
    const content = createMockContentDetail({
      contentTypeId: 'manga',
      path: '/data/contents/1',
      files: [
        createMockContentDetailFile({ fileIndex: 0, fileName: 'book.cbz' }),
        createMockContentDetailFile({ fileIndex: 1, fileName: 'extra.cbz' })
      ]
    });
    expect(canExportComicInfo(content)).toBe(false);
  });

  it('path が null は false', () => {
    const content = createMockContentDetail({
      contentTypeId: 'manga',
      path: null,
      files: [createMockContentDetailFile({ fileName: 'book.cbz' })]
    });
    expect(canExportComicInfo(content)).toBe(false);
  });

  it('image は false', () => {
    const content = createMockContentDetail({
      contentTypeId: 'image',
      path: '/data/contents/1',
      files: [createMockContentDetailFile({ fileName: 'a.jpg' })]
    });
    expect(canExportComicInfo(content)).toBe(false);
  });
});
