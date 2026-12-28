import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import {
  buildArchiveEntryDownloadUrl,
  buildContentDownloadUrl,
  preflightDownload
} from './downloadApi';

const mockApiFetch = vi.mocked(apiFetch);

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('buildContentDownloadUrl', () => {
  it('items 無しなら作品まるごとの URL を返す', () => {
    expect(buildContentDownloadUrl(12)).toBe('/api/contents/12/download');
  });

  it('items を付ける', () => {
    expect(buildContentDownloadUrl(12, '12:0-3,7')).toBe(
      '/api/contents/12/download?items=12%3A0-3%2C7'
    );
  });

  it('空の items は付けない', () => {
    expect(buildContentDownloadUrl(12, '')).toBe('/api/contents/12/download');
  });
});

describe('buildArchiveEntryDownloadUrl', () => {
  it('fileIndex とエントリ名をクエリに載せる', () => {
    expect(buildArchiveEntryDownloadUrl(12, 0, 'page001.jpg')).toBe(
      '/api/contents/12/download/entry?fileIndex=0&name=page001.jpg'
    );
  });

  it('日本語のエントリ名をエンコードする', () => {
    expect(buildArchiveEntryDownloadUrl(12, 1, '表紙.jpg')).toBe(
      `/api/contents/12/download/entry?fileIndex=1&name=${encodeURIComponent('表紙.jpg')}`
    );
  });
});

describe('preflightDownload', () => {
  it('HEAD で叩いてサイズを返す', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Length': '1234' })
    } as Response);

    const result = await preflightDownload('/api/contents/12/download');

    expect(mockApiFetch).toHaveBeenCalledWith('/api/contents/12/download', { method: 'HEAD' });
    expect(result).toEqual({ size: 1234 });
  });

  it('Content-Length が無ければ size は null', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers()
    } as Response);

    expect(await preflightDownload('/api/contents/12/download')).toEqual({ size: null });
  });

  it('404 は「見つからない」で throw する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers()
    } as Response);

    await expect(preflightDownload('/api/contents/12/download')).rejects.toThrow(
      'ダウンロードできるファイルが見つかりません'
    );
  });

  it('400 は指定が不正である旨で throw する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers()
    } as Response);

    await expect(preflightDownload('/api/contents/12/download')).rejects.toThrow(
      'ダウンロードの指定が不正です'
    );
  });

  it('その他のエラーは汎用メッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      headers: new Headers()
    } as Response);

    await expect(preflightDownload('/api/contents/12/download')).rejects.toThrow(
      'ダウンロードを開始できませんでした'
    );
  });
});
