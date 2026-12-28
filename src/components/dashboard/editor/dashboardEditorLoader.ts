/**
 * 編集ドロワー一式を必要になるまで読み込まない。中身は入力欄・作品選択ダイアログ・
 * レイヤーパネル（@dnd-kit 一式）まで抱えていて重く、**閲覧しかしない人には一切要らない**
 * （他人の公開ダッシュボードでは編集モードに入れないので、そもそも到達しない）。
 *
 * 編集ボタンの hover / pointerdown で先読みしておき、実際に押したときには揃っている状態にする。
 * `controlSectionsLoader` と同じ形（前例に揃えてある）。
 */
let promise: Promise<typeof import('./DashboardEditorDrawer')> | null = null;

export function loadDashboardEditor(): Promise<typeof import('./DashboardEditorDrawer')> {
  if (!promise) {
    promise = import('./DashboardEditorDrawer');
  }
  return promise;
}

export function prefetchDashboardEditor(): void {
  void loadDashboardEditor();
}
