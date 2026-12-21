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