// All data access goes through this file.
// Today: returns mock data. Later: replace each function body with fetch("/api/...").
import * as mock from "../data/mockData";

const USE_MOCK = true;   // only for the OTHER members' pages; login, accounts, client payments and activity log are real
const delay = (data) => new Promise((resolve) => setTimeout(() => resolve(data), 150));

// Real call to the Node.js API. The server answers { success, message, data }.
// Throws an Error carrying the server's message (and .code / .status) so pages can show it.
async function request(path, options = {}) {
  const token = localStorage.getItem("token");
  let res;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }), ...options.headers },
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    // Session ended (but a wrong password at login is not a "session ended")
    if (res.status === 401 && path !== "/auth/login") {
      localStorage.clear();
      window.location.assign("/login");
    }
    const err = new Error(body?.message || "Request failed. Please try again.");
    err.status = res.status; err.code = body?.code;
    throw err;
  }
  return body.data;
}
const post = (path, data) => request(path, { method: "POST", body: JSON.stringify(data) });
const patch = (path, data) => request(path, { method: "PATCH", body: JSON.stringify(data) });
const qs = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString();
  return q ? `?${q}` : "";
};

// ---------- Member 1: accounts, login, client payments, activity log (always the real API) ----------
export const login = (email, password) => post("/auth/login", { email, password });
export const changePassword = (currentPassword, newPassword) => post("/auth/change-password", { currentPassword, newPassword });

export const getAccounts = (filters) => request(`/accounts${qs(filters)}`);
export const getAccountProjects = () => request("/accounts/project-options");
export const createAccount = (form) => post("/accounts", form);
export const updateAccount = (id, form) => patch(`/accounts/${id}`, form);
export const setAccountActive = (id, active) => patch(`/accounts/${id}/status`, { active });
export const resetAccountPassword = (id) => post(`/accounts/${id}/reset-password`);

export const getClientMilestones = () => request("/client/milestones");
export const recordPayment = (form) => post("/client/payments", form);

export const getMilestoneReleases = () => request("/milestone-releases");
export const getActivity = (filters) => request(`/activity${qs(filters)}`);
export const getActivityActions = () => request("/activity/actions");

// ---------- Other members: still mock data until their API exists ----------
export const getHeadDashboard = () =>
  USE_MOCK ? delay({ stats: mock.headStats, workers: mock.workers, activity: mock.recentActivity }) : request("/head/dashboard");

export const verifyWorker = (id, approved) =>
    USE_MOCK ? delay({ id, status: approved ? "Verified" : "Rejected" })
        : request(`/workers/${id}/verify`, { method: "PATCH", body: JSON.stringify({ approved }) }).then((r) => r.data);

export const getSupervisorDashboard = () => (USE_MOCK ? delay(mock.supervisorData) : request("/supervisor/dashboard"));
export const getConsultantQueue = () => (USE_MOCK ? delay(mock.consultantQueue) : request("/consultant/queue"));
export const getClientProject = () => (USE_MOCK ? delay(mock.clientProject) : request("/client/project"));

// ---------- Supervisor ----------
export const getPayRequests = () => (USE_MOCK ? delay(mock.payRequests) : request("/supervisor/payments"));
export const markPaid = (id) => (USE_MOCK ? delay({ id, paidInfo: "Paid by Hana · just now" }) : request(`/supervisor/payments/${id}/paid`, { method: "PATCH" }));
export const getPaymentHistory = () => (USE_MOCK ? delay(mock.paymentHistory) : request("/supervisor/payments/history"));

// ---------- Consultant ----------
export const getBalances = () => (USE_MOCK ? delay(mock.balances) : request("/consultant/balances"));

// ---------- Head engineer ----------
export const getProjects = () => (USE_MOCK ? delay(mock.projects) : request("/projects"));
export const getProjectOptions = () => (USE_MOCK ? delay(mock.projectOptions) : request("/projects/options"));
export const createProject = (form) =>
  USE_MOCK
    ? delay({ id: Date.now(), code: "ABR-025", name: form.name, location: form.location, progress: 0, nextMilestone: "Not set", dueDate: form.endDate, status: "In progress" })
    : request("/projects", { method: "POST", body: JSON.stringify(form) });
export const getAssignment = () => (USE_MOCK ? delay(mock.assignment) : request("/assignments"));
export const getMilestones = () => (USE_MOCK ? delay(mock.milestoneData) : request("/milestones"));
export const getWorkers = () => (USE_MOCK ? delay(mock.workers) : request("/workers").then((r) => r.data));
// ---------- Client ----------

// ---------- Member 4: attendance and photos (real API) ----------
export const getAttendanceProjects = () => request("/attendance/projects");
export const getAttendanceSheet = (projectId, date) => request(`/attendance/sheet${qs({ projectId, date })}`);
export const saveAttendance = (body) => post("/attendance", body);
export const getAttendanceHistory = (filters) => request(`/attendance${qs(filters)}`);
export const getDaysWorked = (filters) => request(`/attendance/days-worked${qs(filters)}`);

export const getPhotoProjects = () => request("/photos/projects");
export const getPhotoMilestones = (projectId) => request(`/photos/milestones${qs({ projectId })}`);
export const getPhotos = (projectId) => request(`/photos${qs({ projectId })}`);
export const uploadPhoto = (details, file) =>
  request(`/photos${qs(details)}`, { method: "POST", body: file, headers: { "Content-Type": file.type } });
// <img> cannot send the login token, so the file is fetched and shown from memory.
export async function getPhotoUrl(id) {
  const res = await fetch(`/api/photos/${id}/file`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });
  if (!res.ok) throw new Error("Could not load the file.");
  return URL.createObjectURL(await res.blob());
}

// ---------- Member 5: milestones, inspections, rework, progress & notifications (real API) ----------
const del = (path) => request(path, { method: "DELETE" });

export const getProjectMilestones = (projectId, filters) => request(`/projects/${projectId}/milestones${qs(filters)}`);
export const getAllMilestones = (filters) => request(`/milestones${qs(filters)}`);
export const getMilestoneDetail = (id) => request(`/milestones/${id}`);
export const createMilestone = (projectId, body) => post(`/projects/${projectId}/milestones`, body);
export const updateMilestone = (id, body) => patch(`/milestones/${id}`, body);
export const deleteMilestone = (id) => del(`/milestones/${id}`);

export const submitMilestone = (id, body) => post(`/milestones/${id}/submissions`, body);
export const getMilestoneSubmissions = (id) => request(`/milestones/${id}/submissions`);
export const getMilestoneHistory = (id) => request(`/milestones/${id}/history`);
export const getMilestonePayable = (id) => request(`/milestones/${id}/payable`);

export const getPendingInspections = () => request("/inspections/pending");
export const getInspectionHistory = (filters) => request(`/inspections${qs(filters)}`);
export const inspectMilestone = (id, body) => post(`/milestones/${id}/inspect`, body);

export const getProjectProgress = (projectId) => request(`/projects/${projectId}/progress`);
export const getClientProjectTimeline = () => request("/client/project");

export const getNotifications = (filters) => request(`/notifications${qs(filters)}`);
export const getUnreadNotificationCount = () => request("/notifications/unread-count");
export const markNotificationRead = (id) => patch(`/notifications/${id}/read`, {});
export const markAllNotificationsRead = () => post("/notifications/read-all", {});
