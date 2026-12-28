// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { fingerprintKindFor } from './fingerprintKind';

describe('fingerprintKindFor', () => {
  it('漫画・CG集・画像は画像として扱う', () => {
    expect(fingerprintKindFor('manga')).toBe('image');
    expect(fingerprintKindFor('cg')).toBe('image');
    expect(fingerprintKindFor('image')).toBe('image');
  });

  it('動画は動画', () => {
    expect(fingerprintKindFor('video')).toBe('video');
  });

  it('音声作品とオーディオは音声として扱う', () => {
    expect(fingerprintKindFor('voice')).toBe('audio');
    expect(fingerprintKindFor('audio')).toBe('audio');
  });

  it('ゲーム・小説・その他ファイルは指紋を取れない', () => {
    // 知覚ハッシュも音響指紋も原理的に取れない。タイトル類似度など別の軸に任せる
    expect(fingerprintKindFor('game')).toBeNull();
    expect(fingerprintKindFor('novel')).toBeNull();
    expect(fingerprintKindFor('files')).toBeNull();
  });

  it('知らない種別は指紋を取らない（種別が増えても壊れない）', () => {
    expect(fingerprintKindFor('unknown-future-type')).toBeNull();
    expect(fingerprintKindFor(undefined)).toBeNull();
  });
});
