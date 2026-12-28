// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveSlotContentTypeId, shouldAutoArchive } from './finalizeUtils';

describe('resolveSlotContentTypeId', () => {
  it('スロット0はメインのcontentTypeIdを返す', () => {
    expect(resolveSlotContentTypeId(0, 'manga', 'video')).toBe('video');
  });

  it('バリアントにcontentTypeIdがあればそれを返す', () => {
    expect(resolveSlotContentTypeId(1, 'manga', 'video')).toBe('manga');
  });

  it('バリアントにcontentTypeIdがなければ親のcontentTypeIdを返す', () => {
    expect(resolveSlotContentTypeId(1, undefined, 'video')).toBe('video');
  });

  it('バリアントにcontentTypeIdがなければ親のcontentTypeIdを返す（空文字）', () => {
    expect(resolveSlotContentTypeId(1, '', 'cg')).toBe('cg');
  });

  it('どちらもなければundefinedを返す', () => {
    expect(resolveSlotContentTypeId(1, undefined, undefined)).toBeUndefined();
  });
});

describe('shouldAutoArchive', () => {
  it('manga は true', () => {
    expect(shouldAutoArchive('manga')).toBe(true);
  });

  it('cg は true', () => {
    expect(shouldAutoArchive('cg')).toBe(true);
  });

  it('video は false', () => {
    expect(shouldAutoArchive('video')).toBe(false);
  });

  it('voice は false', () => {
    expect(shouldAutoArchive('voice')).toBe(false);
  });

  it('undefined は false', () => {
    expect(shouldAutoArchive(undefined)).toBe(false);
  });

  it('空文字は false', () => {
    expect(shouldAutoArchive('')).toBe(false);
  });
});
