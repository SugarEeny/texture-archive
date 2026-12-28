import { describe, expect, it } from 'vitest';
import { mapRole } from './roleMap';

describe('mapRole', () => {
  describe('comicinfo', () => {
    it('Writer は作者、作画系は全てイラストへ寄せる', () => {
      expect(mapRole('comicinfo', 'Writer')).toBe('author');
      expect(mapRole('comicinfo', 'Penciller')).toBe('illust');
      expect(mapRole('comicinfo', 'Inker')).toBe('illust');
      expect(mapRole('comicinfo', 'Colorist')).toBe('illust');
      expect(mapRole('comicinfo', 'CoverArtist')).toBe('illust');
    });
  });

  describe('epub', () => {
    it('opf:role の MARC コードを解決する', () => {
      expect(mapRole('epub', 'aut')).toBe('author');
      expect(mapRole('epub', 'ill')).toBe('illust');
    });
  });

  describe('audio', () => {
    it('composer は音楽、lyricist はシナリオ', () => {
      expect(mapRole('audio', 'composer')).toBe('music');
      expect(mapRole('audio', 'lyricist')).toBe('scenario');
    });

    // 同じ artist タグでも、ボイス作品なら演者・音楽作品なら演奏者を指す
    it('artist は作品形式で意味が変わる', () => {
      expect(mapRole('audio', 'artist', 'voice')).toBe('voice');
      expect(mapRole('audio', 'artist', 'audio')).toBe('music');
      expect(mapRole('audio', 'albumartist', 'voice')).toBe('voice');
      expect(mapRole('audio', 'artist', 'manga')).toBe('author');
    });
  });

  it('未知の役割は作者にフォールバックする', () => {
    expect(mapRole('comicinfo', 'Letterer')).toBe('author');
    expect(mapRole('epub', 'xyz')).toBe('author');
    expect(mapRole('audio', 'conductor')).toBe('author');
  });
});
