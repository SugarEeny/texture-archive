export type MainArticleView = 'info' | 'body';

const SEGMENTS: { view: MainArticleView; label: string }[] = [
  { view: 'info', label: '情報' },
  { view: 'body', label: '本文' }
];

/**
 * 本体が記事のときの右パネルの最上部（案 B-a）。「情報」（作品の基本情報とファイル）と
 * 「本文」（エディタと挿入元）を切り替える。左の列とも連動する。
 * 本文に未保存の変更があり「情報」を見ているときは、「本文」に点を付ける
 */
export function MainArticleSegment({
  view,
  onChange,
  bodyUnsaved
}: {
  view: MainArticleView;
  onChange: (view: MainArticleView) => void;
  bodyUnsaved: boolean;
}) {
  return (
    <div
      role='tablist'
      aria-label='本体の記事'
      className='flex gap-1 px-6 pt-2 @max-[700px]/shell:px-4 @max-[700px]/shell:pt-1.5'
    >
      {SEGMENTS.map(({ view: v, label }) => {
        const on = v === view;
        return (
          <button
            key={v}
            type='button'
            role='tab'
            aria-selected={on}
            onClick={() => onChange(v)}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
              on ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent'
            }`}
          >
            {label}
            {v === 'body' && bodyUnsaved && view === 'info' && (
              <span
                role='img'
                aria-label='未保存の変更あり'
                className='size-1.5 rounded-full bg-warning'
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
