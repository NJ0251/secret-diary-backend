import { AppError } from "../errors/app-error.js";
import { Diary } from "../models/diary.model.js";

/**
 * Ownership rule: every query is scoped with `userId`. Another user's diary is
 * indistinguishable from a missing one (404), so ids cannot be probed.
 */
async function findOwnedDiary(userId: string, id: string): Promise<Diary> {
  const diary = await Diary.findOne({ where: { id, userId } });

  if (!diary) {
    throw new AppError(404, "DIARY_NOT_FOUND", "Diary not found.");
  }

  return diary;
}

export async function createDiary(
  userId: string,
  input: { title: string; content: string }
) {
  const diary = await Diary.create({ ...input, userId });
  return diary.toPublic();
}

export async function listDiaries(
  userId: string,
  { page, limit }: { page: number; limit: number }
) {
  const { rows, count } = await Diary.findAndCountAll({
    where: { userId },
    order: [
      ["createdAt", "DESC"],
      ["id", "DESC"]
    ],
    limit,
    offset: (page - 1) * limit
  });

  return {
    items: rows.map((diary) => diary.toPublic()),
    pagination: { page, limit, total: count, totalPages: Math.ceil(count / limit) }
  };
}

export async function getDiary(userId: string, id: string) {
  return (await findOwnedDiary(userId, id)).toPublic();
}

export async function updateDiary(
  userId: string,
  id: string,
  changes: { title?: string; content?: string }
) {
  const diary = await findOwnedDiary(userId, id);
  await diary.update(changes);
  return diary.toPublic();
}

export async function deleteDiary(userId: string, id: string): Promise<void> {
  const diary = await findOwnedDiary(userId, id);
  await diary.destroy();
}
