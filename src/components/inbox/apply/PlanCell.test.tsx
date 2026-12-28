import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { PlanCell } from './PlanCell';
import type { PlanChange } from '../../../services/api/inboxApplyApi';

describe('PlanCell - 日付と日時', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('日時が添えられていたら端末の TZ で「YYYY/MM/DD HH:mm」を出す', () => {
    vi.stubEnv('TZ', 'Asia/Tokyo');
    const change: PlanChange = {
      key: 'releaseDate',
      value: '2026-02-01',
      replaces: true,
      before: '2026-01-01',
      releasedAt: '2026-02-01T14:52:00.000Z',
      beforeReleasedAt: '2026-01-01T03:00:00.000Z'
    };
    const { container } = render(<PlanCell change={change} />);
    expect(container.querySelector('.line-through')).toHaveTextContent('2026/01/01 12:00');
    expect(container).toHaveTextContent('2026/02/01 23:52');
  });

  it('日時が無ければ日付だけ', () => {
    const change: PlanChange = { key: 'releaseDate', value: '2026-02-01', replaces: false };
    const { container } = render(<PlanCell change={change} />);
    expect(container).toHaveTextContent('2026/02/01');
    expect(container).not.toHaveTextContent(':');
  });
});

describe('PlanCell', () => {
  it('空欄を埋める変更（replaces=false）はそのまま値を出す。警告の枠は付かない', () => {
    const change: PlanChange = { key: 'series', value: '新シリーズ', replaces: false };
    const { container } = render(<PlanCell change={change} />);
    expect(container).toHaveTextContent('新シリーズ');
    expect(container.querySelector('.border-warning')).not.toBeInTheDocument();
  });

  it('replaces のときは警告の枠を付け、取り消し線付きの旧値 → 新値を出す', () => {
    const change: PlanChange = {
      key: 'publisher',
      value: '新パブリッシャー',
      replaces: true,
      before: '旧パブリッシャー'
    };
    const { container } = render(<PlanCell change={change} />);
    expect(container.querySelector('.border-warning')).toBeInTheDocument();
    expect(container.querySelector('.line-through')).toHaveTextContent('旧パブリッシャー');
    expect(container).toHaveTextContent('新パブリッシャー');
  });

  it('タグ・クレジットなど件数のみの変更は value がそのまま「+3」等で出る', () => {
    const change: PlanChange = { key: 'tags', value: '+3', replaces: false };
    const { container } = render(<PlanCell change={change} />);
    expect(container).toHaveTextContent('+3');
  });
});
