/**
 * ブラウザの戻るで「一番上のモーダルだけ」を閉じるための履歴スタック。
 *
 * 利用元: useBrowserBackDismiss（UnifiedModal の closeOnBrowserBack 経由）
 * 依存: window.history / popstate イベント
 *
 * 仕組み:
 *   - 開いているモーダルを 1 列のスタックで持ち、深さ n のモーダルには `__modalDepth: n` の
 *     履歴エントリを 1 段ずつ対応させる
 *   - popstate では「着地先の深さ」まで上から閉じる。判定材料は着地先の history.state だけで、
 *     React の state は見ない（巻き戻しの popstate が届く頃には state が変わっている。
 *     docs/lessons.md「直リンク時のギャラリーモーダル」）
 *   - Esc / × などで閉じたときの巻き戻し（history.go）は microtask まで遅らせる。同じ commit の中で
 *     別のモーダルが開けば（統合…・StrictMode の再マウント）エントリを使い回して go しない
 *
 * 注意:
 *   - 利用は useBrowserBackDismiss（viewer 系のフック）と UnifiedModal / BottomSheet 経由。
 *     エントリは history.state を spread するため、react-router の idx や useViewerExitGuard の番兵印は引き継がれる
 *   - 閉じた直後に遷移するときは afterModalRewind(() => navigate(...)) で巻き戻しの着地後に遷移する
 *     （遷移先で置き換えてよい所は consumeModalHistoryEntry() + replace でもよい）
 */

interface ModalEntry {
  close: () => void;
}

interface GuardState {
  __modalDepth?: number;
  __modalSession?: string;
}

const newSession = () => Math.random().toString(36).slice(2);

/** ページ読み込みごとの印。リロード前に積んだエントリは深さ 0 とみなす */
let session = newSession();
const stack: ModalEntry[] = [];
/** 自分が積んだと考えている段数（popstate のたびに着地先の値で上書きするキャッシュ） */
let entries = 0;
/** 自分で go した巻き戻しの着地待ち。その popstate ではモーダルを閉じない */
let awaitingOwnTraversal = false;
let flushScheduled = false;
/** afterModalRewind の待ち行列。巻き戻しが着地し、余りの段が無くなったら順に呼ぶ */
let pendingAfterRewind: Array<() => void> = [];
let listening = false;

function depthOf(state: unknown): number {
  const s = state as GuardState | null;
  if (!s || s.__modalSession !== session) return 0;
  return s.__modalDepth ?? 0;
}

function pushUpToStack(): void {
  while (entries < stack.length) {
    entries += 1;
    history.pushState(
      { ...(history.state as object | null), __modalDepth: entries, __modalSession: session },
      ''
    );
  }
}

function goBack(steps: number): void {
  awaitingOwnTraversal = true;
  history.go(-steps);
}

/** 余っているエントリを巻き戻す。今のエントリが自分の一番上でなければ（遷移済み）go しない */
function rewindSurplus(): void {
  const surplus = entries - stack.length;
  if (surplus <= 0) return;
  const current = depthOf(history.state);
  if (current !== entries) {
    entries = current;
    if (entries > stack.length) goBack(entries - stack.length);
    return;
  }
  goBack(surplus);
}

function runPendingIfSettled(): void {
  if (awaitingOwnTraversal || entries > stack.length || pendingAfterRewind.length === 0) return;
  const callbacks = pendingAfterRewind;
  pendingAfterRewind = [];
  callbacks.forEach((fn) => fn());
}

function flush(): void {
  flushScheduled = false;
  if (awaitingOwnTraversal) return;
  rewindSurplus();
  runPendingIfSettled();
}

function scheduleFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(flush);
}

