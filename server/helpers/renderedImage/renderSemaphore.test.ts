import { describe, it, expect, beforeEach } from 'vitest';
import { withRenderSemaphore, resetRenderSemaphoreForTest } from './renderSemaphore';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createDeferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  resetRenderSemaphoreForTest();
});

describe('withRenderSemaphore', () => {
  it('同時実行数を 1 に制限する', async () => {
    let running = 0;
    let peak = 0;
    const task = async () => {
      running++;
      peak = Math.max(peak, running);
      await sleep(10);
      running--;
    };

    await Promise.all([
      withRenderSemaphore(task),
      withRenderSemaphore(task),
      withRenderSemaphore(task)
    ]);

    expect(peak).toBe(1);
  });

  it('待っている間に中断すると列から外れて AbortError になり、後続が繰り上がる', async () => {
    const order: string[] = [];
    const a = createDeferred<void>();

    const pA = withRenderSemaphore(async () => {
      order.push('A-start');
      await a.promise;
      order.push('A-end');
    });

    const controllerB = new AbortController();
    const pB = withRenderSemaphore(
      async () => {
        order.push('B-run');
      },
      { signal: controllerB.signal }
    );

    const pC = withRenderSemaphore(async () => {
      order.push('C-run');
    });

    controllerB.abort();

    await expect(pB).rejects.toMatchObject({ name: 'AbortError' });

    a.resolve();
    await pA;
    await pC;

    expect(order).toEqual(['A-start', 'A-end', 'C-run']);
  });

  it('実行中の中断は仕事を止めない（fn は最後まで走り結果を返す）', async () => {
    const controller = new AbortController();
    let ranToCompletion = false;

    const p = withRenderSemaphore(
      async () => {
        // すでにスロットを獲得した後（実行中）に abort する
        controller.abort();
        await sleep(5);
        ranToCompletion = true;
        return 'done';
      },
      { signal: controller.signal }
    );

    await expect(p).resolves.toBe('done');
    expect(ranToCompletion).toBe(true);
  });

  it('すでに abort 済みの signal を渡すと、fn を呼ばず即座に reject する', async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;

    await expect(
      withRenderSemaphore(
        async () => {
          called = true;
        },
        { signal: controller.signal }
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(called).toBe(false);
  });

  it('例外でもスロットが解放される', async () => {
    await expect(
      withRenderSemaphore(async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');

    // スロットが解放されていなければ、次の呼び出しは永遠にブロックされる
    await expect(withRenderSemaphore(async () => 'ok')).resolves.toBe('ok');
  });
});
