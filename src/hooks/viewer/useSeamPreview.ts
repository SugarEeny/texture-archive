/**
 * 責務: 区間リピートの「継ぎ目の試聴」音声（GET /contents/:id/loop-seam の WAV）を 1 回だけ鳴らす
 * 利用元: LoopSeamPreview（区間の詳細調整モーダルのフッター）
 * 依存: なし（主の再生を止める処理は onBeforePlay で呼び出し側から受ける）
 * 注意:
 *   - iOS 対策: play() はクリックの処理の中で同期的に new Audio(url) を作り play() する。
 *     非同期の後に src を貼ると自動再生として弾かれる（docs/lessons.md）
 *   - 終わったら playing=false。主の再生は止めたまま再開しない
 *   - url が変わった（下書きの a/b が動いた）時・アンマウント時（モーダルを閉じた時）は止める。
 *     playing は「鳴らしている url と今の url が一致」から導く（url が元に戻っても誤って true にならないよう cleanup で null へ戻す）
 *   - 再生中にもう一度 play() を呼ぶと停止になる（トグル）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { logger } from '../../utils/logger';

function release(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.pause();
  audio.removeAttribute('src');
}

export function useSeamPreview(url: string, onBeforePlay?: () => void) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const playing = playingUrl === url;

  const stop = useCallback(() => {
    release(audioRef.current);
    audioRef.current = null;
    setPlayingUrl(null);
  }, []);

  const play = () => {
    if (playing) {
      stop();
      return;
    }
    onBeforePlay?.();
    release(audioRef.current);
    const audio = new Audio(url);
    audioRef.current = audio;
    const finish = () => {
      if (audioRef.current !== audio) return;
      audioRef.current = null;
      setPlayingUrl(null);
    };
    audio.onended = finish;
    audio.onerror = finish;
    setPlayingUrl(url);
    audio.play().catch((e: unknown) => {
      logger.warn('seamPreview', '継ぎ目の試聴を再生できませんでした', { err: String(e) });
      finish();
    });
  };

  // url が変わる・アンマウントで止める（state は playing の導出で自然に false になる）
  useEffect(
    () => () => {
      release(audioRef.current);
      audioRef.current = null;
      setPlayingUrl(null);
    },
    [url]
  );

  return { playing, play, stop };
}
