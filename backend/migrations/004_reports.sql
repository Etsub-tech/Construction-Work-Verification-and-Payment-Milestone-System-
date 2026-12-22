
-- Abro Reports module
-- Reports, permanent version history, and explicit user sharing.

CREATE TABLE IF NOT EXISTS reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  content LONGTEXT NOT NULL,
  report_date DATE NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,

  KEY idx_reports_project (project_id),
  KEY idx_reports_creator (created_by),

  CONSTRAINT fk_reports_project
    FOREIGN KEY (project_id) REFERENCES projects(id),

  CONSTRAINT fk_reports_creator
    FOREIGN KEY (created_by) REFERENCES users(id),

  CONSTRAINT fk_reports_updater
    FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS report_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id INT UNSIGNED NOT NULL,
  version_number INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  content LONGTEXT NOT NULL,
  report_date DATE NOT NULL,
  edited_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_report_version (report_id, version_number),
  KEY idx_report_versions_report (report_id),

  CONSTRAINT fk_report_versions_report
    FOREIGN KEY (report_id) REFERENCES reports(id),

  CONSTRAINT fk_report_versions_editor
    FOREIGN KEY (edited_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS report_shares (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  shared_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  UNIQUE KEY uq_report_share (report_id, user_id),
  KEY idx_report_shares_user (user_id),

  CONSTRAINT fk_report_shares_report
    FOREIGN KEY (report_id) REFERENCES reports(id),

  CONSTRAINT fk_report_shares_user
    FOREIGN KEY (user_id) REFERENCES users(id),

  CONSTRAINT fk_report_shares_sharer
    FOREIGN KEY (shared_by) REFERENCES users(id)
) ENGINE=InnoDB;
