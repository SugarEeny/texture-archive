import { describe, it, expect } from 'vitest';
import { extractUploadErrorMessage } from './uploadErrorMessage';

describe('extractUploadErrorMessage', () => {
  it('正常: {"error": "..."} からメッセージを取り出す', () => {
    const body = JSON.stringify({ error: 'ファイルが大きすぎます（上限 50.0 GB）' });
    expect(extractUploadErrorMessage(body)).toBe('ファイルが大きすぎます（上限 50.0 GB）');
  });

  it('不正 JSON なら null', () => {
    expect(extractUploadErrorMessage('not json')).toBeNull();
  });

  it('JSON だが error キーが無ければ null', () => {
    expect(extractUploadErrorMessage(JSON.stringify({ foo: 'bar' }))).toBeNull();
  });

  it('error が文字列でなければ null', () => {
    expect(extractUploadErrorMessage(JSON.stringify({ error: 123 }))).toBeNull();
  });

  it('undefined 入力は null', () => {
    expect(extractUploadErrorMessage(undefined)).toBeNull();
  });

  it('空文字は null', () => {
    expect(extractUploadErrorMessage('')).toBeNull();
  });

  it('JSON の配列（object でない）は null', () => {
    expect(extractUploadErrorMessage(JSON.stringify(['error']))).toBeNull();
  });
});
