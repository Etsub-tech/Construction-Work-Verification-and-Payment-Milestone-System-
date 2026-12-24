import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { publicAuth, privateAuth } from "./auth.js";
import accounts from "./accounts.js";
import clientPayments from "./clientPayments.js";
import activity from "./activity.js";
import workers from "./workers.js";
import projects from "./projects.js";
import projectAssignments from "./projectAssignments.js";
import dashboard from "./dashboard.js";
import reports from "./reports.js";
import attendance from "./attendance.js";
import photos from "./photos.js";
import milestones from "./milestones.js";
import inspections from "./inspections.js";
import notifications from "./notifications.js";
import workerPayments from "./workerPayments.js";

const api = Router();

api.get("/health", (_req, res) =>
  res.json({ success: true, message: "OK", data: null })
);

api.use("/auth", publicAuth);

api.use(authenticate);

api.use("/auth", privateAuth);
api.use("/accounts", accounts);
api.use(clientPayments);
api.use(activity);
api.use("/workers", workers);
api.use("/projects", projects);
api.use("/projects", projectAssignments);
api.use("/dashboard", dashboard);
api.use("/reports", reports);
api.use("/attendance", attendance);
api.use("/photos", photos);
api.use(milestones);
api.use(inspections);
api.use("/notifications", notifications);
api.use(workerPayments);

export default api;
