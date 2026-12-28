// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { isSameHostOrigin, forwardedProtoIsHttps, parseCookieSecureMode } from './requestOrigin';

describe('isSameHostOrigin', () => {
  // 期待値: [origin, Host ヘッダー, 結果]
  const cases: [string, string | undefined, boolean][] = [
    ['http://192.168.1.10:7842', '192.168.1.10:7842', true],
    // HTTPS を終端するプロキシ越しでは Host のポートが Origin と同じまま届く
    ['https://nas.example.ts.net:8443', 'nas.example.ts.net:8443', true],
    // スキームは比べない（同じホスト・ポートなら http / https どちらも同一サイト扱い）
    ['http://x.example:7842', 'x.example:7842', true],
    // 既定ポートは Origin 側で省略される
    ['https://x.example', 'x.example', true],
    ['https://x.example:443', 'x.example', true],
    ['https://X.Example', 'x.EXAMPLE', true],
    ['http://[::1]:7842', '[::1]:7842', true],
    // ポートの有無・値が違えば別オリジン
    ['https://x.example:8443', 'x.example', false],
    ['http://x.example:7842', 'x.example:7843', false],
    ['http://evil.example', '192.168.1.10:7842', false],
    // サブドメインの前方一致は通さない
    ['http://x.example.evil.test', 'x.example', false],
    ['null', 'x.example', false],
    ['not a url', 'x.example', false],
    ['', 'x.example', false],
    ['http://x.example', undefined, false],
    ['http://x.example', '', false]
  ];
  it.each(cases)('%s / Host=%s → %s', (origin, host, expected) => {
    expect(isSameHostOrigin(origin, host)).toBe(expected);
  });
});

describe('forwardedProtoIsHttps', () => {
  const cases: [string | string[] | undefined, boolean][] = [
    ['https', true],
    [' HTTPS ', true],
    ['https, http', true],
    // 多段プロキシでは先頭が最初の接続の方式
    ['http, https', false],
    ['http', false],
    ['', false],
    [undefined, false],
    [['https', 'http'], true],
    [['http'], false],
    [[], false]
  ];
  it.each(cases)('%j → %s', (header, expected) => {
    expect(forwardedProtoIsHttps(header)).toBe(expected);
  });
});

describe('parseCookieSecureMode', () => {
  const cases: [string | undefined, string | undefined, string][] = [
    ['true', 'production', 'always'],
    ['1', 'development', 'always'],
    [' TRUE ', 'production', 'always'],
    ['false', 'production', 'never'],
    ['0', 'production', 'never'],
    [' False ', 'production', 'never'],
    [undefined, 'production', 'auto'],
    ['', 'production', 'auto'],
    // 打ち間違いで意図せず Secure が外れないよう既定へ倒す
    ['Flase', 'production', 'auto'],
    ['yes', 'production', 'auto'],
    [undefined, 'development', 'never'],
    [undefined, 'test', 'never'],
    [undefined, undefined, 'never'],
    ['yes', 'development', 'never']
  ];
  it.each(cases)('COOKIE_SECURE=%j NODE_ENV=%j → %s', (raw, env, expected) => {
    expect(parseCookieSecureMode(raw, env)).toBe(expected);
  });
});
