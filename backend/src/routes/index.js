import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { publicAuth, privateAuth } from "./auth.js";
import accounts from "./accounts.js";
import clientPayments from "./clientPayments.js";
import activity from "./activity.js";
import workers from "./workers.js";

const api = Router();

api.get("/health", (_req, res) => res.json({ success: true, message: "OK", data: null }));
api.use("/auth", publicAuth);               // only /auth/login is public

api.use(authenticate);                      // everything below needs a valid token (ACC-01)
api.use("/auth", privateAuth);
api.use("/accounts", accounts);
api.use(clientPayments);
api.use(activity);
api.use("/workers", workers);
// Other members: mount your routers here, after authenticate, and protect each with authorize("<permission>").

export default api;
