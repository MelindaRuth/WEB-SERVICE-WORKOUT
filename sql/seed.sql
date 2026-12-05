-- ============================================================================
--  DATA AWAL (SEED) — AI-Powered Workout & Habit Tracker
--  ============================================================================
--  Jalanikan SETELAH sql/schema.sql. Angka kalori di workout_details &
--  total_kalori sudah dihitung memakai rumus service (DETIK_PER_REP=3) supaya
--  konsisten dengan yang dihasilkan POST /workout-logs.
--
--  Password (bcrypt, 10 round) — plaintext untuk uji coba:
--    user 1 (Sari,  Premium) -> "password123"
--    user 2 (Andi,  Free)    -> "rahasia123"
--    user 3 (Bima,  Free)    -> "rahasia123"
--    user 5-8 (demo)         -> "rahasia123"
--    admin (Administrator)   -> "password123"
-- ============================================================================

USE `workout_tracker`;

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE `workout_details`;
TRUNCATE TABLE `workout_logs`;
TRUNCATE TABLE `exercises`;
TRUNCATE TABLE `payment_transactions`;
TRUNCATE TABLE `pricing_plans`;
TRUNCATE TABLE `equipments`;
TRUNCATE TABLE `admin_action_logs`;
TRUNCATE TABLE `users`;
SET FOREIGN_KEY_CHECKS = 1;

-- ---- users -----------------------------------------------------------------
INSERT INTO `users`
  (`id`, `nama`, `username`, `email`, `password`, `is_premium`, `premium_expires_at`, `tujuan_fitness`, `role`, `umur`, `gender`, `berat_badan`, `tinggi_badan`, `created_at`, `updated_at`, `deleted_at`)
