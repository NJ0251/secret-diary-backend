import "dotenv/config";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  PORT: z.coerce.number().int().positive().max(65535).default(3000),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  // postgres://user:password@host:5432/database
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a postgres:// connection URL"),

  DB_POOL_MAX: z.coerce.number().int().positive().max(100).default(10),

  DB_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true")
});

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  // Only field names and rule messages are printed, never the values.
  console.error(
    "Invalid environment configuration:",
    z.flattenError(result.error).fieldErrors
  );

  process.exit(1);
}

export const env = result.data;
