import { z } from "zod";

const title = z.string().trim().min(1).max(200);
const content = z.string().min(1).max(50_000);

// strictObject rejects unknown keys, so a client cannot smuggle in `userId` or `id`.
export const createDiarySchema = z.strictObject({ title, content });

export const updateDiarySchema = z
  .strictObject({ title: title.optional(), content: content.optional() })
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: "Provide at least one of title or content."
  });

export const diaryIdSchema = z.strictObject({ id: z.uuid() });

export const listDiariesSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
