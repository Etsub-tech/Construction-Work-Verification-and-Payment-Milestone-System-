USE abro;


-- 1. WORKER MILESTONE ALLOCATIONS
-- Head Engineer assigns amounts to workers.


CREATE TABLE worker_milestone_allocations (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    milestone_id INT UNSIGNED NOT NULL,
    worker_id INT UNSIGNED NOT NULL,
    allocated_amount DECIMAL(14,2) NOT NULL,
    allocated_by INT UNSIGNED NOT NULL,
    allocated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by INT UNSIGNED DEFAULT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    UNIQUE KEY uq_worker_milestone_allocation
        (milestone_id, worker_id),

    KEY idx_wma_worker (worker_id),
    KEY idx_wma_allocator (allocated_by),

    CONSTRAINT fk_wma_milestone
        FOREIGN KEY (milestone_id) REFERENCES milestones(id),

    CONSTRAINT fk_wma_worker
        FOREIGN KEY (worker_id) REFERENCES workers(id),

    CONSTRAINT fk_wma_allocator
        FOREIGN KEY (allocated_by) REFERENCES users(id),

    CONSTRAINT fk_wma_updater
        FOREIGN KEY (updated_by) REFERENCES users(id),

    CONSTRAINT chk_wma_amount CHECK (allocated_amount > 0)

) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;



-- 2. WORKER PAYMENT REQUESTS
-- Supervisors request; Head Engineer approves or rejects.


CREATE TABLE worker_payment_requests (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    allocation_id INT UNSIGNED NOT NULL,
    requested_amount DECIMAL(14,2) NOT NULL,

    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    attendance_days INT UNSIGNED NOT NULL DEFAULT 0,

    status ENUM('pending','approved','rejected')
        NOT NULL DEFAULT 'pending',

    requested_by INT UNSIGNED NOT NULL,
    requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    reviewed_by INT UNSIGNED DEFAULT NULL,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    rejection_reason VARCHAR(2000) DEFAULT NULL,

    PRIMARY KEY (id),

    KEY idx_wpr_allocation (allocation_id),
    KEY idx_wpr_status (status),
    KEY idx_wpr_requester (requested_by),
    KEY idx_wpr_reviewer (reviewed_by),

    CONSTRAINT fk_wpr_allocation
        FOREIGN KEY (allocation_id)
        REFERENCES worker_milestone_allocations(id),

    CONSTRAINT fk_wpr_requester
        FOREIGN KEY (requested_by) REFERENCES users(id),

    CONSTRAINT fk_wpr_reviewer
        FOREIGN KEY (reviewed_by) REFERENCES users(id),

    CONSTRAINT chk_wpr_amount CHECK (requested_amount > 0),

    CONSTRAINT chk_wpr_period CHECK (period_end >= period_start),

    CONSTRAINT chk_wpr_review CHECK (
        (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
        OR
        (status = 'approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
        OR
        (status = 'rejected' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
            AND rejection_reason IS NOT NULL
            AND CHAR_LENGTH(TRIM(rejection_reason)) > 0)
    )

) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;


-- 3. worker payments and correction entries
CREATE TABLE worker_payments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,

    entry_type ENUM('payment','correction') NOT NULL DEFAULT 'payment',
    amount DECIMAL(14,2) NOT NULL,

    payment_date DATE DEFAULT NULL,
    payment_method ENUM('cash','bank','mobile') DEFAULT NULL,
    reference_number VARCHAR(120) DEFAULT NULL,

    correction_of_payment_id INT UNSIGNED DEFAULT NULL,
    correction_reason VARCHAR(2000) DEFAULT NULL,

    recorded_by INT UNSIGNED NOT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    KEY idx_wp_request (request_id),
    KEY idx_wp_payment_date (payment_date),
    KEY idx_wp_recorder (recorded_by),
    KEY idx_wp_correction (correction_of_payment_id),

    CONSTRAINT fk_wp_request
        FOREIGN KEY (request_id)
        REFERENCES worker_payment_requests(id),

    CONSTRAINT fk_wp_recorder
        FOREIGN KEY (recorded_by)
        REFERENCES users(id),

    CONSTRAINT fk_wp_corrected_payment
        FOREIGN KEY (correction_of_payment_id)
        REFERENCES worker_payments(id),

    CONSTRAINT chk_wp_entry CHECK (
        (
            entry_type = 'payment'
            AND amount > 0
            AND payment_date IS NOT NULL
            AND payment_method IS NOT NULL
            AND reference_number IS NOT NULL
            AND correction_of_payment_id IS NULL
            AND correction_reason IS NULL
        )
        OR
        (
            entry_type = 'correction'
            AND amount <> 0
            AND correction_of_payment_id IS NOT NULL
            AND correction_reason IS NOT NULL
            AND CHAR_LENGTH(TRIM(correction_reason)) > 0
        )
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- 4. Protect payment history from updates and deletions
DELIMITER $$

CREATE TRIGGER worker_payments_no_delete
BEFORE DELETE ON worker_payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Worker payment records cannot be deleted. Record a correction instead.';
END$$

CREATE TRIGGER worker_payments_no_update
BEFORE UPDATE ON worker_payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Worker payment records cannot be modified. Record a correction instead.';
END$$

DELIMITER ;
-- 5. Protect worker payment request history from deletion

DELIMITER $$

CREATE TRIGGER worker_payment_requests_no_delete
BEFORE DELETE ON worker_payment_requests
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Worker payment requests cannot be deleted.';
END$$

DELIMITER ;