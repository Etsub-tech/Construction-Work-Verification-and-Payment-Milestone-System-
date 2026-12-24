-- 006_milestones_inspections_notifications.sql  (Member 5: Milestones, Inspections, Rework, Notifications)
-- Run AFTER db/schema.sql, 003_workers.sql, 004_reports.sql, and 005_attendance_photos.sql:
--   mysql -u <user> -p <database> < migrations/006_milestones_inspections_notifications.sql
-- Extends existing `milestones` and links `evidence_files.submission_id` without altering existing column names.
SET NAMES utf8mb4;

-- 1. Extend existing milestones table (keep id, project_id, name, description, deadline, agreed_amount, status, created_at intact)
ALTER TABLE milestones
  ADD COLUMN agreed_amount_locked TINYINT(1) NOT NULL DEFAULT 0 AFTER agreed_amount,
  ADD COLUMN amount_locked_at TIMESTAMP NULL AFTER agreed_amount_locked,
  ADD COLUMN rework_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN rework_deadline DATE NULL AFTER rework_count,
  ADD COLUMN created_by INT UNSIGNED NULL AFTER rework_deadline,
  ADD COLUMN updated_by INT UNSIGNED NULL AFTER created_by,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at,
  ADD KEY idx_milestones_status (status),
  ADD KEY idx_milestones_project_status (project_id, status),
  ADD CONSTRAINT fk_ms_created_by FOREIGN KEY (created_by) REFERENCES users(id),
  ADD CONSTRAINT fk_ms_updated_by FOREIGN KEY (updated_by) REFERENCES users(id);

