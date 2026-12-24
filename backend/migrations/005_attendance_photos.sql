-- Member 4: attendance and photos. Run AFTER db/schema.sql and 003_workers.sql.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS attendance (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  INT UNSIGNED NOT NULL,
  worker_id   INT UNSIGNED NOT NULL,
  work_date   DATE NOT NULL,
  status      ENUM('present','absent','late') NOT NULL,
  recorded_by INT UNSIGNED NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance_day (project_id, worker_id, work_date),   -- ATT-03, BR-12
  KEY idx_att_worker (worker_id, work_date),
  CONSTRAINT fk_att_project FOREIGN KEY (project_id) REFERENCES projects(id),
  CONSTRAINT fk_att_worker  FOREIGN KEY (worker_id)  REFERENCES workers(id),
  CONSTRAINT fk_att_user    FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance_changes (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  attendance_id INT UNSIGNED NOT NULL,
  old_status    ENUM('present','absent','late') NULL,   -- NULL: added after the day
  new_status    ENUM('present','absent','late') NOT NULL,
  reason        VARCHAR(255) NULL,
  changed_by    INT UNSIGNED NOT NULL,
  changed_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_attc_att  FOREIGN KEY (attendance_id) REFERENCES attendance(id),
  CONSTRAINT fk_attc_user FOREIGN KEY (changed_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS evidence_files (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id    INT UNSIGNED NOT NULL,
  milestone_id  INT UNSIGNED NULL,
  submission_id INT UNSIGNED NULL,          -- for Member 5 (milestone_submissions)
  file_name     VARCHAR(100) NOT NULL,
  mime_type     VARCHAR(40) NOT NULL,
  size_bytes    INT UNSIGNED NOT NULL,
  taken_on      DATE NOT NULL,
  description   VARCHAR(255) NOT NULL,
  upload_key    VARCHAR(64) NOT NULL,       -- same key on retry = no duplicate
  uploaded_by   INT UNSIGNED NOT NULL,
  uploaded_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_evidence_key (uploaded_by, upload_key),
  KEY idx_evidence_project (project_id, milestone_id),
  CONSTRAINT fk_ev_project   FOREIGN KEY (project_id) REFERENCES projects(id),
  CONSTRAINT fk_ev_milestone FOREIGN KEY (milestone_id) REFERENCES milestones(id),
  CONSTRAINT fk_ev_user      FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

DROP TRIGGER IF EXISTS attendance_no_delete;
CREATE TRIGGER attendance_no_delete BEFORE DELETE ON attendance FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'attendance rows cannot be deleted';
