
// The SRS permission table in one place.
// The server enforces permissions, not the frontend.

export const PERMISSIONS = {
  // Account management
  "accounts.manage": ["head"],

  // Activity
  "activity.view": ["head"],

  // Payments
  "payments.release": ["client"],
  "releases.view.full": ["head", "client"],
  "releases.view.status": ["head", "supervisor"],

  // Authentication
  "auth.self": ["head", "supervisor", "consultant", "client"],

  // Workers
  "workers.view": ["head", "supervisor"],
  "workers.register": ["supervisor"],
  "workers.edit": ["head", "supervisor"],
  "workers.verify": ["head"],
  "workers.assign": ["supervisor"],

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
};

export const roleCan = (role, permission) =>
  (PERMISSIONS[permission] || []).includes(role);
