import mongoose from 'mongoose';
import { config } from './config.js';

export async function connectMongo(uri?: string): Promise<typeof mongoose> {
  const targetUri = uri?.trim() || config.mongodbUri;
  const masked = targetUri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
  console.log(`[mongodb] Connecting to ${masked}...`);

  mongoose.set('strictQuery', true);
  await mongoose.connect(targetUri, {
    serverSelectionTimeoutMS: 10_000,
  });

  console.log(`[mongodb] Connected to database '${mongoose.connection.name}'.`);
  return mongoose;
}

export async function closeMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDbStatus(): 'mongodb' | 'disconnected' {
  return mongoose.connection.readyState === 1 ? 'mongodb' : 'disconnected';
}
