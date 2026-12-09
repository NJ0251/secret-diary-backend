import { Router } from "express";

import { authenticate, requireUserId } from "../middlewares/authenticate.js";
import { loginSchema, registerSchema } from "../schemas/auth.schemas.js";
import * as authService from "../services/auth.service.js";

export const authRouter = Router();

// Validation errors (ZodError) thrown by .parse() are turned into 400 responses
// by the error handler.
authRouter.post("/register", async (request, response) => {
  const input = registerSchema.parse(request.body);
  const result = await authService.register(input);
  response.status(201).json({ success: true, data: result });
});

authRouter.post("/login", async (request, response) => {
  const input = loginSchema.parse(request.body);
  const result = await authService.login(input);
  response.status(200).json({ success: true, data: result });
});

authRouter.get("/me", authenticate, async (request, response) => {
  const user = await authService.getCurrentUser(requireUserId(request));
  response.status(200).json({ success: true, data: { user } });
});
