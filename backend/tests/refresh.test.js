import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp, setupDatabase } from './fixture.js';
import RefreshToken from '../model/refreshTokenModel.js';
import User from '../model/userModel.js';

setupDatabase();
const app = createApp();
const credentials = { name: 'Shopper', email: 'shopper@example.test', password: 'test-password' };

async function register() {
  const res = await request(app).post('/api/users').send(credentials).expect(201);
  const cookies = res.headers['set-cookie'].map(header => header.split(';')[0]);
  return {
    access: cookies.find(c => c.startsWith('jwt=')),
    refresh: cookies.find(c => c.startsWith('refreshToken=')),
    session: await RefreshToken.findOne({ userId: res.body._id }).lean(),
  };
}

function renew(cookie) {
  const call = request(app).post('/api/users/refresh');
  return cookie ? call.set('Cookie', cookie) : call;
}

function profile(cookie) {
  const call = request(app).get('/api/users/profile');
  return cookie ? call.set('Cookie', cookie) : call;
}

async function expectError(call, code, status = 401) {
  const res = await call.expect(status);
  assert.equal(res.body.code, code);
  assert.ok(res.body.message);
  assert.equal(res.headers['set-cookie'], undefined);
}

async function renewedClaims(refresh) {
  const res = await renew(refresh).expect(204);
  assert.equal(res.text, '');
  assert.equal(res.headers['set-cookie'].length, 1);
  const [header] = res.headers['set-cookie'];
  assert.match(header, /^jwt=/);
  const cookie = header.split(';')[0];
  const claims = jwt.verify(cookie.slice(4), process.env.JWT_SECRET);
  assert.ok(header.includes('Max-Age=' + (claims.exp - claims.iat) + ';'));
  await profile(cookie).expect(200);
  return claims;
}

test('refresh works twice without an access JWT and preserves the session', async () => {
  const { refresh, session } = await register();
  for (let i = 0; i < 2; i++) {
    const claims = await renewedClaims(refresh);
    assert.equal(claims.sid, String(session._id));
    assert.equal(claims.userId, String(session.userId));
    assert.equal(claims.exp - claims.iat, 900);
  }
  assert.deepEqual(await RefreshToken.find().lean(), [session]);
});

test('refresh near expiry issues only a capped access cookie', async () => {
  const { refresh, session } = await register();
  const deadline = new Date(Date.now() + 60000);
  await RefreshToken.updateOne({ _id: session._id }, { expiresAt: deadline });
  const claims = await renewedClaims(refresh);
  assert.equal(claims.exp, Math.floor(deadline.getTime() / 1000));
});

test('missing, malformed, unknown and expired refresh cookies are rejected', async () => {
  for (const cookie of [null, 'refreshToken=bad', 'refreshToken=' + 'A'.repeat(43)]) {
    await expectError(renew(cookie), 'REFRESH_TOKEN_INVALID');
  }
  const { refresh, session } = await register();
  await RefreshToken.updateOne({ _id: session._id }, { expiresAt: new Date(Date.now() - 1000) });
  await expectError(renew(refresh), 'REFRESH_TOKEN_INVALID');
});

test('a deleted user cannot refresh or access a profile', async () => {
  const { access, refresh, session } = await register();
  await User.deleteOne({ _id: session.userId });
  await expectError(renew(refresh), 'REFRESH_TOKEN_INVALID');
  await expectError(profile(access), 'TOKEN_INVALID');
});

test('authentication failures are distinct and rejected before protected writes', async () => {
  const { access, session } = await register();
  const claims = { userId: session.userId, sid: session._id };
  const sign = (payload, secret = process.env.JWT_SECRET, age = 900) =>
    'jwt=' + jwt.sign(payload, secret, { expiresIn: age });
  await expectError(profile(), 'TOKEN_MISSING');
  await expectError(profile(sign(claims, process.env.JWT_SECRET, -1)), 'TOKEN_EXPIRED');
  for (const cookie of ['jwt=bad', sign(claims, 'old-secret'), sign({ userId: session.userId }),
    sign({ ...claims, userId: 'bad' }), sign({ ...claims, sid: 'bad' }),
    'jwt=' + jwt.sign(claims, process.env.JWT_SECRET)]) {
    await expectError(profile(cookie), 'TOKEN_INVALID');
  }
  await expectError(request(app).put('/api/users/profile').set('Cookie', 'jwt=bad')
    .send({ name: 'Changed' }), 'TOKEN_INVALID');
  assert.equal((await User.findById(session.userId)).name, credentials.name);
  await expectError(request(app).get('/api/users').set('Cookie', access), 'FORBIDDEN', 403);
  await expectError(request(app).post('/api/users/auth')
    .send({ ...credentials, password: 'wrong' }), 'INVALID_CREDENTIALS');
});

test('database failures stay server errors', async t => {
  const { access, refresh } = await register();
  const fail = () => { throw new Error('Database unavailable'); };
  t.mock.method(RefreshToken, 'findOne', fail);
  t.mock.method(User, 'findById', fail);
  for (const call of [renew(refresh), profile(access)]) {
    const res = await call.expect(500);
    assert.equal(res.body.code, undefined);
    assert.equal(res.headers['set-cookie'], undefined);
  }
});

test('a session expiring during the user lookup cannot issue a JWT', async t => {
  const { refresh, session } = await register();
  const now = Math.floor(Date.now() / 1000) * 1000;
  t.mock.timers.enable({ apis: ['Date'], now });
  await RefreshToken.updateOne({ _id: session._id }, { expiresAt: new Date(now + 1500) });
  t.mock.method(User, 'exists', async () => {
    t.mock.timers.tick(1000);
    return { _id: session.userId };
  });
  await expectError(renew(refresh), 'REFRESH_TOKEN_INVALID');
  assert.equal(User.exists.mock.callCount(), 1);
});
