import { UniqueConstraintError } from "sequelize";

import {
  hashPassword,
  verifyAgainstDummyHash,
  verifyPassword
} from "../auth/password.js";
import { signAccessToken } from "../auth/token.js";
import { env } from "../config/env.js";
import { AppError } from "../errors/app-error.js";
import { User } from "../models/user.model.js";

interface Credentials {
  email: string;
  password: string;
}

function issueToken(userId: string) {
  return {
    accessToken: signAccessToken(userId),
    tokenType: "Bearer" as const,
    expiresIn: env.JWT_EXPIRES_IN
  };
}

export async function register({ email, password }: Credentials) {
  const passwordHash = await hashPassword(password);

  try {
    // The unique index is the source of truth, so two concurrent registrations
    // for one email cannot both succeed (no check-then-insert race).
    const user = await User.create({ email, passwordHash });
    return { user: user.toPublic(), ...issueToken(user.id) };
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "This email is already registered."
      );
    }
    throw error;
  }
}

export async function login({ email, password }: Credentials) {
  const user = await User.findOne({ where: { email } });

  if (!user) {
    await verifyAgainstDummyHash(password);
  } else if (await verifyPassword(user.passwordHash, password)) {
    return { user: user.toPublic(), ...issueToken(user.id) };
  }

  // Same response for "no such email" and "wrong password".
  throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
}

export async function getCurrentUser(userId: string) {
  const user = await User.findByPk(userId);

  // A valid token for a user that no longer exists is treated as unauthenticated.
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "A valid access token is required.");
  }

  return user.toPublic();
}
