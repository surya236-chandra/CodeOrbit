import mongoose from 'mongoose';

export async function connectMongo(uri: string, timeoutMs = 5000): Promise<void> {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: timeoutMs
  });
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function pingMongo(): Promise<boolean> {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return false;
    }
    const res = await mongoose.connection.db.admin().ping();
    return Boolean(res && res.ok === 1);
  } catch {
    return false;
  }
}
