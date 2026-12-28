// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { createBackgroundTasksRouter } from './backgroundTasks';
import { errorHandler } from '../middleware/errorHandler';
import { stubAuth } from '../test/stubAuth';

/**
 * レジストリはプロセス内の状態なので DB は要らない（numbered DB を消費しない）。
 * テストごとに new して隔離する。
 */
let registry: BackgroundTaskRegistry;

function makeApp(role = 'admin'): express.Application {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createBackgroundTasksRouter(registry));
  app.use(errorHandler);
  return app;
}

/** 終わらないタスク。テストが自分で終わらせる */
function startForever(id = 'demo'): (summary: string) => void {
  let finish!: (summary: string) => void;
  registry.start({ id, label: 'デモ' }, () => new Promise<string>((r) => (finish = r)));
  return finish;
}

const flush = (): Promise<void> => new Promise((r) => setImmediate(r));

beforeEach(() => {
  registry = new BackgroundTaskRegistry();
});

describe('GET /api/background-tasks', () => {
  it('走行中のタスクを返す', async () => {
    startForever();
    const res = await request(makeApp()).get('/api/background-tasks');

    expect(res.status).toBe(200);
    expect(res.body.tasks).toHaveLength(1);
    expect(res.body.tasks[0]).toMatchObject({ id: 'demo', label: 'デモ', status: 'running' });
  });

  it('タスクが無ければ空配列を返す', async () => {
    const res = await request(makeApp()).get('/api/background-tasks');
    expect(res.status).toBe(200);
    expect(res.body.tasks).toEqual([]);
  });

  // GET は writeGuard が素通しするので、ここで塞げていないと閲覧専用ユーザーに
  // サーバー全体の保守作業の進捗が見えてしまう
  it('admin でなければ GET も 403', async () => {
    startForever();
    const res = await request(makeApp('user')).get('/api/background-tasks');
    expect(res.status).toBe(403);
  });
});

describe('POST /api/background-tasks/:id/cancel', () => {
  it('中断を要求できる（即座には止まらない）', async () => {
    const finish = startForever();
    const res = await request(makeApp()).post('/api/background-tasks/demo/cancel');

    expect(res.status).toBe(200);
    // 進行中の 1 件を終えてから降りるので、この時点ではまだ running
    expect(res.body.task.status).toBe('running');

    finish('中断しました');
    await flush();
    expect(registry.get('demo')?.status).toBe('canceled');
  });

  it('走っていない種類なら 404', async () => {
    const res = await request(makeApp()).post('/api/background-tasks/demo/cancel');
    expect(res.status).toBe(404);
  });

  it('admin でなければ 403', async () => {
    startForever();
    const res = await request(makeApp('user')).post('/api/background-tasks/demo/cancel');
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/background-tasks/:id', () => {
  it('終わったタスクを破棄できる', async () => {
    const finish = startForever();
    finish('完了');
    await flush();

    const res = await request(makeApp()).delete('/api/background-tasks/demo');
    expect(res.status).toBe(204);
    expect(registry.list()).toHaveLength(0);
  });

  // 消せてしまうと、進捗の見えない処理が裏で走り続けることになる
  it('走行中は破棄できず 409', async () => {
    startForever();
    const res = await request(makeApp()).delete('/api/background-tasks/demo');

    expect(res.status).toBe(409);
    expect(registry.list()).toHaveLength(1);
  });

  it('存在しなければ 404', async () => {
    const res = await request(makeApp()).delete('/api/background-tasks/demo');
    expect(res.status).toBe(404);
  });
});

describe('種類キーの検証', () => {
  it('形式の合わない種類キーは 400 で弾く', async () => {
    const res = await request(makeApp()).delete('/api/background-tasks/..%2Fetc');
    expect(res.status).toBe(400);
  });
});
