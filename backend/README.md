# Abro Construction – Member 1 



## What I built
- Project setup, shared error handler and an input validation helper
- Login with bcrypt passwords and JWT tokens (active accounts only)
- Role checks on the server, based on the SRS permission table
- Account management by the Head Engineer (create, edit, enable, disable, reset password)
- Client payment release for approved milestones, with release status
- Activity log with filters (user, action, date)
- Automatic database backup, tested restore, and HTTPS for production

## How to run it

### 1. Requirements
- Node.js 18 or newer
- MySQL, with `mysql` and `mysqldump` on the PATH (the backup needs them)

### 2. Server (backend)
    cd backend
    npm install
    cp .env.example .env        # on Windows: copy .env.example .env

Open `.env` and fill in:
- `DB_USER` and `DB_PASSWORD` – my MySQL login
- `JWT_SECRET` – a random text of at least 32 characters
- `SEED_HEAD_EMAIL` and `SEED_HEAD_PASSWORD` – the first Head Engineer login

Then run:

    npm run db:init             # creates the database and tables
    npm run seed:head           # creates the first Head Engineer (no public sign-up)
    npm run dev                 # API on http://localhost:5000

### 3. Client (frontend)
In a second terminal:

    cd frontend
    npm install
    npm run dev                 # app on http://localhost:5173

The frontend sends every `/api` request to the server on port 5000.

### 4. First login
1. Log in as the Head Engineer with the email and password I put in `.env`.
2. Open **Accounts** and create a user. The app shows a temporary password once.
3. The new user logs in with it and must choose their own password.

> Real passwords are never stored in this repository. The `.env` file is in `.gitignore`.
> Ask me for the Head Engineer login.

## Tests
    cd backend
    npm test                    # integration tests (use a separate test database)
    npm run restore:test        # backup, then restore into a temporary database and compare

## Response format (NFR-12, NFR-15)
Every response is `{ success, message, data }`.
Errors are `{ success: false, message, errors? }`, with status 400 for bad or missing fields.

## Endpoints
| Method and path | Who | What |
|---|---|---|
| POST /api/auth/login | public | email and password, active accounts only |
| GET /api/auth/me, POST /api/auth/change-password | any user | a temporary password must be changed first |
| GET and POST /api/accounts, PATCH /api/accounts/:id, PATCH /api/accounts/:id/status, POST /api/accounts/:id/reset-password, GET /api/accounts/project-options | head | account management |
| POST /api/client/payments, GET /api/client/milestones | client | record a release for their own project |
| GET /api/milestone-releases | head, supervisor | release status of milestones (supervisor: assigned projects only, no amounts) |
| GET /api/projects/:id/milestone-releases | head, client, supervisor (assigned) | not / partly / fully released |
| GET /api/projects/:id/client-payments | head, client (own) | release history |
| GET /api/activity (userId, action, from, to, page, limit), GET /api/activity/actions | head | activity log |

## For the other members
- `src/services/activityLog.js` → `logActivity({ userId, action, entityType, entityId, details }, conn?)`. Call it for approvals, rejections, releases and payments.
- `src/middleware/auth.js` → `authenticate` (already applied after login) and `authorize("permission")`. Add your permissions in `src/config/permissions.js`.
- `src/middleware/validate.js` → `validate({ field: { type, required, ... } })`. Clean values are in `req.valid`.
- `src/utils/respond.js` → `ok`, `created`, `wrap`. Errors go through `src/utils/AppError.js`.
- `src/services/milestoneCheck.js` → `isMilestoneApproved(id, conn?)`. Member 5 owns this file.
- `src/services/assignmentCheck.js` → `isSupervisorAssigned(supervisorId, projectId, conn?)`. Member 2 owns this file.
- Mount your router in `src/routes/index.js`, after `authenticate`.
- `db/schema.sql` has small `projects`, `project_supervisors` and `milestones` tables so my part runs alone. Extend them and keep the existing column names.

## Backups and HTTPS
- The server backs up the database on `BACKUP_CRON` (default every day at 02:00), and also at start-up if the last backup is older than 24 hours. Files go to `backups/*.sql.gz`.
- `npm run restore -- backups/<file>.sql.gz [database]` restores a backup (stop the server first).
- In production (`NODE_ENV=production`) the server uses HTTPS with `SSL_KEY_PATH` and `SSL_CERT_PATH`. The HTTP port only redirects. Behind nginx or a cloud load balancer, set `TRUST_PROXY=true` instead.

