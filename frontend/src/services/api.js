// All data access goes through this file.
// Today: returns mock data. Later: replace each function body with fetch("/api/...").
import * as mock from "../data/mockData";

const USE_MOCK = true;
const delay = (data) => new Promise((resolve) => setTimeout(() => resolve(data), 150));

// Example of the real call we will use once the backend is ready
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
    ...options,
  });
  if (!res.ok) throw new Error("Request failed");
  return res.json();
}

// Prototype rule from the login screen: the email decides the role.
// Returns null when no role word is found.
function roleFromEmail(email) {
  const e = email.toLowerCase();
  if (e.includes("head")) return "head";
  if (e.includes("supervisor")) return "supervisor";
  if (e.includes("consultant")) return "consultant";
  if (e.includes("client")) return "client";
  return null;
}

const demoNames = { head: "Hana Bekele", supervisor: "Hana Bekele", consultant: "Dawit Getachew", client: "Selamawit Assefa" };

export function login(email, password) {
  if (!USE_MOCK) return request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  const role = roleFromEmail(email);
  if (!role) return Promise.reject(new Error("Use an email containing head, supervisor, consultant or client."));
  return delay({ token: "demo-token", user: { name: demoNames[role], email, role } });
}

export const getHeadDashboard = () =>
  USE_MOCK ? delay({ stats: mock.headStats, workers: mock.workers, activity: mock.recentActivity }) : request("/head/dashboard");

export const verifyWorker = (id, approved) =>
  USE_MOCK ? delay({ id, status: approved ? "Verified" : "Rejected" }) : request(`/workers/${id}/verify`, { method: "PATCH", body: JSON.stringify({ approved }) });

export const getSupervisorDashboard = () => (USE_MOCK ? delay(mock.supervisorData) : request("/supervisor/dashboard"));
export const getConsultantQueue = () => (USE_MOCK ? delay(mock.consultantQueue) : request("/consultant/queue"));
export const getClientProject = () => (USE_MOCK ? delay(mock.clientProject) : request("/client/project"));

// ---------- Supervisor ----------
export const getAttendance = () => (USE_MOCK ? delay(mock.attendanceData) : request("/supervisor/attendance"));
export const saveAttendance = (date, records) =>
  USE_MOCK ? delay({ ok: true }) : request("/supervisor/attendance", { method: "POST", body: JSON.stringify({ date, records }) });
export const getPayRequests = () => (USE_MOCK ? delay(mock.payRequests) : request("/supervisor/payments"));
export const markPaid = (id) => (USE_MOCK ? delay({ id, paidInfo: "Paid by Hana · just now" }) : request(`/supervisor/payments/${id}/paid`, { method: "PATCH" }));
export const getPaymentHistory = () => (USE_MOCK ? delay(mock.paymentHistory) : request("/supervisor/payments/history"));
export const getSitePhotos = () => (USE_MOCK ? delay(mock.sitePhotos) : request("/supervisor/photos"));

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
export const getWorkers = () => (USE_MOCK ? delay(mock.workers) : request("/workers"));

// ---------- Client ----------
export const getPendingRelease = () => (USE_MOCK ? delay(mock.pendingRelease) : request("/client/release"));
export const recordPayment = (form) => (USE_MOCK ? delay({ ok: true }) : request("/client/payments", { method: "POST", body: JSON.stringify(form) }));
