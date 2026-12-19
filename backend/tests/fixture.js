import { before, after, afterEach } from 'node:test';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';

export function setupDatabase() {
  let mongo;
  before(async () => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  });

  afterEach(async () => {
    if (mongo && mongoose.connection.readyState === 1) {
      const collections = await mongoose.connection.db.collections();
      await Promise.all(collections.map(collection => collection.deleteMany({})));
    }
  });

  after(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  });
}

export { createApp };
