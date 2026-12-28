import { describe, it, expect, beforeEach } from 'vitest';
import {
  registerReloadBlocker,
  getReloadBlockReason,
  reloadBlockMessage,
  getReloadBlockMessage,
  resetReloadGuardForTest
} from './reloadGuard';

describe('reloadGuard', () => {
  beforeEach(() => resetReloadGuardForTest());

  it('登録が無ければ null', () => {
    expect(getReloadBlockReason()).toBeNull();
    expect(getReloadBlockMessage()).toBeNull();
  });

  it('isBlocking が true の理由を返し、false なら null', () => {
    let on = false;
    registerReloadBlocker('uploading', () => on);
    expect(getReloadBlockReason()).toBeNull();
    on = true;
    expect(getReloadBlockReason()).toBe('uploading');
  });

  it('unsaved を uploading より優先する（登録順に関係なく）', () => {
    registerReloadBlocker('uploading', () => true);
    registerReloadBlocker('unsaved', () => true);
    expect(getReloadBlockReason()).toBe('unsaved');
  });

  it('同じ理由を複数登録でき、どれかが true なら当たる', () => {
    registerReloadBlocker('unsaved', () => false);
    registerReloadBlocker('unsaved', () => true);
    expect(getReloadBlockReason()).toBe('unsaved');
  });

  it('返された関数で登録を外せる（片方だけ外れる）', () => {
    const off1 = registerReloadBlocker('unsaved', () => true);
    registerReloadBlocker('unsaved', () => true);
    off1();
    expect(getReloadBlockReason()).toBe('unsaved');
    resetReloadGuardForTest();
    const off = registerReloadBlocker('unsaved', () => true);
    off();
    expect(getReloadBlockReason()).toBeNull();
  });

  it('文言', () => {
    expect(reloadBlockMessage('unsaved')).toBe('保存していない入力があるため更新しません');
    expect(reloadBlockMessage('uploading')).toBe('アップロード中のため更新しません');
    registerReloadBlocker('uploading', () => true);
    expect(getReloadBlockMessage()).toBe('アップロード中のため更新しません');
  });
});
