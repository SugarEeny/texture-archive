import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { waitFor } from '@testing-library/react';
import {
  registerModal,
  unregisterModal,
  consumeModalHistoryEntry,
  afterModalRewind,
  waitForModalRewind,
  resetModalHistoryStackForTest
} from './modalHistoryStack';

const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;

/** 保留中の microtask（巻き戻しの予約）と、jsdom の非同期な履歴移動を流し切る */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// jsdom の history.back() / go() は本物の履歴移動（非同期で popstate）をするので、モックせずに使う。
// 着地先の history.state を自前で偽らずに済み、「巻き戻しの popstate」と「ユーザーの戻る」を
// 実際の履歴の上で区別できているかを確かめられる
describe('modalHistoryStack', () => {
  beforeEach(() => {
    resetModalHistoryStackForTest();
    // jsdom の履歴はファイル内で共有される。前のテストが残した印付きエントリの上で始めないよう、
    // 印の無い土台を 1 段積んでから始める
    history.pushState({}, '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('開くと既存の state を保ったまま印付きの履歴を 1 段積む', () => {
    // react-router の idx が消えると close 後の遷移判定が狂う（useBrowserBackDismiss と同じ理由）
    history.replaceState({ idx: 3 }, '');
    const lengthBefore = history.length;

    registerModal(vi.fn());

    expect(history.length).toBe(lengthBefore + 1);
    expect(history.state).toMatchObject({ idx: 3, __modalDepth: 1 });
  });

  it('ユーザーの戻るで閉じ、余計な巻き戻しをしない', async () => {
    const close = vi.fn();
    registerModal(close);
    const goSpy = vi.spyOn(history, 'go');

    history.back();

    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    await settle();
    expect(goSpy).not.toHaveBeenCalled();
  });

  it('戻るで閉じた後に unregister が届いても何もしない', async () => {
    const close = vi.fn();
    const entry = registerModal(close);
    history.back();
    await waitFor(() => expect(close).toHaveBeenCalled());
    const goSpy = vi.spyOn(history, 'go');

    unregisterModal(entry);
    await settle();

    expect(goSpy).not.toHaveBeenCalled();
  });

  it('× などで閉じると積んだ 1 段を巻き戻し、close は呼ばない', async () => {
    const close = vi.fn();
    const before = history.length;
    const entry = registerModal(close);

    unregisterModal(entry);

    await waitFor(() => expect(depth()).toBe(0));
    expect(close).not.toHaveBeenCalled();
    // 巻き戻しは「戻る」なので length は減らない（進む側に残る）。位置だけ元へ戻ることを見る
    expect(history.length).toBe(before + 1);
  });

  it('2 段重ねで戻ると上だけ閉じ、もう一度戻ると下が閉じる', async () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    registerModal(closeLower);
    registerModal(closeUpper);
    expect(depth()).toBe(2);

    history.back();
    await waitFor(() => expect(closeUpper).toHaveBeenCalledTimes(1));
    await settle();
    expect(closeLower).not.toHaveBeenCalled();

    history.back();
    await waitFor(() => expect(closeLower).toHaveBeenCalledTimes(1));
  });

  it('上を × で閉じても、その巻き戻しで下は閉じない', async () => {
    // 削除確認（上）を閉じたとき編集ダイアログ（下）まで閉じると、削除失敗のエラーを出す場所が消える
    const closeLower = vi.fn();
    registerModal(closeLower);
    const upper = registerModal(vi.fn());

    unregisterModal(upper);
    await waitFor(() => expect(depth()).toBe(1));
    await settle();

    expect(closeLower).not.toHaveBeenCalled();
  });

  it('閉じて同じタスクで別のモーダルを開くと、エントリを使い回して push も go もしない', async () => {
    // 「統合…」は編集を閉じた直後に統合ダイアログを開く。StrictMode の mount→cleanup→mount も同じ形
    const first = registerModal(vi.fn());
    const pushSpy = vi.spyOn(history, 'pushState');
    const goSpy = vi.spyOn(history, 'go');
    const closeSecond = vi.fn();

    unregisterModal(first);
    registerModal(closeSecond);
    await settle();

    expect(pushSpy).not.toHaveBeenCalled();
    expect(goSpy).not.toHaveBeenCalled();
    expect(closeSecond).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
  });

  it('巻き戻しの着地待ちの間に開いたモーダルは、着地後も閉じずに 1 段積み直す', async () => {
    const first = registerModal(vi.fn());
    unregisterModal(first);
    // microtask で go(-1) が出てから、着地（popstate）より前に次を開く
    await Promise.resolve();
    const closeSecond = vi.fn();
    registerModal(closeSecond);

    await settle();

    expect(closeSecond).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
  });

  it('今のエントリが自分のものでなければ（遷移済み）巻き戻さない', async () => {
    const entry = registerModal(vi.fn());
    // react-router の navigate は印の無い state を push する
    history.pushState({ idx: 9 }, '');
    const goSpy = vi.spyOn(history, 'go');

    unregisterModal(entry);
    await settle();

    expect(goSpy).not.toHaveBeenCalled();
  });

  it('閉じ済みのエントリへ戻ってきたら（深さが余ったら）巻き戻して合わせる', async () => {
    // 遷移で置き去りにしたガードへ戻るで着地した場合など。何も開いていないのに深さ 1 に居る
    const entry = registerModal(vi.fn());
    history.pushState({ idx: 9 }, '');
    unregisterModal(entry);
    await settle();

    history.back();

    await waitFor(() => expect(depth()).toBe(0));
  });

  it('リロード前（別 session）のエントリは深さ 0 とみなす', async () => {
    history.pushState({ __modalDepth: 1, __modalSession: 'stale' }, '');
    history.pushState({ idx: 1 }, '');
    const close = vi.fn();
    registerModal(close);

    history.go(-2);

    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it('一度に 2 段戻ると 2 つとも閉じる', async () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    registerModal(closeLower);
    registerModal(closeUpper);

    history.go(-2);

    await waitFor(() => expect(closeLower).toHaveBeenCalledTimes(1));
    expect(closeUpper).toHaveBeenCalledTimes(1);
  });

  describe('consumeModalHistoryEntry', () => {
    it('一番上のガードに居れば true を返し、その後の unregister では巻き戻さない', async () => {
      const entry = registerModal(vi.fn());
      const goSpy = vi.spyOn(history, 'go');

      expect(consumeModalHistoryEntry()).toBe(true);
      unregisterModal(entry);
      await settle();

      expect(goSpy).not.toHaveBeenCalled();
    });

    it('何も開いていなければ false を返す', () => {
      expect(consumeModalHistoryEntry()).toBe(false);
    });
  });

  describe('afterModalRewind', () => {
    it('何も開いていなければ同期で実行する', () => {
      const fn = vi.fn();
      afterModalRewind(fn);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('一番上のモーダルの段を巻き戻し、着地してから 1 回だけ実行する', async () => {
      // 閉じてすぐ遷移する所（バリアント選択 → ビューアー等）。先に遷移すると巻き戻しの go が
      // 遷移先を戻してしまう / 置き換えだと idx が下のページと同じになり直リンク扱いになる
      const entry = registerModal(vi.fn());
      const fn = vi.fn(() => depth());
      const goSpy = vi.spyOn(history, 'go');

      afterModalRewind(fn);
      expect(fn).not.toHaveBeenCalled();

      await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
      // 実行の時点で、もうモーダルの段に居ない
      expect(fn).toHaveReturnedWith(0);

      // React の commit で後から届く unregister は何もしない
      unregisterModal(entry);
      await settle();
      expect(goSpy).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('2 段重なっていれば上だけ外し、下は開いたまま', async () => {
      const closeLower = vi.fn();
      registerModal(closeLower);
      registerModal(vi.fn());
      const fn = vi.fn();

      afterModalRewind(fn);

      await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
      await settle();
      expect(depth()).toBe(1);
      expect(closeLower).not.toHaveBeenCalled();
    });

    it('閉じた後（unregister 済み）に呼んでも、予約中の巻き戻しの着地を待って実行する', async () => {
      // 確認ダイアログを閉じて await の後に遷移する所（編集ページの保存）
      const entry = registerModal(vi.fn());
      unregisterModal(entry);
      const fn = vi.fn(() => depth());

      afterModalRewind(fn);
      expect(fn).not.toHaveBeenCalled();

      await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
      expect(fn).toHaveReturnedWith(0);
    });

    it('今のエントリが自分のものでなければ（遷移済み）同期で実行する', () => {
      registerModal(vi.fn());
      history.pushState({ idx: 9 }, '');
      const goSpy = vi.spyOn(history, 'go');
      const fn = vi.fn();

      afterModalRewind(fn);

      expect(fn).toHaveBeenCalledTimes(1);
      expect(goSpy).not.toHaveBeenCalled();
    });

    it('waitForModalRewind は着地後に解決する', async () => {
      registerModal(vi.fn());
      let resolved = false;
      void waitForModalRewind().then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved).toBe(false);

      await waitFor(() => expect(resolved).toBe(true));
      expect(depth()).toBe(0);
    });
  });
});
