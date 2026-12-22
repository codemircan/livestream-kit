import { argon2id, hash, verify } from 'argon2';

export function hashPassword(password: string) {
  return hash(password, {
    type: argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
    hashLength: 32,
  });
}

export async function verifyPassword(passwordHash: string, password: string) {
  if (!passwordHash.startsWith('$argon2id$')) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    // Fail closed on malformed stored hashes without forwarding parser errors.
    return false;
  }
}
