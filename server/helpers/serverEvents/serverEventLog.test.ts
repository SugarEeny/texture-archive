// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createServerEventLog } from './serverEventLog.js';

describe('serverEventLog', () => {
  it('id は <起動ID>.<連番> で record ごとに 1 ずつ進む', () => {
    const log = createServerEventLog();
    const start = log.currentId();
    expect(start).toMatch(/^[a-z0-9]+\.0$/);
    const boot = start.split('.')[0];
    expect(log.record('inbox', ['a'])).toBe(`${boot}.1`);
    expect(log.record('inbox', ['b'])).toBe(`${boot}.2`);
    expect(log.currentId()).toBe(`${boot}.2`);
  });

  it('起動 ID は作るたびに変わる', () => {
    expect(createServerEventLog().currentId().split('.')[0]).not.toBe(
      createServerEventLog().currentId().split('.')[0]
    );
  });

  it('最新の id なら空', () => {
    const log = createServerEventLog();
    log.record('inbox', ['a']);
    expect(log.changesSince(log.currentId()).size).toBe(0);
  });

  it('それ以降の変化を名前ごとに発信元をまとめ、重複を除く', () => {
    const log = createServerEventLog();
    const base = log.record('inbox', ['x']);
    log.record('inbox', ['a', null]);
    log.record('inbox', ['a', 'b']);
    const changes = log.changesSince(base);
    expect([...changes.keys()]).toEqual(['inbox']);
    expect(changes.get('inbox')).toEqual(['a', null, 'b']);
  });

  it('起動 ID が違う・形が不正なときは空', () => {
    const log = createServerEventLog();
    log.record('inbox', ['a']);
    const boot = log.currentId().split('.')[0];
    expect(log.changesSince('zzzz.0').size).toBe(0);
    expect(log.changesSince('garbage').size).toBe(0);
    expect(log.changesSince('').size).toBe(0);
    expect(log.changesSince(`${boot}.abc`).size).toBe(0);
    expect(log.changesSince(`${boot}.999`).size).toBe(0);
  });

  it('環から消えるほど古いときは全名前を [null] で返す', () => {
    const log = createServerEventLog();
    const first = log.currentId();
    for (let i = 0; i < 300; i++) log.record('inbox', ['a']);
    expect(log.changesSince(first).get('inbox')).toEqual([null]);
  });

  it('環の端（256 件ぶん）までは正確に返せる', () => {
    const log = createServerEventLog();
    const base = log.currentId();
    for (let i = 0; i < 256; i++) log.record('inbox', ['a']);
    expect(log.changesSince(base).get('inbox')).toEqual(['a']);
    log.record('inbox', ['a']);
    expect(log.changesSince(base).get('inbox')).toEqual([null]);
  });

  it('発信元は 16 を超えたら null を 1 つ入れて追加をやめる', () => {
    const log = createServerEventLog();
    const base = log.currentId();
    for (let i = 0; i < 20; i++) log.record('inbox', [`id${i}`]);
    const origins = log.changesSince(base).get('inbox')!;
    expect(origins).toHaveLength(17);
    expect(origins.filter((o) => o === null)).toHaveLength(1);
    expect(origins).not.toContain('id16');
  });
});
