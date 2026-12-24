import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, wrap } from "../utils/respond.js";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notifications.js";

const router = Router();
router.use(authorize("notifications.self"));

// GET /api/notifications?unreadOnly=true&page=1&limit=30
router.get(
  "/",
  validate(
    {
      unreadOnly: { type: "enum", values: ["true", "false"] },
      page: { type: "int", min: 1 },
      limit: { type: "int", min: 1, max: 100 },
    },
    "query"
  ),
  wrap(async (req, res) => {
    const unreadOnly = req.valid.unreadOnly === "true";
    ok(
      res,
      await listNotifications(req.user.id, {
        unreadOnly,
        page: req.valid.page,
        limit: req.valid.limit,
      })
    );
  })
);

// GET /api/notifications/unread-count
router.get(
  "/unread-count",
  wrap(async (req, res) => {
    ok(res, await getUnreadCount(req.user.id));
  })
);

// PATCH /api/notifications/:id/read
router.patch(
  "/:id/read",
  idParam(),
  wrap(async (req, res) => {
    ok(res, await markNotificationRead(req.user.id, Number(req.params.id)), "Notification marked as read.");
  })
);

// POST /api/notifications/read-all
router.post(
  "/read-all",
  wrap(async (req, res) => {
    ok(res, await markAllNotificationsRead(req.user.id), "All notifications marked as read.");
  })
);

export default router;
