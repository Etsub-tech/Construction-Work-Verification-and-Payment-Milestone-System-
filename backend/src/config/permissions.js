
// The SRS permission table in one place.
// The server enforces permissions, not the frontend.

export const PERMISSIONS = {
  // Account management
  "accounts.manage": ["head"],

  // Activity
  "activity.view": ["head"],

  // Client milestone releases
  "payments.release": ["client"],
  "releases.view.full": ["head", "client"],
  "releases.view.status": ["head", "supervisor"],

  // Worker payments
  "worker-payments.allocations.manage": ["head"],
  "worker-payments.requests.create": ["supervisor"],
  "worker-payments.requests.review": ["head"],
  "worker-payments.record": ["supervisor"],
  "worker-payments.view": ["head", "supervisor", "client"],

  // Authentication
  "auth.self": ["head", "supervisor", "consultant", "client"],

  // Workers
  "workers.view": ["head", "supervisor"],
  "workers.register": ["supervisor"],
  "workers.edit": ["head", "supervisor"],
  "workers.verify": ["head"],
  "workers.assign": ["supervisor"],

  // Attendance and photos
  "attendance.take": ["supervisor"],
  "attendance.view": ["head", "supervisor"],
  "photos.upload": ["supervisor"],
  "photos.view": ["head", "supervisor", "consultant", "client"],

  // Projects
  "projects.view": ["head", "supervisor", "consultant", "client"],
  "projects.manage": ["head"],
  "projects.assign_supervisors": ["head"],

  // Reports
  "reports.view": ["head", "supervisor", "consultant", "client"],
  "reports.create": ["head", "supervisor"],
  "reports.edit": ["head", "supervisor"],
  "reports.share": ["head", "supervisor"],

  // Dashboards
  "dashboard.head": ["head"],
  "dashboard.supervisor": ["supervisor"],

  // Milestones, inspections & notifications (Member 5)
  "milestones.view": ["head", "supervisor", "consultant", "client"],
  "milestones.manage": ["head"],
  "milestones.submit": ["supervisor"],
  "inspections.view": ["head", "consultant"],
  "inspections.review": ["consultant"],
  "notifications.self": ["head", "supervisor", "consultant", "client"],
};

export const roleCan = (role, permission) =>
  (PERMISSIONS[permission] || []).includes(role);
