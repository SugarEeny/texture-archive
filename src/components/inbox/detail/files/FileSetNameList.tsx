import { useState } from 'react';

/** 畳んだ状態で見せる件数 */
export const FILE_SET_NAME_LIST_LIMIT = 5;

interface Props {
  /** 元の名前の一覧（`originalName ?? name`） */
  names: string[];
  /** 数え方（`COLLECTED_FILE_KIND_LABELS` の unit。本 / 件） */
  unit: string;
}

/**
 * 作品ファイルの名前の一覧（音声・動画・その他）。5 件まで見せ、残りは「ほか N 本を表示」で
 * 開く（もう一度押すと畳む）。0 件なら何も出さない
 */
export function FileSetNameList({ names, unit }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (names.length === 0) return null;

  const rest = names.length - FILE_SET_NAME_LIST_LIMIT;
  const shown = expanded ? names : names.slice(0, FILE_SET_NAME_LIST_LIMIT);

  return (
    <div className='flex flex-col gap-1'>
      <ul className='flex flex-col gap-0.5'>
        {shown.map((name, i) => (
          <li key={`${i}:${name}`} className='truncate text-xs text-muted-foreground' title={name}>
            {name}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button
          type='button'
          onClick={() => setExpanded((v) => !v)}
          className='self-start text-xs font-medium text-primary hover:underline'
        >
          {expanded ? '折りたたむ' : `ほか ${rest} ${unit}を表示`}
        </button>
      )}
    </div>
  );
}
