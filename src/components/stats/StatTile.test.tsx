import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { StatTile } from './StatTile';

describe('StatTile', () => {
  it('ラベルと数値を出す', () => {
    render(<StatTile label='総閲覧時間' value='4日4時間' />);

    expect(screen.getByText('総閲覧時間')).toBeInTheDocument();
    expect(screen.getByText('4日4時間')).toBeInTheDocument();
  });

  it('補足があれば添える', () => {
    render(<StatTile label='総閲覧時間' value='4日4時間' hint='1,204 セッション' />);

    expect(screen.getByText('1,204 セッション')).toBeInTheDocument();
  });

  it('補足が無ければ要素ごと出さない', () => {
    const { container } = render(<StatTile label='総閲覧時間' value='4日4時間' />);

    expect(container.querySelectorAll('p')).toHaveLength(0);
  });

  // 桁が変わっても数字の横位置が動かないようにする（タイルを並べたときに揃わなくなる）
  it('数値は等幅数字で出す', () => {
    render(<StatTile label='総閲覧時間' value='4日4時間' />);

    expect(screen.getByText('4日4時間').className).toContain('tabular-nums');
  });

  it('アイコンを渡せる', () => {
    const { container } = render(<StatTile label='総閲覧時間' value='4日4時間' icon={Clock} />);

    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  // 整形は呼び出し側（statsFormat）の責務。ここで数値を受けて勝手に丸めない
  it('value は文字列だけを受け取る', () => {
    render(<StatTile label='閲覧作品数' value='1,234' />);

    expect(screen.getByText('1,234')).toBeInTheDocument();
  });
});