VALUES
  (1, 'Sari Wibowo', 'sari', 'sari@test.com',
      '$2b$10$RnmzCO/TlujrwKu.jis0G..8X8KytdbQEEYBE4h0TDAMiPqqnLPeK',
      1, DATE_ADD(NOW(), INTERVAL 25 DAY), 'bulking', 'user', 24, 'female', 62.50, 165.00, NOW(), NOW(), NULL),
  (2, 'Andi Pratama', 'andi', 'andi@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      0, NULL, 'kebugaran umum', 'user', 27, 'male', 70.00, 172.00, NOW(), NOW(), NULL),
  (3, 'Bima Saputra', 'bima', 'bima@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      0, NULL, 'meningkatkan kekuatan', 'user', NULL, NULL, NULL, NULL, NOW(), NOW(), NULL),
  (4, 'Administrator', 'admin', 'admin@fitai.local',
      '$2b$10$RnmzCO/TlujrwKu.jis0G..8X8KytdbQEEYBE4h0TDAMiPqqnLPeK',
      0, NULL, NULL, 'admin', NULL, NULL, NULL, NULL, NOW(), NOW(), NULL),
  (5, 'Dewi Anggraini', 'dewi', 'dewi@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      0, NULL, 'fat loss', 'user', 25, 'female', 56.00, 160.00, NOW(), NOW(), NULL),
  (6, 'Raka Putra', 'raka', 'raka@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      1, DATE_ADD(NOW(), INTERVAL 12 DAY), 'bulking', 'user', 30, 'male', 82.00, 178.00, NOW(), NOW(), NULL),
  (7, 'Fajar Prakoso', 'fajar', 'fajar@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      0, DATE_SUB(NOW(), INTERVAL 20 DAY), 'menurunkan berat badan', 'user', 28, 'male', 76.00, 175.00, NOW(), NOW(), NULL),
  (8, 'Maya Lestari', 'maya', 'maya@test.com',
      '$2b$10$5iF8/AsXPPS1c.CcrXjx2eylON3gf4Fm2/Z7RwJCQNnEt3A7rtkpy',
      0, NULL, 'meningkatkan stamina', 'user', 22, 'female', 50.00, 158.00, NOW(), NOW(), NULL);

-- ---- equipments ------------------------------------------------------------
INSERT INTO `equipments`
  (`name`, `slug`, `description`, `icon`, `aliases`, `category`, `is_active`, `sort_order`, `created_at`, `updated_at`)
VALUES
  ('Bodyweight', 'bodyweight', 'Gerakan tanpa alat atau beban eksternal', '🧍', JSON_ARRAY('body weight','bw','tanpa alat'), 'bodyweight', 1, 10, NOW(), NOW()),
  ('Dumbbell', 'dumbbell', 'Alat beban bebas', '🏋️', JSON_ARRAY('dumbbells','db'), 'free_weight', 1, 20, NOW(), NOW()),
  ('Barbell', 'barbell', 'Alat beban batang', '🏋️', JSON_ARRAY('barbells'), 'free_weight', 1, 30, NOW(), NOW()),
  ('Treadmill', 'treadmill', 'Mesin kardio jalan atau lari', '🏃', JSON_ARRAY('running machine'), 'cardio', 1, 40, NOW(), NOW()),
  ('Resistance Band', 'resistance_band', 'Pita elastis resistensi', '➰', JSON_ARRAY('band','resistance bands'), 'band', 1, 50, NOW(), NOW()),
  ('Kettlebell', 'kettlebell', 'Beban kettlebell', '🔔', JSON_ARRAY('kettlebells','kb'), 'free_weight', 1, 60, NOW(), NOW()),
  ('Gym Ball', 'gym_ball', 'Bola stabilitas latihan', '⚽', JSON_ARRAY('stability ball','exercise ball','swiss ball'), 'functional', 1, 70, NOW(), NOW()),
  ('Lat Pulldown', 'lat_pulldown', 'Mesin tarik ke bawah', '🔩', JSON_ARRAY('mesin lat pulldown','lat pulldown','cable pulldown'), 'machine', 1, 80, NOW(), NOW()),
  ('Leg Curl/Extension', 'leg_curl_extension', 'Mesin leg curl atau leg extension', '🦵', JSON_ARRAY('leg curl','leg extension','leg curl extension'), 'machine', 1, 90, NOW(), NOW()),
  ('Matras', 'matras', 'Matras lantai untuk mobility dan core', '🧘', JSON_ARRAY('yoga mat','exercise mat'), 'bodyweight', 1, 100, NOW(), NOW()),
  ('Rings', 'rings', 'Cincin gymnastic', '◯', JSON_ARRAY('ring','gymnastic rings'), 'calisthenics', 1, 110, NOW(), NOW());

INSERT INTO `pricing_plans`
  (`code`, `name`, `description`, `price`, `currency`, `duration_days`, `features`, `is_active`, `sort_order`, `created_at`, `updated_at`)
VALUES
  ('premium_monthly', 'Premium Bulanan', 'Rekomendasi AI dan custom equipment selama 30 hari', 25000.00, 'IDR', 30,
   JSON_ARRAY('AI Coach','Custom Equipment','4-5 hari workout split'), 1, 10, NOW(), NOW());

-- ---- histori subscription demo -------------------------------------------
INSERT INTO `payment_transactions`
  (`order_id`, `user_id`, `plan_id`, `plan_name_snapshot`, `amount_snapshot`, `currency`, `status`, `paid_at`, `premium_starts_at`, `premium_expires_at`, `signature_verified`, `raw_status`, `created_at`, `updated_at`)
VALUES
  ('PREM-1-SEED-001', 1, 1, 'Premium Bulanan', 25000.00, 'IDR', 'settlement',
   DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_ADD(NOW(), INTERVAL 25 DAY), 1,
   JSON_OBJECT('source', 'seed_demo'), DATE_SUB(NOW(), INTERVAL 5 DAY), NOW()),
  ('PREM-6-SEED-001', 6, 1, 'Premium Bulanan', 25000.00, 'IDR', 'settlement',
   DATE_SUB(NOW(), INTERVAL 18 DAY), DATE_SUB(NOW(), INTERVAL 18 DAY), DATE_ADD(NOW(), INTERVAL 12 DAY), 1,
   JSON_OBJECT('source', 'seed_demo'), DATE_SUB(NOW(), INTERVAL 18 DAY), NOW()),
  ('PREM-7-SEED-001', 7, 1, 'Premium Bulanan', 25000.00, 'IDR', 'settlement',
   DATE_SUB(NOW(), INTERVAL 50 DAY), DATE_SUB(NOW(), INTERVAL 50 DAY), DATE_SUB(NOW(), INTERVAL 20 DAY), 1,
   JSON_OBJECT('source', 'seed_demo'), DATE_SUB(NOW(), INTERVAL 50 DAY), NOW()),
  ('PREM-5-SEED-002', 5, 1, 'Premium Bulanan', 25000.00, 'IDR', 'pending',
   NULL, NULL, NULL, 0, JSON_OBJECT('source', 'seed_demo'), NOW(), NOW());

-- ---- exercises -------------------------------------------------------------
--   Katalog demo mencakup latihan umum, mesin, cardio, serta gerakan premium-only.
INSERT INTO `exercises`
  (`id`, `nama_latihan`, `kategori`, `mode_latihan`, `equipment`, `body_part`, `kalori_per_menit`, `is_premium_only`, `created_at`, `updated_at`)
VALUES
  (1, 'Push Up',        'upper body', 'repetition', 'bodyweight', 'chest',      7.00,  0, NOW(), NOW()),
  (2, 'Squat',          'lower body', 'repetition', 'bodyweight', 'legs',       8.00,  0, NOW(), NOW()),
  (3, 'Plank',          'core',       'timed',      'bodyweight', 'core',       5.00,  0, NOW(), NOW()),
  (4, 'Lari Santai',    'cardio',     'timed',      'bodyweight', 'cardio',    10.00,  0, NOW(), NOW()),
  (5, 'Burpee',         'full body',  'repetition', 'bodyweight', 'full body', 12.00,  0, NOW(), NOW()),
  (6, 'Muscle Up Ring', 'upper body', 'repetition', 'rings',      'back',      11.00,  1, NOW(), NOW()),
  (7, 'Dragon Flag',    'core',       'repetition', 'bodyweight', 'core',       9.50,  1, NOW(), NOW()),
  (8, 'Dumbbell Curl',  'upper body', 'repetition', 'dumbbell',   'arms',       6.00,  0, NOW(), NOW()),
  (9, 'Glute Bridge',   'lower body', 'repetition', 'bodyweight', 'glutes',     6.50,  0, NOW(), NOW()),
  (10, 'Sumo Squat',    'lower body', 'repetition', 'bodyweight', 'legs',       8.50,  0, NOW(), NOW()),
  (11, 'Treadmill',     'cardio',     'timed',      'treadmill',  'cardio',     9.00,  0, NOW(), NOW()),
  (12, 'Dumbbell Row',  'upper body', 'repetition', 'dumbbell',   'back',       7.50,  0, NOW(), NOW()),
  (13, 'Lunges',        'lower body', 'repetition', 'bodyweight', 'legs',       7.00,  0, NOW(), NOW()),
  (14, 'Lat Pulldown',  'upper body', 'repetition', 'lat_pulldown', 'back',     7.00,  0, NOW(), NOW()),
  (15, 'Leg Curl',      'lower body', 'repetition', 'leg_curl_extension', 'legs', 6.50, 0, NOW(), NOW()),
  (16, 'Leg Extension', 'lower body', 'repetition', 'leg_curl_extension', 'legs', 6.50, 0, NOW(), NOW()),
  (17, 'Matras Mobility', 'core',     'timed',      'matras',     'full body',  4.00, 0, NOW(), NOW()),
  (18, 'Dumbbell Shoulder Press', 'upper body', 'repetition', 'dumbbell', 'shoulders', 7.00, 0, NOW(), NOW()),
  (19, 'Barbell Deadlift', 'lower body', 'repetition', 'barbell', 'legs', 10.00, 0, NOW(), NOW()),
  (20, 'Resistance Band Row', 'upper body', 'repetition', 'resistance_band', 'back', 6.50, 0, NOW(), NOW()),
  (21, 'Kettlebell Swing', 'full body', 'repetition', 'kettlebell', 'full body', 11.00, 0, NOW(), NOW()),
  (22, 'Ring Row', 'upper body', 'repetition', 'rings', 'back', 7.00, 1, NOW(), NOW()),
  (23, 'Incline Push Up', 'upper body', 'repetition', 'bodyweight', 'chest', 6.00, 0, NOW(), NOW()),
  (24, 'Treadmill Incline Walk', 'cardio', 'timed', 'treadmill', 'cardio', 8.00, 0, NOW(), NOW());

UPDATE `exercises`
SET `mode_latihan` = 'timed'
WHERE LOWER(`nama_latihan`) LIKE '%plank%';

-- ---- workout_logs (riwayat beberapa user dan status akun) -----------------
--   Tanggal dibuat RELATIF terhadap hari berjalan (CURDATE()) supaya streak,
--   "weekly activity" dan riwayat di frontend langsung terlihat hidup.
INSERT INTO `workout_logs`
  (`id`, `user_id`, `tanggal`, `total_kalori`, `catatan`, `created_at`, `updated_at`)
VALUES
  (1, 1, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 22.60, 'Push Up 3x12 + Plank 2 menit', NOW(), NOW()),
  (2, 1, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 24.00, 'Hari kaki: Squat 4x15', NOW(), NOW()),
  (3, 1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 120.30, '@ 8kg', NOW(), NOW()),
  (4, 1, CURDATE(),                            41.86, 'Ringan tapi konsisten', NOW(), NOW()),
  (5, 2, DATE_SUB(CURDATE(), INTERVAL 3 DAY),  24.90, 'Latihan upper dan lower body', NOW(), NOW()),
  (6, 3, DATE_SUB(CURDATE(), INTERVAL 2 DAY),  22.05, 'Fokus punggung dan lengan', NOW(), NOW()),
  (7, 6, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 191.70, 'Cardio dan leg curl', NOW(), NOW()),
  (8, 5, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 147.00, 'Jalan cepat dan squat', NOW(), NOW()),
  (9, 6, CURDATE(),                            25.70, 'Lat pulldown dan leg extension', NOW(), NOW());

-- ---- workout_details (pivot: kolom set/repetition/durasi_menit/kalori) ------
--   Log 1: Push Up  set=3 rep=12 -> 1.80 mnt * 7.00 = 12.60
--          Plank   durasi=2 mnt  -> 2 * 5.00        = 10.00   (total 22.60)
--   Log 2: Squat   set=4 rep=15 -> 3.00 mnt * 8.00  = 24.00   (total 24.00)
--   Log 3: Dumbbell Curl 3x12 -> 1.80 * 6.00 = 10.80 ; Glute Bridge 3x20 -> 3.00 * 6.50 = 19.50
--          Treadmill 10 menit -> 10 * 9.00 = 90.00                              (total 120.30)
--   Log 4: Lunges 3x12 -> 1.80 * 7.00 = 12.60 ; Sumo Squat 3x15 -> 2.25 * 8.50 = 19.13
--          Dumbbell Row 3x10 -> 1.35 * 7.50 = 10.13                              (total 41.86)
--   Tambahan: log 5-9 mencakup 5 user dengan latihan bodyweight, dumbbell, dan mesin.
INSERT INTO `workout_details`
  (`id`, `workout_log_id`, `exercise_id`, `set`, `repetition`, `durasi_menit`, `kalori_terbakar`)
VALUES
  (1, 1, 1,  3, 12,   NULL, 12.60),
  (2, 1, 3,  1, NULL,    2, 10.00),
  (3, 2, 2,  4, 15,   NULL, 24.00),
  (4, 3, 8,  3, 12,   NULL, 10.80),
  (5, 3, 9,  3, 20,   NULL, 19.50),
  (6, 3, 11, 1, NULL,   10, 90.00),
  (7, 4, 13, 3, 12,   NULL, 12.60),
  (8, 4, 10, 3, 15,   NULL, 19.13),
  (9, 4, 12, 3, 10,   NULL, 10.13),
  (10, 5, 1, 3, 10,   NULL, 10.50),
  (11, 5, 2, 3, 12,   NULL, 14.40),
  (12, 6, 12, 3, 10,   NULL, 11.25),
  (13, 6, 8, 3, 12,   NULL, 10.80),
  (14, 7, 11, 1, NULL, 20, 180.00),
  (15, 7, 15, 3, 12,   NULL, 11.70),
  (16, 8, 11, 1, NULL, 15, 135.00),
  (17, 8, 2, 2, 15,   NULL, 12.00),
  (18, 9, 14, 4, 10,   NULL, 14.00),
  (19, 9, 16, 3, 12,   NULL, 11.70);
