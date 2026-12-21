// The SRS permission table in one place (ACC-04, NFR-06).
// A route is only reachable by the roles listed here. The server enforces it, not the frontend.
export const PERMISSIONS = {
  "accounts.manage": ["head"],
  "activity.view": ["head"],
  "payments.release": ["client"],
  "releases.view.full": ["head", "client"],       // amounts, dates, references
  "releases.view.status": ["head", "supervisor"], // not released / partly released / fully released
  "auth.self": ["head", "supervisor", "consultant", "client"],
};

export const roleCan = (role, permission) => (PERMISSIONS[permission] || []).includes(role);
