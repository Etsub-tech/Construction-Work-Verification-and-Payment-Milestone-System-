// The SRS permission table in one place (ACC-04, NFR-06).
// A route is only reachable by the roles listed here. The server enforces it, not the frontend.
export const PERMISSIONS = {
  "accounts.manage": ["head"],
  "activity.view": ["head"],
  "payments.release": ["client"],
  "releases.view.full": ["head", "client"],       // amounts, dates, references
  "releases.view.status": ["head", "supervisor"], // not released / partly released / fully released
  "auth.self": ["head", "supervisor", "consultant", "client"],
  "workers.view": ["head", "supervisor"],   // WM-X1, NFR-20: no consultants or clients
  "workers.register": ["supervisor"],
  "workers.edit": ["head", "supervisor"],   // the service decides which fields each role may change
  "workers.verify": ["head"],
  "workers.assign": ["supervisor"],         // the head engineer only views assignments
};

export const roleCan = (role, permission) => (PERMISSIONS[permission] || []).includes(role);
