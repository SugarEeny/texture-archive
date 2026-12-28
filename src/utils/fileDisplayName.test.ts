import { describe, it, expect } from 'vitest';
import { fileDisplayName } from './fileDisplayName';

describe('fileDisplayName', () => {
  it('元の名前があればそれを返す（保存名より優先）', () => {
    expect(fileDisplayName({ originalName: '壁紙.zip', fileName: '0001.zip' })).toBe('壁紙.zip');
  });

  it('元の名前が無い（手で上げた作品・旧い応答）なら保存名', () => {
    expect(fileDisplayName({ fileName: '0001.mp3' })).toBe('0001.mp3');
    expect(fileDisplayName({ originalName: null, fileName: '0001.mp3' })).toBe('0001.mp3');
  });

  it('空文字・空白だけの元の名前は「無い」とみなして保存名へ落とす', () => {
    expect(fileDisplayName({ originalName: '', fileName: '0001.mp3' })).toBe('0001.mp3');
    expect(fileDisplayName({ originalName: '   ', fileName: '0001.mp3' })).toBe('0001.mp3');
  });

  it('どちらも無ければ null（呼び出し側が「ファイル N」などへ落とす）', () => {
    expect(fileDisplayName({})).toBeNull();
    expect(fileDisplayName({ originalName: null, fileName: null })).toBeNull();
    expect(fileDisplayName({ originalName: ' ', fileName: '' })).toBeNull();
  });

  it('元の名前の前後の空白は落とさず、そのまま返す（表示は呼び出し側）', () => {
    expect(fileDisplayName({ originalName: ' a.mp3 ', fileName: 'x' })).toBe(' a.mp3 ');
  });
});
