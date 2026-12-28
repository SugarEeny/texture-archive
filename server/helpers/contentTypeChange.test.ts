// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { validateContentTypeChange } from './contentTypeChange';

describe('validateContentTypeChange', () => {
  describe('アップロード前（path が null）', () => {
    it.each([
      ['manga', 'cg'],
      ['manga', 'image'],
      ['image', 'manga'],
      ['voice', 'audio']
    ])('同じ互換グループ内なら %s → %s を許可する', (cur, next) => {
      expect(validateContentTypeChange(cur, next, false, 'main')).toBeNull();
    });

    it.each([
      ['manga', 'video'],
      ['manga', 'files'],
      ['novel', 'files'],
      ['manga', 'article'],
      ['article', 'files']
    ])('互換グループを跨ぐ %s → %s は拒否する', (cur, next) => {
      expect(validateContentTypeChange(cur, next, false, 'main')).toContain('互換性のない');
    });
  });

  describe('アップロード済み（path が非 null）', () => {
    it.each([
      ['manga', 'cg'],
      ['cg', 'manga'],
      ['voice', 'audio'],
      ['audio', 'voice']
    ])('保存レイアウトが変わらない %s → %s は許可する', (cur, next) => {
      expect(validateContentTypeChange(cur, next, true, 'main')).toBeNull();
    });

    // cbz(container) ↔ 個別画像(loose) はビューアーの解釈が変わり、
    // 既存の進捗・しおり・注釈・pHash のキー体系ごと壊れるため拒否する
    it.each([
      ['manga', 'image'],
      ['cg', 'image'],
      ['image', 'manga'],
      ['image', 'cg']
    ])('保存レイアウトが変わる %s → %s は拒否する', (cur, next) => {
      expect(validateContentTypeChange(cur, next, true, 'main')).toContain('アップロード済み');
    });

    it('互換グループを跨ぐ変更は従来どおり拒否する', () => {
      expect(validateContentTypeChange('manga', 'video', true, 'main')).toContain('互換性のない');
    });

    it('同じ作品形式への変更は許可する', () => {
      expect(validateContentTypeChange('image', 'image', true, 'main')).toBeNull();
    });

    // article はファイルを持たない作品形式。ファイルのある作品との行き来は拒否する
    it.each([
      ['manga', 'article'],
      ['files', 'article'],
      ['article', 'manga'],
      ['article', 'files']
    ])('ファイルのある作品との変更 %s → %s は拒否する', (cur, next) => {
      expect(validateContentTypeChange(cur, next, true, 'main')).toContain('互換性のない');
    });
  });

  describe('バリアント', () => {
    it('拒否メッセージがバリアント向けの文言になる', () => {
      const msg = validateContentTypeChange('manga', 'image', true, 'variant');
      expect(msg).toContain('バリアント');
      expect(msg).toContain('アップロード済み');
    });

    it('許可されるケースは main と同じ', () => {
      expect(validateContentTypeChange('manga', 'cg', true, 'variant')).toBeNull();
    });
  });

  describe('値が欠けている場合', () => {
    it.each([
      ['current が null', null, 'image'],
      ['next が null', 'manga', null],
      ['next が空文字', 'manga', ''],
      ['両方 null', null, null]
    ])('%s なら判定せず許可する', (_label, cur, next) => {
      expect(validateContentTypeChange(cur, next, true, 'main')).toBeNull();
    });

    it('グループ表に無い作品形式は判定せず許可する', () => {
      expect(validateContentTypeChange('unknown', 'image', true, 'main')).toBeNull();
      expect(validateContentTypeChange('manga', 'unknown', true, 'main')).toBeNull();
    });
  });
});
