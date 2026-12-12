-- CareQ relational schema (source of truth for appointments, tokens, prescriptions, billing)
CREATE TABLE doctors (
  id               SERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  specialty        TEXT NOT NULL,
  room             TEXT NOT NULL,
  avg_consult_min  INTEGER NOT NULL DEFAULT 10
);

CREATE TABLE patients (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  phone        TEXT,
  age          INTEGER,
  card_number  TEXT UNIQUE NOT NULL,   -- printed on the patient card: used as the username
  pin_hash     TEXT                    -- scrypt hash of the card PIN (never stored in clear)
);

-- Clinic staff (doctors and nurses). Passwords are scrypt-hashed by core-api at first start.
CREATE TABLE staff (
  id             SERIAL PRIMARY KEY,
  staff_code     TEXT UNIQUE NOT NULL,
  name           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('doctor','nurse')),
  doctor_id      INTEGER REFERENCES doctors(id),
  password_hash  TEXT NOT NULL
);

CREATE TABLE appointments (
  id          SERIAL PRIMARY KEY,
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  doctor_id   INTEGER NOT NULL REFERENCES doctors(id),
  slot_start  TIMESTAMPTZ NOT NULL,
  reason      TEXT,
  status      TEXT NOT NULL DEFAULT 'booked',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Live queue tokens. This table is captured by Debezium (CDC) -> Kafka topic clinic.public.tokens
CREATE TABLE tokens (
  id          SERIAL PRIMARY KEY,
  doctor_id   INTEGER NOT NULL REFERENCES doctors(id),
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  number      INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','in_consult','done','no_show')),
  priority    BOOLEAN NOT NULL DEFAULT false,
  -- Emergency booking: the patient picks a recognised red-flag reason; staff confirm or downgrade it.
  emergency_reason TEXT CHECK (emergency_reason IN ('chest_pain','breathing','stroke','unconscious','bleeding','allergy','infant_fever','injury','pregnancy','diabetic')),
  triage_level     SMALLINT CHECK (triage_level IN (1,2)),
  triage_status    TEXT NOT NULL DEFAULT 'none' CHECK (triage_status IN ('none','pending','confirmed','downgraded')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at  TIMESTAMPTZ,
  ended_at    TIMESTAMPTZ,
  UNIQUE (doctor_id, number, created_at)
);
CREATE INDEX idx_tokens_doctor_status ON tokens (doctor_id, status);

CREATE TABLE prescriptions (
  id               SERIAL PRIMARY KEY,
  patient_id       INTEGER NOT NULL REFERENCES patients(id),
  doctor_id        INTEGER NOT NULL REFERENCES doctors(id),
  medicine         TEXT NOT NULL,
  dosage           TEXT NOT NULL,
  morning          BOOLEAN NOT NULL DEFAULT false,
  afternoon        BOOLEAN NOT NULL DEFAULT false,
  night            BOOLEAN NOT NULL DEFAULT false,
  with_food        BOOLEAN NOT NULL DEFAULT true,
  pills_remaining  INTEGER NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE billing (
  id          SERIAL PRIMARY KEY,
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  description TEXT NOT NULL,
  amount_inr  NUMERIC(10,2) NOT NULL,
  paid        BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which doctors a nurse looks after (a nurse may update availability only for these doctors).
CREATE TABLE staff_doctors (
  staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  doctor_id  INTEGER NOT NULL REFERENCES doctors(id),
  PRIMARY KEY (staff_id, doctor_id)
);

-- Real life: rounds, meals, emergencies, surgery. Set by the doctor or an assigned nurse, now or scheduled.
-- Captured by Debezium (CDC) so waiting patients are told immediately.
CREATE TABLE doctor_unavailability (
  id           SERIAL PRIMARY KEY,
  doctor_id    INTEGER NOT NULL REFERENCES doctors(id),
  reason       TEXT NOT NULL CHECK (reason IN ('rounds','break','meal','emergency','surgery','meeting','other')),
  note         TEXT,
  starts_at    TIMESTAMPTZ NOT NULL,
  ends_at      TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  ended_at     TIMESTAMPTZ,              -- set when the doctor is back early / a scheduled block is cancelled
  set_by_name  TEXT NOT NULL,
  set_by_role  TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_unavail_doctor ON doctor_unavailability (doctor_id, ends_at);

-- Clinical data entered by clinicians
CREATE TABLE vitals (
  id           SERIAL PRIMARY KEY,
  patient_id   INTEGER NOT NULL REFERENCES patients(id),
  recorded_by  TEXT NOT NULL,
  bp_systolic  INTEGER, bp_diastolic INTEGER, pulse INTEGER, spo2 INTEGER,
  temp_c       NUMERIC(4,1), weight_kg NUMERIC(5,1),
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE visit_notes (
  id          SERIAL PRIMARY KEY,
  patient_id  INTEGER NOT NULL REFERENCES patients(id),
  doctor_name TEXT NOT NULL,
  note        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Who did what to whose record (patients can read the entries about themselves).
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_role  TEXT NOT NULL,
  actor_id    INTEGER,
  actor_name  TEXT,
  action      TEXT NOT NULL,
  patient_id  INTEGER,
  detail      JSONB
);
CREATE INDEX idx_audit_patient ON audit_log (patient_id, at DESC);

-- ---------- Seed data (fictional) ----------
INSERT INTO doctors (name, specialty, room, avg_consult_min) VALUES
  ('Dr. Anita Rao',    'General Medicine', 'Room 101', 8),
  ('Dr. Vikram Nair',  'Cardiology',       'Room 204', 15),
  ('Dr. Meera Iyer',   'Diabetology',      'Room 112', 12);

INSERT INTO patients (name, phone, age, card_number) VALUES
  ('Lakshmi Devi',   '+91-90000-00001', 72, 'CQ-1001'),
  ('Ramesh Kumar',   '+91-90000-00002', 68, 'CQ-1002'),
  ('Sara Thomas',    '+91-90000-00003', 45, 'CQ-1003'),
  ('Arjun Menon',    '+91-90000-00004', 33, 'CQ-1004'),
  ('Fatima Beevi',   '+91-90000-00005', 77, 'CQ-1005');

INSERT INTO prescriptions (patient_id, doctor_id, medicine, dosage, morning, afternoon, night, with_food, pills_remaining) VALUES
  (1, 3, 'Metformin 500mg',   '1 tablet', true,  false, true,  true,  4),
  (1, 1, 'Amlodipine 5mg',    '1 tablet', true,  false, false, false, 20),
  (1, 1, 'Vitamin D3 60k IU', '1 capsule',false, true,  false, true,  9),
  (2, 2, 'Atorvastatin 20mg', '1 tablet', false, false, true,  false, 3),
  (2, 2, 'Aspirin 75mg',      '1 tablet', true,  false, false, true,  25);

INSERT INTO vitals (patient_id, recorded_by, bp_systolic, bp_diastolic, pulse, spo2, temp_c, weight_kg, recorded_at) VALUES
  (1, 'Nurse Joy Thomas', 148, 92, 78, 96, 36.8, 61.5, now() - interval '7 days'),
  (1, 'Nurse Joy Thomas', 142, 88, 76, 97, 36.7, 61.2, now() - interval '1 day');
INSERT INTO visit_notes (patient_id, doctor_name, note, created_at) VALUES
  (1, 'Dr. Meera Iyer', 'HbA1c above target. Continue metformin, reduce refined carbohydrates, repeat HbA1c in 3 months. Review blood pressure at next visit.', now() - interval '7 days');

INSERT INTO doctor_unavailability (doctor_id, reason, note, starts_at, ends_at, set_by_name, set_by_role) VALUES
  (2, 'rounds', 'Ward rounds', now() + interval '20 minutes', now() + interval '50 minutes', 'Dr. Vikram Nair', 'doctor');

INSERT INTO billing (patient_id, description, amount_inr, paid) VALUES
  (1, 'Consultation - General Medicine', 400.00, true),
  (1, 'Lipid + HbA1c panel',             950.00, false);

-- Used by Debezium (filtered publication is auto-created by the connector)
