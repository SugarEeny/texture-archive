// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { categorizeTransfer, TRANSFER_CATEGORIES } from './transferCategory';

describe('categorizeTransfer', () => {
  it('動画の配信経路をまとめて video にする', () => {
    // 直再生・HLS のプレイリストとセグメント・フレーム抽出は全て動画の転送
    expect(categorizeTransfer('/contents/12/video/file')).toBe('video');
    expect(categorizeTransfer('/contents/12/video/hls/master.m3u8')).toBe('video');
    expect(categorizeTransfer('/contents/12/video/hls/segment.m4s')).toBe('video');
    expect(categorizeTransfer('/contents/12/video/hls/init.mp4')).toBe('video');
    expect(categorizeTransfer('/contents/12/video/frame')).toBe('video');
  });

  it('進捗 API は video ではなく api に入れる（転送量ではないため）', () => {
    // 再生位置の PUT を video に混ぜると「動画で何GB使ったか」が汚れる
    expect(categorizeTransfer('/contents/12/video/progress')).toBe('api');
    expect(categorizeTransfer('/contents/12/video/playback')).toBe('api');
    expect(categorizeTransfer('/contents/12/progress')).toBe('api');
  });

  it('音声・文書・ページ画像・サムネイルをそれぞれ分ける', () => {
    expect(categorizeTransfer('/contents/12/audio/file')).toBe('audio');
    expect(categorizeTransfer('/contents/12/document/file')).toBe('document');
    expect(categorizeTransfer('/contents/12/page/3')).toBe('page');
    expect(categorizeTransfer('/media/12/thumbnail')).toBe('thumbnail');
    expect(categorizeTransfer('/media/creators/5/icon')).toBe('thumbnail');
    expect(categorizeTransfer('/media/publishers/5/icon')).toBe('thumbnail');
  });

  it('ダウンロードとアップロードを分ける', () => {
    expect(categorizeTransfer('/contents/12/download')).toBe('download');
    expect(categorizeTransfer('/contents/12/download/entry')).toBe('download');
    expect(categorizeTransfer('/upload')).toBe('upload');
    expect(categorizeTransfer('/upload/abc123')).toBe('upload');
    // Safari 用の非 TUS 経路。tusd フックでは拾えないのでここで一元計測する
    expect(categorizeTransfer('/upload-plain')).toBe('upload');
    // 採録の実体ファイル中継（同じ tusd を使う別口）も upload に数える
    expect(categorizeTransfer('/inbox/uploads')).toBe('upload');
    expect(categorizeTransfer('/inbox/uploads/abc123')).toBe('upload');
  });

  it('それ以外は api に落とす', () => {
    expect(categorizeTransfer('/contents')).toBe('api');
    expect(categorizeTransfer('/tags')).toBe('api');
    expect(categorizeTransfer('/stats/session')).toBe('api');
    expect(categorizeTransfer('/')).toBe('api');
  });

  it('クエリ文字列が付いていても判定が変わらない', () => {
    expect(categorizeTransfer('/contents/12/page/3?q=light')).toBe('page');
    expect(categorizeTransfer('/contents/12/video/hls/segment.m4s?n=5&codec=h264')).toBe('video');
  });

  it('返すのは必ず既知のカテゴリ', () => {
    // 集計側の色・ラベル定義と1対1にするため、未知の文字列を漏らさない
    for (const p of ['/x', '/contents/1/page/1', '/upload', '/media/1/thumbnail']) {
      expect(TRANSFER_CATEGORIES).toContain(categorizeTransfer(p));
    }
  });
});
