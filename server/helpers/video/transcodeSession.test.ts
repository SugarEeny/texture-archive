// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';
import type { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { TranscodeSessionManager, type TranscodePlan } from './transcodeSession';

/** ffmpeg の代わり。終了は exit を手で出して再現する */
class FakeProc extends EventEmitter {
  constructor(readonly args: string[]) {
    super();
  }
  kill = vi.fn((signal?: string) => {
    if (signal === 'SIGKILL') this.emit('exit', null, 'SIGKILL');
    return true;
  });
}

let rootDir: string;
let procs: FakeProc[];
let manager: TranscodeSessionManager;

const hwPlan: TranscodePlan = {
  inputPath: '/in/v.mp4',
  videoInputArgs: ['-hwaccel', 'vaapi'],
  videoEncodeArgs: ['-c:v', 'h264_vaapi'],
  audioTrackIndex: 0,
  fallback: { videoInputArgs: [], videoEncodeArgs: ['-c:v', 'libx264'] }
};

const outDirOf = (p: FakeProc) => path.dirname(p.args[p.args.length - 1]);

/** 変換の出来上がりを模して init と seg を書く */
function produce(p: FakeProc, segs: number[]): void {
  const dir = outDirOf(p);
  fs.writeFileSync(path.join(dir, 'init.mp4'), 'init');
  for (const n of segs) fs.writeFileSync(path.join(dir, `seg_${n}.m4s`), `seg${n}`);
}

async function waitUntil(fn: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!fn()) {
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

beforeEach(() => {
  rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'transcode-session-test-'));
  procs = [];
  manager = new TranscodeSessionManager(rootDir, (_cmd, args) => {
    const p = new FakeProc(args);
    procs.push(p);
    return p as unknown as ChildProcess;
  });
});

afterEach(() => {
  manager.shutdown();
  fs.rmSync(rootDir, { recursive: true, force: true });
});

describe('TranscodeSessionManager の CPU へのやり直し', () => {
  it('GPU の変換が異常終了したら、同じ場所で CPU の引数で作り直す', async () => {
    const init = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 1);
    expect(procs[0].args).toContain('h264_vaapi');
    fs.writeFileSync(path.join(outDirOf(procs[0]), 'init.mp4'), 'broken');
    procs[0].emit('exit', 1, null);

    await waitUntil(() => procs.length === 2);
    expect(procs[1].args).toContain('libx264');
    expect(procs[1].args).not.toContain('-hwaccel');
    expect(outDirOf(procs[1])).toBe(outDirOf(procs[0]));
    // GPU の途中の出力は捨ててから作り直す（init の中身が CPU のものになる）
    expect(fs.existsSync(path.join(outDirOf(procs[1]), 'init.mp4'))).toBe(false);
    produce(procs[1], [0, 1]);
    expect((await init).toString()).toBe('init');
  });

  it('一度落ちた key は、次のセッションから最初から CPU で変換する', async () => {
    void manager.getInit('k', hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    procs[0].emit('exit', 1, null);
    await waitUntil(() => procs.length === 2);

    // 大きく先へシークすると新しいセッションになる
    void manager.getSegment('k', 500, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 3);
    expect(procs[2].args).toContain('libx264');
    expect(procs[2].args).not.toContain('h264_vaapi');
  });

  it('CPU でも落ちたら、それ以上はやり直さない', async () => {
    void manager.getInit('k', hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    procs[0].emit('exit', 1, null);
    await waitUntil(() => procs.length === 2);
    procs[1].emit('exit', 1, null);
    await new Promise((r) => setTimeout(r, 30));
    expect(procs).toHaveLength(2);
  });

  it('やり直しの引数が無い計画（CPU の変換）は、落ちてもやり直さない', async () => {
    void manager.getInit('k', { ...hwPlan, fallback: undefined }).catch(() => {});
    await waitUntil(() => procs.length === 1);
    procs[0].emit('exit', 1, null);
    await new Promise((r) => setTimeout(r, 30));
    expect(procs).toHaveLength(1);
  });

  it('こちらが止めた（シークでの作り直し）ときはやり直さない', async () => {
    void manager.getInit('k', hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    void manager.getSegment('k', 500, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 2);
    expect(procs[0].kill).toHaveBeenCalledWith('SIGKILL');
    // 2 本目は GPU のまま（落ちたとは扱わない）
    expect(procs[1].args).toContain('h264_vaapi');
  });

  it('正常終了（最後まで変換した）ではやり直さない', async () => {
    void manager.getInit('k', hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    procs[0].emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 30));
    expect(procs).toHaveLength(1);
  });
});

describe('TranscodeSessionManager の初期化セグメント', () => {
  /** -ss の後ろの値（開始秒）。0 から作るなら -ss は付かない */
  const startSecOf = (p: FakeProc) => {
    const i = p.args.indexOf('-ss');
    return i < 0 ? 0 : Number(p.args[i + 1]);
  };

  it('セッションが無ければ 0 から作り、その init を返す', async () => {
    const init = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 1);
    expect(startSecOf(procs[0])).toBe(0);
    produce(procs[0], [0]);
    expect((await init).toString()).toBe('init');
  });

  // 画質の切り替え後、プレイヤーは再生位置のセグメントと init.mp4 をほぼ同時に頼む。
  // init のために 0 から作り直すと、先に頼んだセグメントの作業場所が消えて返らなくなる。
  // 途中から作った init は冒頭の空白（edit list）が違うので、それも使えない
  it('途中から作っているセッションは止めず、init だけを別に 0 から作る', async () => {
    const seg = manager.getSegment('k', 19, hwPlan);
    await waitUntil(() => procs.length === 1);
    const init = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 2);
    expect(startSecOf(procs[1])).toBe(0);
    expect(outDirOf(procs[1])).not.toBe(outDirOf(procs[0]));
    expect(procs[0].kill).not.toHaveBeenCalledWith('SIGKILL');

    fs.writeFileSync(path.join(outDirOf(procs[0]), 'init.mp4'), 'init-from-19');
    produce(procs[1], [0]);
    expect((await init).toString()).toBe('init');
    // init を作り終えたら、そのための変換は止めて片付ける
    expect(procs[1].kill).toHaveBeenCalledWith('SIGKILL');
    await waitUntil(() => !fs.existsSync(outDirOf(procs[1])));

    produce(procs[0], [19, 20]);
    expect((await seg).toString()).toBe('seg19');
  });

  it('一度作った init は控えて使い回す（変換を起こさない）', async () => {
    const first = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 1);
    produce(procs[0], [0]);
    await first;

    void manager.getSegment('k', 500, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 2);
    expect((await manager.getInit('k', hwPlan)).toString()).toBe('init');
    expect(procs).toHaveLength(2);
  });

  it('同時に頼まれても、init を作る変換は 1 本だけ', async () => {
    void manager.getSegment('k', 19, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    const a = manager.getInit('k', hwPlan);
    const b = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 2);
    produce(procs[1], [0]);
    expect((await a).toString()).toBe('init');
    expect((await b).toString()).toBe('init');
    expect(procs).toHaveLength(2);
  });

  it('init を作る変換が途中で落ちたら、待たせ続けずに失敗を返す', async () => {
    void manager.getSegment('k', 19, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    const init = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 2);
    procs[1].emit('exit', 1, null);
    await expect(init).rejects.toMatchObject({ status: 502 });
  });

  it('init を作っている間の作業フォルダは、使用中として数える', async () => {
    void manager.getSegment('k', 19, hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    void manager.getInit('k', hwPlan).catch(() => {});
    await waitUntil(() => procs.length === 2);
    expect(manager.listActiveDirs().has(path.basename(outDirOf(procs[1])))).toBe(true);
  });

  it('GPU から CPU へやり直したら、控えた init は捨てる', async () => {
    const first = manager.getInit('k', hwPlan);
    await waitUntil(() => procs.length === 1);
    produce(procs[0], [0]);
    await first;
    procs[0].emit('exit', 1, null);
    await waitUntil(() => procs.length === 2);

    const again = manager.getInit('k', hwPlan);
    await new Promise((r) => setTimeout(r, 30));
    fs.writeFileSync(path.join(outDirOf(procs[1]), 'init.mp4'), 'cpu-init');
    fs.writeFileSync(path.join(outDirOf(procs[1]), 'seg_0.m4s'), 'seg0');
    expect((await again).toString()).toBe('cpu-init');
  });
});

