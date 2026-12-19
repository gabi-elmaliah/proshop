import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp, setupDatabase } from './fixture.js';

setupDatabase();
const credentials = { email: 'shopper@example.test', password: 'test-password' };

function readCookie(headers, name, path, age, secure) {
  const header = headers.find(value => value.startsWith(name + '='));
  assert.ok(header, 'Missing ' + name);
  const [pair, ...flags] = header.split('; ');
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Path=' + path, 'Max-Age=' + age]) {
    assert.ok(flags.includes(flag), 'Expected ' + flag);
  }
  assert.equal(flags.includes('Secure'), secure);
  return pair.slice(name.length + 1);
}


for (const environment of ['development', 'production']) {
  test(environment + ': two logins and one registration create independent records', async t => {
    const previous = process.env.NODE_ENV;
    t.after(() => {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    });
    process.env.NODE_ENV = environment;
    const app = createApp();
    const secure = environment === 'production';
    const sessions = new Set();
    const registration = await request(app).post('/api/users')
      .send({ name: 'Shopper', ...credentials }).expect(201);
    const userId = registration.body._id;
    for (let i = 0; i < 3; i++) {
      const res = i === 0 ? registration :
        await request(app).post('/api/users/auth').send(credentials).expect(200);
      assert.deepEqual(res.body, { _id: userId, name: 'Shopper', email: credentials.email, isAdmin: false });
      const cookies = res.headers['set-cookie'];
      assert.equal(cookies.length, 2);
      const access = readCookie(cookies, 'jwt', '/', 900, secure);
      const raw = readCookie(cookies, 'refreshToken', '/api/users', 2592000, secure);
      assert.equal(Buffer.from(raw, 'base64url').length, 32);
      const claims = jwt.verify(access, process.env.JWT_SECRET);
      assert.equal(claims.userId, userId);
      assert.equal(claims.exp - claims.iat, 900);
      sessions.add(claims.sid);
      const row = await mongoose.model('RefreshToken').findById(claims.sid).lean();
      assert.equal(String(row.userId), userId);
      assert.equal(row.expiresAt - row.createdAt, 2592000000);
      assert.equal(row.tokenHash, createHash('sha256').update(raw).digest('hex'));
      assert.ok(!JSON.stringify(row).includes(raw));
    }
    assert.equal(sessions.size, 3);
    const RefreshToken = mongoose.model('RefreshToken');
    assert.equal(await RefreshToken.countDocuments({ userId }), 3);
    const indexes = await RefreshToken.collection.indexes();
    assert.ok(indexes.some(i => i.key.userId === 1));
    assert.ok(indexes.some(i => i.key.tokenHash === 1 && i.unique));
    assert.ok(indexes.some(i => i.key.expiresAt === 1 && i.expireAfterSeconds === 0));
  });
}

test('rejected credentials and failed session writes issue no cookies', async t => {
  const app = createApp();
  await request(app).post('/api/users').send({ name: 'Shopper', ...credentials }).expect(201);
  const denied = await request(app).post('/api/users/auth')
    .send({ ...credentials, password: 'incorrect' }).expect(401);
  assert.equal(denied.headers['set-cookie'], undefined);

  const RefreshToken = mongoose.model('RefreshToken');
  t.mock.method(RefreshToken, 'create', async () => { throw new Error('Database unavailable'); });
  const failed = await request(app).post('/api/users/auth').send(credentials).expect(500);
  assert.equal(failed.headers['set-cookie'], undefined);
  assert.equal(await RefreshToken.countDocuments(), 1);
});
