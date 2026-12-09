import { Router } from "express";

import { authenticate, requireUserId } from "../middlewares/authenticate.js";
import {
  createDiarySchema,
  diaryIdSchema,
  listDiariesSchema,
  updateDiarySchema
} from "../schemas/diary.schemas.js";
import * as diaryService from "../services/diary.service.js";

export const diaryRouter = Router();

// Every diary route requires a logged-in user.
diaryRouter.use(authenticate);

diaryRouter.post("/", async (request, response) => {
  const input = createDiarySchema.parse(request.body);
  const diary = await diaryService.createDiary(requireUserId(request), input);
  response.status(201).json({ success: true, data: { diary } });
});

diaryRouter.get("/", async (request, response) => {
  const query = listDiariesSchema.parse(request.query);
  const result = await diaryService.listDiaries(requireUserId(request), query);
  response.status(200).json({ success: true, data: result });
});

diaryRouter.get("/:id", async (request, response) => {
  const { id } = diaryIdSchema.parse(request.params);
  const diary = await diaryService.getDiary(requireUserId(request), id);
  response.status(200).json({ success: true, data: { diary } });
});

diaryRouter.patch("/:id", async (request, response) => {
  const { id } = diaryIdSchema.parse(request.params);
  const changes = updateDiarySchema.parse(request.body);
  const diary = await diaryService.updateDiary(requireUserId(request), id, changes);
  response.status(200).json({ success: true, data: { diary } });
});

diaryRouter.delete("/:id", async (request, response) => {
  const { id } = diaryIdSchema.parse(request.params);
  await diaryService.deleteDiary(requireUserId(request), id);
  response.status(204).end();
});
