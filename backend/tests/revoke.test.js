import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp, setupDatabase } from './fixture.js';
import RefreshToken from '../model/refreshTokenModel.js';
import User from '../model/userModel.js';

setupDatabase();
const app = createApp();
const password = 'old-password';
const email = 'shopper@example.test';

async function signIn(address = email, register = true) {
  const res = await request(app).post(register ? '/api/users' : '/api/users/auth')
    .send({ name: 'Shopper', email: address, password }).expect(register ? 201 : 200);
  const cookies = res.headers['set-cookie'].map(header => header.split(';')[0]);
  return {
    id: res.body._id,
    access: cookies.find(c => c.startsWith('jwt=')),
    refresh: cookies.find(c => c.startsWith('refreshToken=')),
  };
}

const refresh = session => request(app).post('/api/users/refresh').set('Cookie', session.refresh);
const logout = session => request(app).post('/api/users/logout').set('Cookie', session.refresh);
const change = (session, cookie = session.refresh) =>
  request(app).put('/api/users/profile').set('Cookie', [session.access, cookie].filter(Boolean))
    .send({ password: 'new-password' });

test('logout without JWT clears both cookies and revokes only this session, even on retry', async () => {
  const current = await signIn();
  const other = await signIn(email, false);
  for (const call of [logout(current), logout(current), request(app).post('/api/users/logout')]) {
    const res = await call.expect(200);
    assert.equal(res.body.message, 'Logged out successfully');
    for (const [name, path] of [['jwt', '/'], ['refreshToken', '/api/users']]) {
      const header = res.headers['set-cookie'].find(c => c.startsWith(name + '=;'));
      assert.ok(header);
      const flags = header.split('; ');
      assert.ok(flags.includes('Path=' + path));
      assert.ok(flags.includes('HttpOnly') && flags.includes('SameSite=Strict'));
      assert.equal(flags.includes('Secure'), process.env.NODE_ENV !== 'development');
      assert.ok(Date.parse(flags.find(f => f.startsWith('Expires=')).slice(8)) < Date.now());
    }
  }
  await refresh(current).expect(401);
  await refresh(other).expect(204);
});

test('failed logout leaves cookies and session available for retry', async t => {
  const current = await signIn();
  const mock = t.mock.method(RefreshToken, 'deleteOne', () => { throw new Error('DB unavailable'); });
  const res = await logout(current).expect(500);
  assert.equal(res.headers['set-cookie'], undefined);
  await refresh(current).expect(204);
  mock.mock.restore();
  await logout(current).expect(200);
  await refresh(current).expect(401);
});

test('only the current matching session survives a password change for this user', async () => {
  const current = await signIn();
  const other = await signIn(email, false);
  const unrelated = await signIn('another@example.test');
  await change(current).expect(200);
  assert.ok(await (await User.findById(current.id)).matchPassword('new-password'));
  await refresh(current).expect(204);
  const denied = await refresh(other).expect(401);
  assert.equal(denied.body.code, 'REFRESH_TOKEN_INVALID');
  await refresh(unrelated).expect(204);
  await change(other).expect(401);
  await refresh(current).expect(204);
});

test('missing, swapped, expired and revoked cookies cannot change the password or revoke sessions', async () => {
  const current = await signIn();
  const other = await signIn(email, false);
  const unrelated = await signIn('another@example.test');
  const original = (await User.findById(current.id)).password;
  async function reject(cookie) {
    const before = await RefreshToken.find().lean();
    const res = await change(current, cookie).expect(401);
    assert.equal(res.body.code, 'REFRESH_TOKEN_INVALID');
    assert.equal((await User.findById(current.id)).password, original);
    assert.deepEqual(await RefreshToken.find().lean(), before);
  }
  await reject(null);
  await reject(other.refresh);
  await reject(unrelated.refresh);
  const row = await RefreshToken.findOne({ userId: current.id }).sort({ _id: 1 });
  await RefreshToken.updateOne({ _id: row._id }, { expiresAt: new Date(0) });
  await reject(current.refresh);
  await RefreshToken.deleteOne({ _id: row._id });
  await reject(current.refresh);
});

test('revocation failure blocks the password change', async t => {
  const current = await signIn();
  const other = await signIn(email, false);
  t.mock.method(RefreshToken, 'deleteMany', () => { throw new Error('DB unavailable'); });
  await change(current).expect(500);
  assert.ok(await (await User.findById(current.id)).matchPassword(password));
  await refresh(other).expect(204);
});

test('ordinary profile edits preserve the password hash and both sessions', async () => {
  const current = await signIn();
  const other = await signIn(email, false);
  const original = (await User.findById(current.id)).password;
  await request(app).put('/api/users/profile').set('Cookie', current.access)
    .send({ name: 'Updated', password: '' }).expect(200);
  const user = await User.findById(current.id);
  assert.equal(user.name, 'Updated');
  assert.equal(user.password, original);
  await refresh(current).expect(204);
  await refresh(other).expect(204);
});

test('admin deletion removes only the target sessions and preserves the admin guard', async () => {
  const admin = await signIn('admin@example.test');
  await User.updateOne({ _id: admin.id }, { isAdmin: true });
  const target = await signIn();
  await signIn(email, false);
  const remove = id => request(app).delete('/api/users/' + id).set('Cookie', admin.access);
  await remove(admin.id).expect(400);
  await remove(target.id).expect(200);
  assert.equal(await User.exists({ _id: target.id }), null);
  assert.equal(await RefreshToken.countDocuments({ userId: target.id }), 0);
  await refresh(admin).expect(204);
});
