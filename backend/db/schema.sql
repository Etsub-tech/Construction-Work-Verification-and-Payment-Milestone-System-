-- Abro Construction schema. Member 1 owns: users, client_payments, activity_log.
-- projects, project_supervisors and milestones are created here ONLY in a minimal form so Member 1's
-- foreign keys work. Members 2 and 5 may extend them (add columns); keep the column names used below.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS projects (            -- Member 2 extends this
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  location VARCHAR(200) NULL,
  description TEXT NULL,
  start_date DATE NULL,
  planned_end_date DATE NULL,
  contract_value DECIMAL(14,2) NOT NULL DEFAULT 0,
  project_type VARCHAR(60) NULL,
  status ENUM('planned','ongoing','completed','on_hold') NOT NULL DEFAULT 'planned',
  client_id INT UNSIGNED NULL,
  consultant_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,                 -- bcrypt, one-way (NFR-05)
  role ENUM('head','supervisor','consultant','client') NOT NULL,   -- exactly one role (ACC-02)
  project_id INT UNSIGNED NULL,                        -- clients only: the one project they can see (ACC-03)
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,  -- temporary password until first login (ACC-05)
  password_changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role),
  CONSTRAINT fk_users_project FOREIGN KEY (project_id) REFERENCES projects(id),
  CONSTRAINT fk_users_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_supervisors (   -- Member 2 extends this
  project_id INT UNSIGNED NOT NULL,
  supervisor_id INT UNSIGNED NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, supervisor_id),
  CONSTRAINT fk_ps_project FOREIGN KEY (project_id) REFERENCES projects(id),
  CONSTRAINT fk_ps_user FOREIGN KEY (supervisor_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS milestones (            -- Member 5 extends this
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  deadline DATE NULL,
  agreed_amount DECIMAL(14,2) NOT NULL,
  status ENUM('not_started','in_progress','pending_review','approved','rejected') NOT NULL DEFAULT 'not_started',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_milestones_project (project_id),
  CONSTRAINT fk_ms_project FOREIGN KEY (project_id) REFERENCES projects(id)
) ENGINE=InnoDB;

-- Client payment releases (CPR-01..05). Rows are never updated or deleted.
CREATE TABLE IF NOT EXISTS client_payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  milestone_id INT UNSIGNED NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  payment_date DATE NOT NULL,
  reference VARCHAR(120) NOT NULL,
  released_by INT UNSIGNED NOT NULL,
  released_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_cp_milestone (milestone_id),
  KEY idx_cp_project (project_id),
  CONSTRAINT chk_cp_amount CHECK (amount > 0),
  CONSTRAINT fk_cp_project FOREIGN KEY (project_id) REFERENCES projects(id),
  CONSTRAINT fk_cp_milestone FOREIGN KEY (milestone_id) REFERENCES milestones(id),
  CONSTRAINT fk_cp_user FOREIGN KEY (released_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- Activity log (NFR-09, NFR-18, RPT-05). Append-only.
CREATE TABLE IF NOT EXISTS activity_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  action VARCHAR(60) NOT NULL,          -- e.g. payment_released, milestone_approved
  entity_type VARCHAR(40) NULL,         -- e.g. milestone, worker_payment, user
  entity_id BIGINT UNSIGNED NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_log_user (user_id),
  KEY idx_log_action (action),
  KEY idx_log_created (created_at),
  CONSTRAINT fk_log_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- "Never delete": the database itself refuses to change or remove these rows.
DROP TRIGGER IF EXISTS client_payments_no_update;
CREATE TRIGGER client_payments_no_update BEFORE UPDATE ON client_payments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'client_payments rows cannot be changed';
DROP TRIGGER IF EXISTS client_payments_no_delete;
CREATE TRIGGER client_payments_no_delete BEFORE DELETE ON client_payments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'client_payments rows cannot be deleted';
DROP TRIGGER IF EXISTS activity_log_no_update;
CREATE TRIGGER activity_log_no_update BEFORE UPDATE ON activity_log FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'activity_log rows cannot be changed';
DROP TRIGGER IF EXISTS activity_log_no_delete;
CREATE TRIGGER activity_log_no_delete BEFORE DELETE ON activity_log FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'activity_log rows cannot be deleted';
