// Fake data used while there is no backend.
// Each export matches what the Node.js API should return later.

export const headStats = { pendingVerifications: 12, addedToday: 4, paymentApprovals: 8, paymentTotal: "ETB 420,500", milestonesInReview: 6, projectCount: 4 };

export const workers = [
  { id: 1, initials: "TM", name: "Tesfaye Mekonnen", trade: "Mason", nationalId: "ET-0914723", status: "Verified" },
  { id: 2, initials: "RA", name: "Rahel Alemu", trade: "Electrician", nationalId: "ET-0871946", status: "Pending" },
  { id: 3, initials: "BK", name: "Bereket Kassahun", trade: "Carpenter", nationalId: "ET-1028461", status: "Verified" },
];

export const recentActivity = [
  { id: 1, title: "New worker registered", detail: "Rahel Alemu · Electrician", time: "12 min ago" },
  { id: 2, title: "Milestone submitted", detail: "Bole · First floor slab", time: "42 min ago" },
  { id: 3, title: "Worker payment approved", detail: "Hana · ETB 28,400", time: "Yesterday" },
];

export const supervisorData = {
  activeProjects: 3, milestonesThisWeek: 2, workersOnSite: 48, presentToday: 43, pendingActions: 5,
  project: { code: "ABR-024", name: "Bole Mixed-Use Complex", location: "Bole Sub-city, Addis Ababa", progress: 64, nextMilestone: "First floor slab", dueDate: "24 May 2025", status: "In progress" },
  attention: [
    { id: 1, title: "Complete daily attendance", detail: "Bole Mixed-Use · 48 workers", status: "Pending" },
    { id: 2, title: "Payment request returned", detail: "Missing 2 worker day records", status: "Rejected" },
    { id: 3, title: "Milestone due in 2 days", detail: "First floor slab · Bole", status: "In progress" },
  ],
  payment: { project: "Bole Mixed-Use Complex", approved: 1240000, paid: 980000, outstanding: 260000 },
};

export const consultantQueue = {
  featured: { code: "ABR-024", number: "04", title: "First floor slab", description: "Rebar placement and formwork completed. Concrete pour is scheduled following consultant approval.", submittedBy: "Hana Bekele", deadline: "24 May 2025", evidence: "4 photos", status: "Pending" },
  others: [
    { id: 1, title: "Block A foundation", detail: "CMC Apartments · 1 day ago", status: "Pending" },
    { id: 2, title: "Electrical rough-in", detail: "Bole Mixed-Use · 2 days ago", status: "Pending" },
  ],
};

export const clientProject = {
  name: "Bole Mixed-Use Complex", progress: 64, updated: "22 May 2025", completedMilestones: 7, totalMilestones: 12,
  milestones: [
    { id: 1, title: "Site preparation", date: "12 Feb 2025", status: "Approved" },
    { id: 2, title: "Foundation works", date: "28 Mar 2025", status: "Paid" },
    { id: 3, title: "Ground floor structure", date: "02 May 2025", status: "Approved" },
    { id: 4, title: "First floor slab", date: "Due 24 May 2025", status: "In progress" },
  ],
  contract: { value: 8400000, released: 3820000, remaining: 4580000 },
};

// ---------- Supervisor pages ----------
// "otherCounts" = the workers not listed on screen, so the totals add up to 48
export const attendanceData = {
  assigned: 48, lastSaved: "yesterday at 5:02 PM",
  otherCounts: { present: 41, late: 2, absent: 2 },
  workers: [
    { id: 1, initials: "TM", name: "Tesfaye Mekonnen", trade: "Mason", status: "present" },
    { id: 2, initials: "RA", name: "Rahel Alemu", trade: "Electrician", status: "present" },
    { id: 3, initials: "BK", name: "Bereket Kassahun", trade: "Carpenter", status: "late" },
  ],
};

export const payRequests = [
  { id: 1, initials: "TM", name: "Tesfaye Mekonnen", milestone: "First floor slab", days: 18, amount: 14400, paid: false },
  { id: 2, initials: "RA", name: "Rahel Alemu", milestone: "Ground floor structure", days: 12, amount: 9600, paid: true, paidInfo: "Paid by Hana · 22 May, 10:42" },
  { id: 3, initials: "BK", name: "Bereket Kassahun", milestone: "First floor slab", days: 16, amount: 12800, paid: false },
];

export const paymentHistory = [
  { id: 1, worker: "Tesfaye Mekonnen", milestone: "Ground floor structure", date: "2025-05-20", method: "Bank", amount: 14400, status: "Paid" },
  { id: 2, worker: "Rahel Alemu", milestone: "Foundation works", date: "2025-05-18", method: "Mobile", amount: 9600, status: "Paid" },
  { id: 3, worker: "Bereket Kassahun", milestone: "Foundation works", date: "2025-05-15", method: "Cash", amount: 12800, status: "Paid" },
];

export const sitePhotos = {
  milestones: ["First floor slab", "Ground floor structure", "Foundation works"],
  current: { title: "First floor slab", date: "22 May 2025", status: "In progress" },
  photos: [
    { id: 1, caption: "Rebar placement complete" }, { id: 2, caption: "Formwork inspection" },
    { id: 3, caption: "Formwork inspection" }, { id: 4, caption: "Formwork inspection" },
  ],
};

// ---------- Consultant pages ----------
export const balances = {
  code: "ABR-024", name: "Bole Mixed-Use Complex", totalApproved: 4990000, released: 3820000,
  rows: [
    { id: 1, milestone: "Foundation works", approved: 1650000, released: 1650000, status: "Paid" },
    { id: 2, milestone: "Ground floor structure", approved: 2100000, released: 2100000, status: "Paid" },
    { id: 3, milestone: "First floor slab", approved: 1240000, released: 70000, status: "Partly paid" },
  ],
};

// ---------- Head engineer pages ----------
export const projects = [
  { id: 1, code: "ABR-024", name: "Bole Mixed-Use Complex", location: "Bole Sub-city, Addis Ababa", progress: 64, nextMilestone: "First floor slab", dueDate: "24 May 2025", status: "In progress" },
  { id: 2, code: "ABR-024", name: "Bole Mixed-Use Complex", location: "Bole Sub-city, Addis Ababa", progress: 64, nextMilestone: "First floor slab", dueDate: "24 May 2025", status: "In progress" },
];
export const projectOptions = { clients: ["Selamawit Assefa"], consultants: ["Dawit Getachew"] };

export const assignment = {
  projects: ["Bole Mixed-Use Complex"],
  supervisors: [
    { id: 1, initials: "HB", name: "Hana Bekele", phone: "+251 911 204 582" },
    { id: 2, initials: "DG", name: "Dawit Getachew", phone: "+251 922 441 807" },
    { id: 3, initials: "MT", name: "Meron Tadesse", phone: "+251 922 441 807" },
  ],
  assignedIds: [1, 2],
};

export const milestoneData = {
  project: "Bole Mixed-Use Complex", contractValue: 8400000,
  milestones: [
    { id: 1, title: "Foundation works", date: "28 Mar 2025", amount: 1650000, status: "Approved" },
    { id: 2, title: "Ground floor structure", date: "02 May 2025", amount: 2100000, status: "Paid" },
    { id: 3, title: "First floor slab", date: "24 May 2025", amount: 1240000, status: "In progress" },
  ],
};

// ---------- Client payment ----------
export const pendingRelease = { milestone: "Ground floor structure", approved: 840000 };
