import type { DashboardBody } from '../../types/dashboard';
import { flattenForNarrow } from '../../utils/dashboardLayout';
import { WidgetFrame } from './WidgetFrame';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * 狭幅（スマホ）向けの1列展開。2次元配置はそのまま出しても実用にならないので、
 * グループ順 → グループ内のウィジェット順に縦へ積み直す。
 *
 * 高さはグリッド行数から推定せず、ウィジェットの縦横比（h / w）をそのまま維持した
 * アスペクト比で与える。行高は端末幅で変わるため px を持ち込むと必ずずれる。
 */
export function DashboardNarrowList({ body }: { body: DashboardBody }) {
  const groups = flattenForNarrow(body);

  if (groups.length === 0) return null;

  return (
    <div className='flex flex-col gap-4 py-2'>
      {groups.map(({ group, widgets }) => (
        <section key={group.id} className='flex flex-col gap-2'>
          {group.title && (
            <h2 className='px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase'>
              {group.title}
            </h2>
          )}
          {widgets.map((widget) => (
            <div
              key={widget.id}
              style={{ aspectRatio: `${widget.layout.w} / ${widget.layout.h}` }}
              className='min-h-24'
            >
              <WidgetFrame box={widget.style}>
                <WidgetRenderer widget={widget} />
              </WidgetFrame>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
