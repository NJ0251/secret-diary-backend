import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import { logger } from "./config/logger.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFound } from "./middlewares/not-found.js";
import { requestId } from "./middlewares/request-id.js";
import { authRouter } from "./routes/auth.routes.js";
import { diaryRouter } from "./routes/diary.routes.js";
import { healthRouter } from "./routes/health.routes.js";

export const app = express();

app.disable("x-powered-by");

app.use(requestId);
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "100kb" }));

app.use(
  pinoHttp({
    logger,

    customProps: (_request, response) => ({
      requestId: response.locals.requestId
    })
  })
);

app.use("/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/diaries", diaryRouter);

app.use(notFound);
app.use(errorHandler);