describe('TranscodeSessionManager の待ち', () => {
  const plan: TranscodePlan = { ...hwPlan, fallback: undefined };

  // セッションは 2 つまで。3 つ目の key が来ると一番古いものが止められ作業場所が消える。
  // そこで待っていた要求は、消えた場所を 30 秒待ち続けていた（ネイティブ HLS はやり直さない）
  it('待っている間にセッションが止められたら、作り直して待ち直す', async () => {
    const seg = manager.getSegment('a', 5, plan);
    await waitUntil(() => procs.length === 1);
    // 後ろ向きのシークや上限での作り直しと同じく、作業場所が消えた状態を作る
    (manager as unknown as { kill(k: string): void }).kill('a');
    await waitUntil(() => procs.length === 2);
    expect(outDirOf(procs[1])).not.toBe(outDirOf(procs[0]));
    produce(procs[1], [5, 6]);
    expect((await seg).toString()).toBe('seg5');
  });

  it('待たれているセッションは、待たれていないものより後に止める', async () => {
    void manager.getSegment('b', 0, plan).catch(() => {});
    await waitUntil(() => procs.length === 1);
    produce(procs[0], [0, 1]); // b は返し終わり、もう誰も待っていない
    await new Promise((r) => setTimeout(r, 200));
    const seg = manager.getSegment('a', 5, plan); // a はまだ出来ていないので待たれ続ける
    await waitUntil(() => procs.length === 2);
    await new Promise((r) => setTimeout(r, 200));
    // b を a の要求より後に使ったことにする。待っている間に a が「使った」と数え直されて
    // いなければ、一番古いのは a になり、待たれている a が止められてしまう
    (manager as unknown as { sessions: Map<string, { lastAccess: number }> }).sessions.get(
      'b'
    )!.lastAccess = Date.now() - 100;
    void manager.getSegment('c', 0, plan).catch(() => {});
    await waitUntil(() => procs.length === 3);
    expect(procs[1].kill).not.toHaveBeenCalledWith('SIGKILL');
    expect(procs[0].kill).toHaveBeenCalledWith('SIGKILL');
    produce(procs[1], [5, 6]);
    expect((await seg).toString()).toBe('seg5');
  });

  it('要求が取り消されたら待つのをやめ、作り直しもしない', async () => {
    const ac = new AbortController();
    const seg = manager.getSegment('a', 5, plan, ac.signal);
    await waitUntil(() => procs.length === 1);
    ac.abort();
    await expect(seg).rejects.toMatchObject({ status: 499 });
    (manager as unknown as { kill(k: string): void }).kill('a');
    await new Promise((r) => setTimeout(r, 200));
    expect(procs).toHaveLength(1);
  });
});
