import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { timing } from "./middleware/timing.js";
import { httpsOnly } from "./middleware/httpsOnly.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import api from "./routes/index.js";

export function createApp() {
  const app = express();
  if (env.trustProxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(timing);
  app.use(httpsOnly);
  app.use(helmet({ hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true } : false }));
  app.use(cors({ origin: env.corsOrigin.split(",") }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
