// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { API_SCOPES, grantableScopesFor, parseScopes, serializeScopes } from './apiScopes';

describe('parseScopes', () => {
  it('カンマ区切りの文字列をスコープ配列にする', () => {
    expect(parseScopes('contents:read,files:read')).toEqual(['contents:read', 'files:read']);
  });

  it('未知のスコープを捨てる', () => {
    // 将来スコープを廃止しても、その値が残った古いキーが parse で落ちないようにする
    // （落とすと「一覧に出せない壊れたキー」ができ、UI から失効すらできなくなる）
    expect(parseScopes('contents:read,contents:teleport')).toEqual(['contents:read']);
  });

  it('空文字・空白・重複を落とす', () => {
    expect(parseScopes('')).toEqual([]);
    expect(parseScopes(' contents:read , , files:read ')).toEqual(['contents:read', 'files:read']);
    expect(parseScopes('files:read,files:read')).toEqual(['files:read']);
  });

  it('返すのは必ず既知のスコープ', () => {
    for (const s of parseScopes('contents:read,bogus,admin')) {
      expect(API_SCOPES).toContain(s);
    }
  });
});

describe('serializeScopes', () => {
  it('parse で往復しても同じ集合になる', () => {
    const scopes = ['contents:read', 'files:read', 'media:read'] as const;
    expect(parseScopes(serializeScopes([...scopes]))).toEqual([...scopes]);
  });

  it('全スコープを往復できる', () => {
    // 区切り文字がスコープ名に含まれていないことの担保も兼ねる
    expect(parseScopes(serializeScopes([...API_SCOPES]))).toEqual([...API_SCOPES]);
  });
});

describe('grantableScopesFor', () => {
  it('admin は全スコープを付けられる', () => {
    expect(grantableScopesFor('admin')).toEqual([...API_SCOPES]);
  });

  it('user には行使できないスコープを出さない', () => {
    // writeGuard により role=user の作品・マスタ・アップロードの書き込みは一律 403、
    // 金額（/stats/money・price-records）と管理系は requireAdmin で塞がれている。
    // 付けても必ず 403 になるスコープを UI に並べるのは嘘になるので、発行時点で拒む
    const granted = grantableScopesFor('user');
    expect(granted).not.toContain('contents:write');
    expect(granted).not.toContain('master:write');
    expect(granted).not.toContain('upload:write');
    expect(granted).not.toContain('money:read');
    expect(granted).not.toContain('admin');
  });

  it('user でも個人状態の書き込みと閲覧は付けられる', () => {
    // writeGuard の USER_WRITABLE に対応する。settings:write は個人設定
    // （viewer / views / user-stats）が通るので含める（全体設定は requireAdmin が別途弾く）
    const granted = grantableScopesFor('user');
    for (const s of [
      'contents:read',
      'files:read',
      'media:read',
      'master:read',
      'progress:read',
      'progress:write',
      'lists:read',
      'lists:write',
      'stats:read',
      'stats:write',
      'settings:read',
      'settings:write'
    ] as const) {
      expect(granted).toContain(s);
    }
  });

  it('未知の role には何も許さない', () => {
    // role が増えた時に「既定で全部通る」側へ倒れないようにする
    expect(grantableScopesFor('somethingelse')).toEqual([]);
  });
});

describe('grantableScopesFor — 採録スコープ', () => {
  it('採録は投函も閲覧も user には出さない', () => {
    // 実行時の関門は writeGuard（POST）とルータの createRequireAdmin（GET）で、
    // ここで出すと「付けられるのに必ず 403 になるスコープ」ができ、
    // UI に並べないという方針と食い違う
    const forUser = grantableScopesFor('user');
    expect(forUser).not.toContain('inbox:write');
    expect(forUser).not.toContain('inbox:read');
  });

  it('admin にはどちらも出す', () => {
    const forAdmin = grantableScopesFor('admin');
    expect(forAdmin).toContain('inbox:write');
    expect(forAdmin).toContain('inbox:read');
  });

  it('作品の書き込みは従来どおり user には出さない', () => {
    expect(grantableScopesFor('user')).not.toContain('contents:write');
  });
});
