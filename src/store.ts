import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv(); // reads UPSTASH_REDIS_REST_URL + _TOKEN

const batchKey = (userId: number) => `nullish:batch:${userId}`;
const selectedKey = (userId: number) => `nullish:selected:${userId}`;

// current generated batch (so a Select tap can look up the text by index)
export async function saveBatch(userId: number, alternatives: string[]) {
  await redis.set(batchKey(userId), alternatives, { ex: 3600 }); // expires in 1h
}
export async function getBatch(userId: number): Promise<string[]> {
  return (await redis.get<string[]>(batchKey(userId))) ?? [];
}

// the saved list
export async function addSelected(userId: number, line: string) {
  await redis.rpush(selectedKey(userId), line);
}
export async function getSelected(userId: number): Promise<string[]> {
  return (await redis.lrange<string>(selectedKey(userId), 0, -1)) ?? [];
}
export async function clearSelected(userId: number) {
  await redis.del(selectedKey(userId));
}
