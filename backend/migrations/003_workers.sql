-- 003_workers.sql  (Member 3: Workers)
-- Run AFTER db/schema.sql (needs users and projects):
--   mysql -u <user> -p <database> < migrations/003_workers.sql
-- Other modules read these tables (attendance and payments use workers.id, attendance checks
-- project_workers.status = 'active').SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS workers (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  national_id         VARCHAR(30)  NOT NULL,
  full_name           VARCHAR(120) NOT NULL,
  gender              ENUM('male','female') NULL,
  date_of_birth       DATE NULL,
  phone               VARCHAR(20)  NULL,
  address             VARCHAR(255) NULL,
  trade               VARCHAR(80)  NULL,
  worker_type         ENUM('daily_laborer','one_time','subcontract') NULL,

  -- Verification (WM-R3, WM-V1 to V6, BR-2, BR-4). Only the latest result is kept.
  verification_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  verified_by         INT UNSIGNED NULL,
  verified_at         TIMESTAMP NULL,
  rejection_reason    VARCHAR(255) NULL,

  -- Set once at registration; no endpoint changes them (WM-R4).
  registered_by       INT UNSIGNED NOT NULL,
  registered_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uq_workers_national_id (national_id),   -- BR-1, WM-R2
  KEY idx_workers_name   (full_name),                -- WM-S1: 3 s for 1,000 workers
  KEY idx_workers_trade  (trade),
  KEY idx_workers_status (verification_status),
  CONSTRAINT fk_workers_registered_by FOREIGN KEY (registered_by) REFERENCES users(id),
  CONSTRAINT fk_workers_verified_by   FOREIGN KEY (verified_by)   REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_workers (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id    INT UNSIGNED NOT NULL,
  worker_id     INT UNSIGNED NOT NULL,
  site_role     VARCHAR(80)  NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NULL,
  -- Ended assignments stay as history (WM-A7, BR-6).
  status        ENUM('active','completed','removed') NOT NULL DEFAULT 'active',
  assigned_by   INT UNSIGNED NOT NULL,
  assigned_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_by      INT UNSIGNED NULL,
  ended_at      TIMESTAMP NULL,

  UNIQUE KEY uq_pw_start (project_id, worker_id, start_date),   -- WM-A3
  KEY idx_pw_worker_status  (worker_id, status),
  KEY idx_pw_project_status (project_id, status),
  CONSTRAINT chk_pw_dates CHECK (end_date IS NULL OR end_date >= start_date),  -- WM-A6
  CONSTRAINT fk_pw_project  FOREIGN KEY (project_id)  REFERENCES projects(id),
  CONSTRAINT fk_pw_worker   FOREIGN KEY (worker_id)   REFERENCES workers(id),
  CONSTRAINT fk_pw_assigner FOREIGN KEY (assigned_by) REFERENCES users(id),
  CONSTRAINT fk_pw_ender    FOREIGN KEY (ended_by)    REFERENCES users(id)
) ENGINE=InnoDB;

-- BR-6: workers and assignments are never deleted once they have history.
-- (Deleting a worker with NO history is allowed by the API for typos; see WM-R7.)
DROP TRIGGER IF EXISTS project_workers_no_delete;
CREATE TRIGGER project_workers_no_delete BEFORE DELETE ON project_workers FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'project_workers rows cannot be deleted';