/**
 * SCRIPT MIGRASI & SEED — `npm run migrate`
 * ==========================================
 *
 * Tiga langkah berurutan (pola sama seperti materi Minggu 3/4):
 *   1. CREATE DATABASE IF NOT EXISTS  -> database workout_tracker dibuat dulu
 *   2. jalankan sql/schema.sql        -> bangun tabel (DROP & CREATE ulang)
 *   3. jalankan sql/seed.sql          -> isi data awal
 *
 * Kenapa lewat Node, bukan `mysql < schema.sql`?
 * Supaya tidak wajib punya MySQL CLI ter-PATH. Cukup `npm install` lalu
 * `npm run migrate`. Kredensial dibaca dari .env (DB_PASS, dsb.).
 *
 * Mode:
 *   npm run migrate          -> schema + seed (reset penuh)
 *   npm run migrate schema   -> hanya schema (tanpa seed)
 *   npm run migrate seed     -> hanya seed (tabel harus sudah ada)
 *   npm run migrate filters  -> tambah kolom metadata filter tanpa reset data
 *   npm run migrate phase-a  -> tambah role, equipment, pricing, transaction, audit
 *   npm run migrate:guided-workout -> tambah mode exercise dan durasi set dalam detik
 */
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const DB_NAME = process.env.DB_NAME || "workout_tracker";
const mode = (process.argv[2] || "all").toLowerCase();

const bacaSql = (nama) =>
  fs.readFileSync(path.join(__dirname, "..", "sql", nama), "utf8");

const migrateExerciseMediaOwnership = async (koneksi) => {
  const [columns] = await koneksi.query("SHOW COLUMNS FROM `exercise_media`");
  if (!columns.some((column) => column.Field === "owner_user_id")) {
    await koneksi.query(
      "ALTER TABLE `exercise_media` ADD COLUMN `owner_user_id` INT UNSIGNED NULL AFTER `exercise_id`"
    );
  }

  let [indexes] = await koneksi.query("SHOW INDEX FROM `exercise_media`");
  const ownershipIndex = indexes.find((index) => index.Key_name === "exercise_media_owner_exercise_unique");
  if (ownershipIndex && Number(ownershipIndex.Non_unique) === 0) {
    await koneksi.query("ALTER TABLE `exercise_media` DROP INDEX `exercise_media_owner_exercise_unique`");
    indexes = indexes.filter((index) => index.Key_name !== "exercise_media_owner_exercise_unique");
  }
  if (!indexes.some((index) => index.Key_name === "exercise_media_owner_exercise_unique")) {
    await koneksi.query(
      "ALTER TABLE `exercise_media` ADD KEY `exercise_media_owner_exercise_unique` (`exercise_id`, `owner_user_id`)"
    );
  }

  const [constraints] = await koneksi.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'exercise_media'
       AND COLUMN_NAME = 'owner_user_id' AND REFERENCED_TABLE_NAME = 'users'`,
    [DB_NAME],
  );
  if (!constraints.length) {
    await koneksi.query(
      "ALTER TABLE `exercise_media` ADD CONSTRAINT `fk_exercise_media_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE"
    );
  }
};

const migratePrivateExerciseImages = async (koneksi) => {
  const [mediaRows] = await koneksi.query(
    `SELECT id, exercise_id, owner_user_id, url
     FROM exercise_media
     WHERE owner_user_id IS NOT NULL
       AND source = 'text_to_image'
       AND url LIKE '/uploads/exercises/%'`
  );
  const publicMediaDir = path.resolve(__dirname, "..", "public", "uploads", "exercises");

  for (const media of mediaRows) {
    const sourcePath = path.resolve(__dirname, "..", "public", media.url.replace(/^\/+/, ""));
    const relativePath = path.relative(publicMediaDir, sourcePath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      throw new Error(`Lokasi media pribadi tidak valid untuk media ${media.id}`);
    }

    const targetPath = path.join(
      __dirname,
      "..",
      "uploads",
      "private-exercises",
      String(media.owner_user_id),
      `${media.id}.jpg`,
    );
    if (fs.existsSync(sourcePath)) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      if (fs.existsSync(targetPath)) {
        throw new Error(`File tujuan sudah ada saat memindahkan media pribadi ${media.id}`);
      }
      fs.renameSync(sourcePath, targetPath);
    }

    const privateUrl = `/api/v1/exercises/${media.exercise_id}/media/${media.id}/content`;
    await koneksi.query("UPDATE exercise_media SET url = ? WHERE id = ?", [privateUrl, media.id]);
  }
};

