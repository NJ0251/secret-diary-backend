import argon2 from "argon2";

// argon2id with the library defaults (64 MiB memory, 3 iterations, 4 lanes),
// which meet the OWASP minimums. The salt is random per hash and stored inside
// the encoded hash string, so no separate salt column is needed.
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}

// Used when the email does not exist, so a failed login costs about the same
// time whether or not the account exists (reduces user enumeration by timing).
let dummyHash: Promise<string> | undefined;

export async function verifyAgainstDummyHash(password: string): Promise<void> {
  dummyHash ??= hashPassword("dummy-password-for-timing-equalisation");
  await argon2.verify(await dummyHash, password);
}
