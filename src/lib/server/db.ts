import mongoose from "mongoose";

type MongooseCache = {
  promise: Promise<typeof mongoose> | null;
};

const globalCache = globalThis as unknown as { __hearthMongoose?: MongooseCache };
const cache: MongooseCache = globalCache.__hearthMongoose ?? { promise: null };
globalCache.__hearthMongoose = cache;

export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("[db] MONGODB_URI is not set. Add it to the environment variables, then redeploy.");
    throw new Error("MONGODB_URI is not configured");
  }
  if (mongoose.connection.readyState === 1) return mongoose;
  // A connection attempt is already running. Reuse it.
  if (mongoose.connection.readyState === 2 && cache.promise) return cache.promise;

  // No live connection (fresh start, or a warm serverless instance whose
  // connection dropped). Start a new attempt instead of reusing a stale promise.
  cache.promise = mongoose
    .connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 8000,
      autoIndex: process.env.MONGODB_AUTO_INDEX !== "false",
    })
    .catch((error) => {
      cache.promise = null;
      const name = error instanceof Error ? error.name : "UnknownError";
      console.error(
        `[db] MongoDB connection failed (${name}). Check MONGODB_URI, the database user, and network access. For MongoDB Atlas, allow Vercel's connections (for example 0.0.0.0/0) and use the same region if possible.`,
      );
      throw error;
    });
  return cache.promise;
}
