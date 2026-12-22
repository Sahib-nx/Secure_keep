// Local MongoDB for development. Production should use MONGODB_URI from a managed MongoDB.
import { MongoMemoryServer } from "mongodb-memory-server";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const dbPath = resolve(process.cwd(), ".data/mongodb");
mkdirSync(dbPath, { recursive: true });

const mongod = await MongoMemoryServer.create({
  instance: {
    port: 27017,
    dbName: "hearth",
    dbPath,
    storageEngine: "wiredTiger",
    bindIp: "127.0.0.1",
  },
});

console.log(`Local MongoDB is ready at ${mongod.getUri("hearth")}`);
console.log("Press Ctrl+C to stop.");

const stop = async () => {
  await mongod.stop({ doCleanup: false, force: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
