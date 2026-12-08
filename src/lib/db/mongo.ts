import "server-only";
import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as unknown as { __mongoClients?: Map<string, Promise<MongoClient>> };
const clients = (globalForMongo.__mongoClients ??= new Map<string, Promise<MongoClient>>());

/** Database named in the connection string (the same one aviri-team's Prisma uses). */
export async function getMongoDb(uri: string): Promise<Db> {
  let clientPromise = clients.get(uri);
  if (!clientPromise) {
    clientPromise = new MongoClient(uri, {
      maxPoolSize: 2,
      serverSelectionTimeoutMS: 8_000,
      readPreference: "secondaryPreferred",
      appName: "aviri-control",
    }).connect();
    clients.set(uri, clientPromise);
    // Don't cache a failed connection attempt.
    clientPromise.catch(() => clients.delete(uri));
  }
  const client = await clientPromise;
  return client.db();
}