## Decisions to confirm with the team
- Head Engineer accounts are created only with `seed:head`. The accounts API manages supervisors, consultants and clients.
- Supervisors see only the release status of a milestone. The Head Engineer and the project's client see the amounts.
- `client_payments` and `activity_log` are protected by database triggers, so UPDATE and DELETE are refused even from SQL.


---

# Abro Construction – Member 3 (Workers)

## What I built
- Worker registration with a duplicate national ID check (one ID, one worker)
- Worker verification by the Head Engineer (verify, reject, send back, withdraw)
- Assigning verified workers to projects, ending assignments, and keeping them as history
- Worker search with filters and paging, and a worker profile
- Privacy: consultants and clients cannot see any worker data or national IDs

## How to run it
Do Member 1's steps first (`npm run db:init` and `npm run seed:head`). Then create my tables once:

    cd backend
    mysql -u <user> -p abro < migrations/003_workers.sql

On Windows PowerShell:

    cmd /c "mysql -u <user> -p abro < migrations\003_workers.sql"

To test assigning, a supervisor needs a project. Until Member 2's project pages are ready, add one in MySQL:

    INSERT INTO projects (name, status) VALUES ('Bole Mixed-Use Complex', 'ongoing');
    INSERT INTO project_supervisors (project_id, supervisor_id) VALUES (1, <supervisor user id>);

## Tests
    cd backend
    node --test tests/workers.rules.test.js   # worker input rules, no database needed

Postman: import `docs/workers.postman_collection.json`, log in, and put each role's token in the collection variables.

## Endpoints
All need a token. Only the Head Engineer and supervisors can use them; consultants and clients get 403.

| Method and path | Who | What |
|---|---|---|
| GET /api/workers (q, nationalId, trade, status, page, limit) | head, supervisor | search workers |
| POST /api/workers | supervisor | register a worker; nationalId and name required |
| GET /api/workers/pending | head | workers waiting for verification |
| GET /api/workers/:id | head, supervisor | profile with assignments and attendance |
| GET /api/workers/:id/assignments | head, supervisor | the worker's projects |
| PATCH /api/workers/:id | supervisor: phone, address, trade; head: nationalId, name | edit a worker |
| DELETE /api/workers/:id | head, the supervisor who registered | only if the worker has no history |
| PATCH /api/workers/:id/verify | head | `{ approved: true/false, reason? }` |
| POST /api/workers/:id/resubmit | head, supervisor | rejected worker back to pending |
| POST /api/workers/:id/revoke | head | `{ reason }`; refused while the worker is assigned |
| GET /api/workers/project/:projectId (status: active, ended, all) | head, assigned supervisor | workers of a project |
| POST /api/workers/project/:projectId | assigned supervisor | `{ workerId, siteRole, startDate? }` |
| PATCH /api/workers/assignments/:id/end | assigned supervisor | `{ endDate?, outcome: completed/removed }` |

## For the other members
- `src/services/workers.js` → `isWorkerActiveOnProject(workerId, projectId, conn?)` and `listActiveWorkers(projectId, conn?)`. For attendance: only verified, actively assigned workers can be marked.
- Payments: give pay only to workers assigned to that project. The worker profile shows `payments: { agreed, paid, outstanding }` as `null` until the payments module gives me a function for it.
- If a consultant or client page shows worker names, select only `id` and `full_name`, never `national_id`.
- I added 5 `workers.*` permissions in `src/config/permissions.js` and mounted my router in `src/routes/index.js`.
- Activity log actions I write: `worker_registered`, `worker_updated`, `worker_deleted`, `worker_verified`, `worker_rejected`, `worker_resubmitted`, `worker_verification_revoked`, `worker_assigned`, `worker_assignment_ended`.

## Decisions to confirm with the team
- A rejection reason is optional, because the current frontend sends none. A reason box on the Reject button would be better.
- Only the Head Engineer or the supervisor who registered a worker can delete them, and only before they have any assignment or attendance.
- `project_workers` rows can never be deleted (database trigger), like Member 1's payment and log tables.
- `npm run db:init` runs only `db/schema.sql`. Should it also run the files in `migrations/`?

---

# Abro Construction – Member 4 (Attendance and photos)

Run once, after `db:init` and `003_workers.sql`:

    mysql -u <user> -p abro < migrations/005_attendance_photos.sql

Tests (no database needed): `node --test tests/attendance.rules.test.js`