const main = async () => {
  // Koneksi TANPA memilih database: kalau database belum ada, menyebutkan
  // namanya di koneksi awal akan gagal sebelum sempat membuatnya.
  const koneksi = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASS || "",
    multipleStatements: true, // WAJIB: schema & seed berisi banyak statement
  });

  try {
    console.log(`[migrate] Memastikan database "${DB_NAME}" ada...`);
    await koneksi.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await koneksi.query(`USE \`${DB_NAME}\``);

    if (mode === "all" || mode === "schema") {
      console.log("[migrate] Menjalankan sql/schema.sql...");
      await koneksi.query(bacaSql("schema.sql"));
    }

    if (mode === "all" || mode === "seed") {
      console.log("[migrate] Menjalankan sql/seed.sql...");
      await koneksi.query(bacaSql("seed.sql"));
    }

    if (mode === "filters") {
      const [columns] = await koneksi.query("SHOW COLUMNS FROM `exercises`");
      const columnNames = new Set(columns.map((column) => column.Field));
      if (!columnNames.has("equipment")) {
        await koneksi.query(
          "ALTER TABLE `exercises` ADD COLUMN `equipment` VARCHAR(40) NOT NULL DEFAULT 'bodyweight'"
        );
      }

      if (!columnNames.has("body_part")) {
        await koneksi.query(
          "ALTER TABLE `exercises` ADD COLUMN `body_part` VARCHAR(40) NOT NULL DEFAULT 'full body'"
        );
      }

      await koneksi.query(`
        UPDATE exercises SET
          equipment = CASE
            WHEN LOWER(nama_latihan) LIKE '%dumbbell%' THEN 'dumbbell'
            WHEN LOWER(nama_latihan) LIKE '%treadmill%' THEN 'treadmill'
            WHEN LOWER(nama_latihan) LIKE '%ring%' THEN 'rings'
            ELSE equipment
          END,
          body_part = CASE
            WHEN LOWER(nama_latihan) LIKE '%muscle up%' THEN 'back'
            WHEN LOWER(nama_latihan) LIKE '%curl%' THEN 'arms'
            WHEN LOWER(nama_latihan) LIKE '%row%' THEN 'back'
            WHEN LOWER(nama_latihan) LIKE '%push up%' THEN 'chest'
            WHEN LOWER(nama_latihan) LIKE '%glute%' THEN 'glutes'
            WHEN kategori = 'cardio' THEN 'cardio'
            WHEN kategori = 'core' THEN 'core'
            WHEN kategori = 'lower body' THEN 'legs'
            WHEN kategori = 'upper body' THEN 'arms'
            ELSE 'full body'
          END
      `);
      console.log("[migrate] Metadata equipment/body_part ditambahkan tanpa reset data.");
    }

    if (mode === "guided-workout") {
      const [exerciseColumns] = await koneksi.query("SHOW COLUMNS FROM `exercises`");
      if (!exerciseColumns.some((column) => column.Field === "mode_latihan")) {
        await koneksi.query(
          "ALTER TABLE `exercises` ADD COLUMN `mode_latihan` ENUM('repetition','timed') NOT NULL DEFAULT 'repetition' AFTER `kategori`"
        );
      }
      const [detailColumns] = await koneksi.query("SHOW COLUMNS FROM `workout_details`");
      if (!detailColumns.some((column) => column.Field === "durasi_detik")) {
        await koneksi.query(
          "ALTER TABLE `workout_details` ADD COLUMN `durasi_detik` INT UNSIGNED NULL AFTER `durasi_menit`"
        );
      }
      await koneksi.query(`
        UPDATE \`exercises\`
        SET \`mode_latihan\` = 'timed'
        WHERE LOWER(\`nama_latihan\`) LIKE '%plank%'
      `);
      console.log("[migrate] Mode gerakan dan durasi set dalam detik ditambahkan tanpa reset data.");
    }

    if (mode === "phase-a") {
      console.log("[migrate] Menjalankan sql/phase-a.sql...");
      const [userColumns] = await koneksi.query("SHOW COLUMNS FROM `users`");
      if (!userColumns.some((column) => column.Field === "role")) {
        await koneksi.query(
          "ALTER TABLE `users` ADD COLUMN `role` ENUM('user','admin') NOT NULL DEFAULT 'user' AFTER `is_premium`"
        );
      }
      const [updatedUserColumns] = await koneksi.query("SHOW COLUMNS FROM `users`");
      const userColumnNames = new Set(updatedUserColumns.map((column) => column.Field));
      if (!userColumnNames.has("premium_expires_at")) {
        await koneksi.query("ALTER TABLE `users` ADD COLUMN `premium_expires_at` DATETIME NULL");
      }
      if (!userColumnNames.has("tujuan_fitness")) {
        await koneksi.query("ALTER TABLE `users` ADD COLUMN `tujuan_fitness` VARCHAR(120) NULL");
      }
      await koneksi.query(bacaSql("phase-a.sql"));
      await migrateExerciseMediaOwnership(koneksi);
      await migratePrivateExerciseImages(koneksi);
      console.log("[migrate] Fondasi Phase A ditambahkan tanpa reset tabel lama.");
    }

    if (mode === "exercise-media-owner") {
      await migrateExerciseMediaOwnership(koneksi);
      await migratePrivateExerciseImages(koneksi);
      console.log("[migrate] Kepemilikan dan akses privat media exercise diperbarui tanpa reset data.");
    }

    console.log(`[migrate] Selesai (mode=${mode}). Database siap dipakai.`);
  } catch (err) {
    console.error("[migrate] GAGAL:", err.message);
    process.exitCode = 1;
  } finally {
    await koneksi.end();
  }
};

main();
