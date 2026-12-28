// @vitest-environment node
/**
 * resetUserPassword のテスト。user / session を無条件 deleteMany するため専用 numbered DB（test257）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { hashPassword, verifyPassword } from '../auth';
import { resetUserPassword } from './resetPassword';

const db = createTestDb('test257.db');

const mkSession = (userId: string, id: string) =>
  db.session.create({ data: { id, userId, expiresAt: new Date(Date.now() + 86_400_000) } });

beforeEach(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('resetUserPassword', () => {
  it('既存ユーザーのパスワードを更新する', async () => {
    await db.user.create({
      data: { username: 'admin', passwordHash: await hashPassword('oldpassword'), role: 'admin' }
    });
    await resetUserPassword(db, { username: 'admin', password: 'newpassword' });
    const u = await db.user.findUniqueOrThrow({ where: { username: 'admin' } });
    expect(await verifyPassword('newpassword', u.passwordHash)).toBe(true);
    expect(await verifyPassword('oldpassword', u.passwordHash)).toBe(false);
  });

  it('無効化を解除する', async () => {
    await db.user.create({
      data: { username: 'bob', passwordHash: 'x', role: 'user', disabledAt: new Date() }
    });
    await resetUserPassword(db, { username: 'bob', password: 'newpassword' });
    const u = await db.user.findUniqueOrThrow({ where: { username: 'bob' } });
    expect(u.disabledAt).toBeNull();
    expect(u.role).toBe('user');
  });

  it('未存在なら admin で作る', async () => {
    await resetUserPassword(db, { username: 'root', password: 'newpassword' });
    const u = await db.user.findUniqueOrThrow({ where: { username: 'root' } });
    expect(u.role).toBe('admin');
    expect(await verifyPassword('newpassword', u.passwordHash)).toBe(true);
  });

  it('そのユーザーのセッションだけ全削除する', async () => {
    const a = await db.user.create({ data: { username: 'a', passwordHash: 'x', role: 'admin' } });
    const b = await db.user.create({ data: { username: 'b', passwordHash: 'x', role: 'user' } });
    await mkSession(a.id, 's-a1');
    await mkSession(a.id, 's-a2');
    await mkSession(b.id, 's-b1');
    await resetUserPassword(db, { username: 'a', password: 'newpassword' });
    expect(await db.session.count({ where: { userId: a.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: b.id } })).toBe(1);
  });

  it('短いパスワードは拒否する', async () => {
    await expect(resetUserPassword(db, { username: 'a', password: 'short' })).rejects.toThrow(
      '8文字以上'
    );
    expect(await db.user.count()).toBe(0);
  });
});