| Method and path | Who | What |
|---|---|---|
| GET /api/attendance/projects | head, supervisor | own projects |
| GET /api/attendance/sheet?projectId&date | assigned supervisor | workers to mark |
| POST /api/attendance | assigned supervisor | `{ projectId, date, reason?, records: [{ workerId, status }] }` |
| GET /api/attendance?projectId&workerId&from&to | head, supervisor | history |
| GET /api/attendance/days-worked (same filters) | head, supervisor | days worked per worker |
| GET /api/photos/projects, /api/photos/milestones?projectId, /api/photos?projectId, /api/photos/:id/file | all roles, own projects | view |
| POST /api/photos?projectId&milestoneId&takenOn&description&uploadKey | assigned supervisor | body is the file |

- Members 3 and 6: `countDaysWorked(workerId, projectId, from, to)` in `src/services/attendance.js`.
- Member 5: `saveEvidence({...})` in `src/services/uploads.js`.
- Files are stored in `backend/uploads/` (or `UPLOAD_DIR`). The database backup does not include them.

---

# Abro Construction – Member 5 (Milestones, Inspections, Rework & Notifications)

Run once, after `db/schema.sql`, `003_workers.sql`, `004_reports.sql`, and `005_attendance_photos.sql`:

    mysql -u <user> -p abro < migrations/006_milestones_inspections_notifications.sql

Tests:

    npm run test:milestones        # pure rules unit tests (no database needed)
    npm run test:milestones:api    # full integration tests (requires MySQL + seed:head)

## Endpoints
All require a valid Bearer token (`authenticate`). Responses follow `{ success, message, data }`.

| Method and path | Who | What |
|---|---|---|
| GET /api/milestones (?projectId, status) | all roles, own projects | accessible milestones |
| GET /api/projects/:projectId/milestones (?status) | all roles, own project | project milestones, progress summary & contract allocation |
| POST /api/projects/:projectId/milestones | head | create milestone (locks project row to enforce contract value cap) |
| GET /api/projects/:projectId/progress | all roles, own project | progress %, statuses & contract balance (amounts hidden from supervisor) |
| GET /api/client/project | client | client's own project timeline & financial summary |
| GET /api/milestones/:id | all roles, own project | full detail with submissions, evidence, inspections & status history |
| PATCH /api/milestones/:id | head | update milestone (agreed amount locked after first submission) |
| DELETE /api/milestones/:id | head | delete unused milestone (no history, unlocked) |
| POST /api/milestones/:id/submissions | assigned supervisor | submit or resubmit (`note`, >=1 photo via `evidenceIds` or `files`, optional video) |
| GET /api/milestones/:id/submissions | all roles, own project | full submission & evidence history |
| GET /api/milestones/:id/history | all roles, own project | append-only status history |
| GET /api/milestones/:id/payable | all roles, own project | payment eligibility & payable amount |
| GET /api/inspections/pending | consultant (own), head (all) | pending inspection queue |
| GET /api/consultant/queue | consultant (own), head (all) | alias matching frontend `api.js` |
| GET /api/inspections (?projectId, decision) | all roles, own projects | inspection history |
| POST /api/milestones/:id/inspect | assigned consultant | immutable `approved` / `rejected` decision (`rejectionReason` required on reject) |
| GET /api/notifications (?unreadOnly, page, limit) | any logged-in user | notification bell items + `unreadCount` |
| GET /api/notifications/unread-count | any logged-in user | unread badge count |
| PATCH /api/notifications/:id/read | any logged-in user | mark one notification read |
| POST /api/notifications/read-all | any logged-in user | mark all notifications read |

## For Members 1 and 6
- `src/services/milestoneCheck.js` → `isMilestoneApproved(milestoneId, conn = pool)` returns `Promise<boolean>`.
- `src/services/milestoneCheck.js` → `getMilestonePaymentEligibility(milestoneId, conn = pool)` returns `{ exists, milestoneId, projectId, name, status, approved, payable, agreedAmount }`.
- Pending, rejected, in-progress, and not-started milestones return `false` (`payable: false`). Approved milestones return `true` only when `milestones.status = 'approved'` and (if inspection records exist) the latest `milestone_inspections.decision = 'approved'`.
- Progress formula: `progress = round(approvedMilestones / totalMilestones * 100)` (`0` when no milestones exist). `financialProgress = round(approvedAmount / contractValue * 100)`.
- `rework_count` increments by 1 each time a Consultant rejects a milestone and returns it for rework.
- Activity log actions written: `milestone_created`, `milestone_updated`, `milestone_deleted`, `milestone_submitted`, `milestone_resubmitted`, `milestone_approved`, `milestone_rejected`.

