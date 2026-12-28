interface Props {
  percent: number;
  muted: boolean;
  visible: boolean;
}

/** 音量変更時に画面中央へ一瞬表示するフィードバックバッジ。 */
export function VideoVolumeOverlay({ percent, muted, visible }: Props) {
  const vis = visible ? 'opacity-100 scale-100' : 'opacity-0 scale-90 pointer-events-none';
  return (
    <div className='pointer-events-none absolute inset-0 z-[65] flex items-center justify-center'>
      <div
        className={`rounded-lg bg-on-art-scrim px-4 py-2 text-2xl font-bold text-on-art-fg drop-shadow-lg transition-all duration-200 ${vis}`}
      >
        {muted ? 'ミュート' : `${percent}%`}
      </div>
    </div>
  );
}