-- 2. Milestone submissions (append-only; resubmissions create new rows and preserve all prior evidence & records)
CREATE TABLE IF NOT EXISTS milestone_submissions (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  milestone_id      INT UNSIGNED NOT NULL,
  project_id        INT UNSIGNED NOT NULL,
  submission_number INT UNSIGNED NOT NULL,
  note              TEXT NOT NULL,
  is_resubmission   TINYINT(1) NOT NULL DEFAULT 0,
  submitted_by      INT UNSIGNED NOT NULL,
  submitted_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_ms_sub_number (milestone_id, submission_number),
  KEY idx_ms_sub_milestone (milestone_id),
  KEY idx_ms_sub_project (project_id),
  KEY idx_ms_sub_submitter (submitted_by),
  CONSTRAINT fk_ms_sub_milestone FOREIGN KEY (milestone_id) REFERENCES milestones(id),
  CONSTRAINT fk_ms_sub_project   FOREIGN KEY (project_id)   REFERENCES projects(id),
  CONSTRAINT fk_ms_sub_user      FOREIGN KEY (submitted_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- 3. Link Member 4's existing evidence_files.submission_id column to milestone_submissions
ALTER TABLE evidence_files
  ADD KEY idx_evidence_submission (submission_id),
  ADD CONSTRAINT fk_ev_submission FOREIGN KEY (submission_id) REFERENCES milestone_submissions(id);

-- 4. Consultant inspections (immutable decisions; one decision per submission)
CREATE TABLE IF NOT EXISTS milestone_inspections (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  milestone_id     INT UNSIGNED NOT NULL,
  submission_id    INT UNSIGNED NOT NULL,
  project_id       INT UNSIGNED NOT NULL,
  inspected_by     INT UNSIGNED NOT NULL,
  decision         ENUM('approved','rejected') NOT NULL,
  comments         TEXT NULL,
  rejection_reason TEXT NULL,
  rework_deadline  DATE NULL,
  inspection_date  DATE NOT NULL,
  inspected_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_inspection_submission (submission_id),
  KEY idx_mi_milestone (milestone_id),
  KEY idx_mi_project (project_id),
  KEY idx_mi_inspector (inspected_by),
  KEY idx_mi_decision (decision),
  CONSTRAINT chk_mi_rejection_reason CHECK (
    decision = 'approved' OR (rejection_reason IS NOT NULL AND CHAR_LENGTH(TRIM(rejection_reason)) > 0)
  ),
  CONSTRAINT fk_mi_milestone  FOREIGN KEY (milestone_id)  REFERENCES milestones(id),
  CONSTRAINT fk_mi_submission FOREIGN KEY (submission_id) REFERENCES milestone_submissions(id),
  CONSTRAINT fk_mi_project    FOREIGN KEY (project_id)    REFERENCES projects(id),
  CONSTRAINT fk_mi_inspector  FOREIGN KEY (inspected_by)  REFERENCES users(id)
) ENGINE=InnoDB;

-- 5. Append-only milestone status history (audit trail of every transition)
CREATE TABLE IF NOT EXISTS milestone_status_history (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  milestone_id    INT UNSIGNED NOT NULL,
  project_id      INT UNSIGNED NOT NULL,
  submission_id   INT UNSIGNED NULL,
  inspection_id   INT UNSIGNED NULL,
  previous_status ENUM('not_started','in_progress','pending_review','approved','rejected') NULL,
  new_status      ENUM('not_started','in_progress','pending_review','approved','rejected') NOT NULL,
  changed_by      INT UNSIGNED NOT NULL,
  reason          TEXT NULL,
  changed_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  KEY idx_msh_milestone (milestone_id, changed_at),
  KEY idx_msh_project (project_id),
  CONSTRAINT fk_msh_milestone  FOREIGN KEY (milestone_id)  REFERENCES milestones(id),
  CONSTRAINT fk_msh_project    FOREIGN KEY (project_id)    REFERENCES projects(id),
  CONSTRAINT fk_msh_submission FOREIGN KEY (submission_id) REFERENCES milestone_submissions(id),
  CONSTRAINT fk_msh_inspection FOREIGN KEY (inspection_id) REFERENCES milestone_inspections(id),
  CONSTRAINT fk_msh_user       FOREIGN KEY (changed_by)    REFERENCES users(id)
) ENGINE=InnoDB;

-- 6. In-app notifications for the notification bell (dedupe_key prevents duplicate alerts)
CREATE TABLE IF NOT EXISTS notifications (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NOT NULL,
  project_id    INT UNSIGNED NULL,
  milestone_id  INT UNSIGNED NULL,
  submission_id INT UNSIGNED NULL,
  type          VARCHAR(60) NOT NULL,
  title         VARCHAR(160) NOT NULL,
  message       TEXT NOT NULL,
  dedupe_key    VARCHAR(120) NULL,
  is_read       TINYINT(1) NOT NULL DEFAULT 0,
  read_at       TIMESTAMP NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_notifications_dedupe (user_id, dedupe_key),
  KEY idx_notifications_user_read (user_id, is_read, created_at),
  CONSTRAINT fk_notif_user       FOREIGN KEY (user_id)       REFERENCES users(id),
  CONSTRAINT fk_notif_project    FOREIGN KEY (project_id)    REFERENCES projects(id),
  CONSTRAINT fk_notif_milestone  FOREIGN KEY (milestone_id)  REFERENCES milestones(id),
  CONSTRAINT fk_notif_submission FOREIGN KEY (submission_id) REFERENCES milestone_submissions(id)
) ENGINE=InnoDB;

-- Immutability triggers matching Member 1's pattern (client_payments, activity_log)
DROP TRIGGER IF EXISTS milestone_submissions_no_update;
CREATE TRIGGER milestone_submissions_no_update BEFORE UPDATE ON milestone_submissions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_submissions rows cannot be changed';
DROP TRIGGER IF EXISTS milestone_submissions_no_delete;
CREATE TRIGGER milestone_submissions_no_delete BEFORE DELETE ON milestone_submissions FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_submissions rows cannot be deleted';

DROP TRIGGER IF EXISTS milestone_inspections_no_update;
CREATE TRIGGER milestone_inspections_no_update BEFORE UPDATE ON milestone_inspections FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_inspections rows cannot be changed';
DROP TRIGGER IF EXISTS milestone_inspections_no_delete;
CREATE TRIGGER milestone_inspections_no_delete BEFORE DELETE ON milestone_inspections FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_inspections rows cannot be deleted';

DROP TRIGGER IF EXISTS milestone_status_history_no_update;
CREATE TRIGGER milestone_status_history_no_update BEFORE UPDATE ON milestone_status_history FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_status_history rows cannot be changed';
DROP TRIGGER IF EXISTS milestone_status_history_no_delete;
CREATE TRIGGER milestone_status_history_no_delete BEFORE DELETE ON milestone_status_history FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'milestone_status_history rows cannot be deleted';
