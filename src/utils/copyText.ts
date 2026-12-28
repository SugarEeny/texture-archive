import { copyTextFallback } from './iosShareDownload';

/**
 * 文字列をクリップボードへ写し、成否を返す（投げない）。
 * `navigator.clipboard` は安全なオリジン（HTTPS / localhost）でしか出ないので、LAN の HTTP では
 * 選択 + `execCommand('copy')` の古い方式に落とす。拒まれたとき（権限など）も古い方式を試す。
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 古い方式で再挑戦する
    }
  }
  return copyTextFallback(text);
}