function handlePopState(): void {
  const landed = depthOf(history.state);
  entries = landed;
  if (awaitingOwnTraversal) {
    // 自分の巻き戻しの着地。待っている間に開いた / 閉じたモーダルとの差だけ合わせる
    awaitingOwnTraversal = false;
    if (stack.length > entries) pushUpToStack();
    else rewindSurplus();
    runPendingIfSettled();
    return;
  }
  // ユーザーの戻る / 進む。着地先より上のモーダルを上から閉じる（先にスタックから外すので、
  // 後で届く unregister は何もしない）
  while (stack.length > landed) {
    stack.pop()?.close();
  }
  // 閉じ済みのエントリへ進んだ等で深さが余っていたら戻して合わせる
  rewindSurplus();
  runPendingIfSettled();
}

function ensureListening(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('popstate', handlePopState);
}

/** モーダルが開いたときに呼ぶ。返り値を unregisterModal へ渡す */
export function registerModal(close: () => void): ModalEntry {
  ensureListening();
  const entry: ModalEntry = { close };
  stack.push(entry);
  // 巻き戻しの着地待ちの間は積まない（着地後の handlePopState で合わせる）
  if (!awaitingOwnTraversal) pushUpToStack();
  return entry;
}

/** モーダルが閉じた / アンマウントされたときに呼ぶ。戻るで閉じた後に呼んでもよい */
export function unregisterModal(entry: ModalEntry): void {
  const index = stack.indexOf(entry);
  if (index === -1) return;
  stack.splice(index, 1);
  scheduleFlush();
}

/**
 * 閉じた直後に遷移する直前に呼ぶ。今のエントリが一番上のガードなら 1 段引き取って true を返す
 * （呼び出し側は navigate を replace にしてガードを遷移先で置き換える。巻き戻しの go と遷移が競合しない）
 */
export function consumeModalHistoryEntry(): boolean {
  if (entries === 0 || depthOf(history.state) !== entries) return false;
  entries -= 1;
  return true;
}

/**
 * モーダルを閉じてすぐ遷移する所で、モーダルの段を巻き戻して着地してから fn を呼ぶ
 * （巻き戻すものが無ければ同期で呼ぶ）。consumeModalHistoryEntry + replace と違い、履歴は
 * 「モーダルを開かなかった」のと同じになる（置き換えだと idx が下のページと同じになり、
 * ビューアーの直リンク判定などが狂う）。
 *
 * 呼ぶ場所: 閉じる setState と同じ同期処理の中（まだ登録が残っている＝一番上をここで外す）か、
 * その後（unregister 済みで巻き戻しが予約・進行中＝その着地を待つ）。どちらでもよいが、
 * 閉じ終わって落ち着いた後に下のモーダルが開いたまま呼ぶと、下のモーダルの段を外してしまう
 */
export function afterModalRewind(fn: () => void): void {
  // 巻き戻しの予約も進行もしていない＝閉じるモーダルはまだ登録されている。一番上を外す
  // （後で React の commit から届く unregister は何もしない）
  if (!flushScheduled && !awaitingOwnTraversal) stack.pop();
  pendingAfterRewind.push(fn);
  if (!awaitingOwnTraversal) rewindSurplus();
  runPendingIfSettled();
}

/** afterModalRewind の Promise 版（`await waitForModalRewind()` してから遷移する） */
export function waitForModalRewind(): Promise<void> {
  return new Promise((resolve) => afterModalRewind(resolve));
}

/** テスト専用: モジュールの状態を初期化する。前のテストが積んだエントリは深さ 0 扱いになる */
export function resetModalHistoryStackForTest(): void {
  if (listening) window.removeEventListener('popstate', handlePopState);
  listening = false;
  session = newSession();
  stack.length = 0;
  entries = 0;
  awaitingOwnTraversal = false;
  flushScheduled = false;
  pendingAfterRewind = [];
}

/**
 * テスト専用: 予約中の巻き戻しと進行中の go が落ち着くまで待つ（上限つき）。開いたまま終わった
 * モーダルの巻き戻し（jsdom では非同期の go）の popstate が、次のテストへ漏れて別のモーダルを閉じるのを防ぐ
 */
export async function waitForModalHistoryIdleForTest(timeoutMs = 500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while ((flushScheduled || awaitingOwnTraversal) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
