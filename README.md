# AI-Powered Workout & Habit Tracker — Backend REST Service

Service REST (SOA) untuk pelacak kebiasaan olahraga dengan rekomendasi program
berbasis AI. Dibangun dengan **Express 5 + Sequelize 6 + MySQL**, memvalidasi
input lewat **Joi**, melindungi kredensial dengan **bcrypt**, dan mengintegrasikan
**Google Gemini** sebagai *third-party API* untuk pengguna Premium (dengan fallback
database bila upstream gagal).

Rancangan lengkap (ERD, kontrak API, aturan bisnis) ada di [`RANCANGAN.md`](./RANCANGAN.md).

---

## 1. Teknologi

| Komponen   | Versi  | Peran                                   |
|------------|--------|-----------------------------------------|
| Node.js    | v22.x  | Runtime                                 |
| Express    | ^5.2   | HTTP framework (error async native)     |
| Sequelize  | ^6.37  | ORM MySQL                               |
| mysql2     | ^3.24  | Driver + skrip migrasi                  |
| Joi        | ^18.2  | Validasi request (`abortEarly:false`)   |
| bcryptjs   | ^3.0   | Hashing password (10 rounds)            |
| axios      | ^1.20  | Panggilan keluar ke Gemini              |
| dotenv     | ^18.0  | Kredensial dari `.env`                  |
| Bootstrap  | ^5.3   | UI frontend (disajikan dari `node_modules`) |

---

## 2. Prasyarat

- **Node.js 18+** (disarankan 22) dan **npm**.
- **MySQL 8** berjalan lokal (XAMPP/Laragon/instansi mandiri). Cukup server MySQL
  yang menyala; **tidak wajib** punya MySQL CLI — migrasi dijalankan lewat Node.

---

## 3. Menjalankan Project (mulai cepat)

```bash
# 1) Install dependensi
npm install

# 2) Buat file konfigurasi lokal
#    (salin contoh lalu sesuaikan kredensial MySQL kalian)
copy .env.example .env      # Windows
# cp .env.example .env      # Linux/macOS

# 3) Bangun database + tabel + data awal (idempoten, bisa diulang)
npm run migrate

# 4) Nyalakan server
npm start                   # atau: npm run dev  (nodemon, auto-reload)
```

Server default mendengarkan `http://localhost:3000` (lihat `PORT` di `.env`).
Cek hidup: `GET http://localhost:3000/` → informasi service.

### Cara alternatif membuat tabel (auto-sync)

Jika **tidak** menjalankan langkah 3, server tetap bisa menyiapkan struktur DB saat
menyala selama `DB_AUTOSYNC=true` (bawaan dev). Saat startup service akan:

1. `CREATE DATABASE IF NOT EXISTS` (sehingga MySQL yang benar-benar kosong pun siap),
2. `sequelize.sync()` — **hanya membuat tabel yang belum ada**, tidak pernah
   menghapus/menimpa data (aman untuk pengembangan).

Set `DB_AUTOSYNC=false` bila ingin server tidak menyentuh struktur DB dan kalian
mengelola skema murni lewat `sql/schema.sql`.

> Beda jalur: `npm run migrate` = schema **dan** seed data awal (reset penuh).
> `sequelize.sync()` = hanya tabel, tanpa seed. Pilih salah satu; keduanya aman.

### Perintah npm

| Perintah             | Efek                                                       |
|----------------------|------------------------------------------------------------|
| `npm start`          | Jalankan server (`node index.js`)                          |
| `npm run dev`        | Jalankan server dengan nodemon (auto-reload)               |
| `npm run migrate`    | `CREATE DATABASE` + `schema.sql` + `seed.sql` (reset penuh)|
| `npm run migrate schema` | Hanya rebuild tabel (tanpa seed)                       |
| `npm run seed`       | Hanya isi ulang data awal (tabel harus sudah ada)          |
| `npm run migrate:filters` | Tambah metadata equipment/body part ke DB lama tanpa reset |
| `npm run migrate:guided-workout` | Tambah klasifikasi mode exercise dan durasi set presisi tanpa reset |

> `npm run migrate` membangun ulang tabel dan menghapus data lama. Untuk database
> proyek yang sudah berisi data, jalankan migrasi yang sesuai tanpa reset; sebelum
> memakai sesi terpandu, jalankan `npm run migrate:guided-workout`.
> Klasifikasi gerakan yang sudah ada dapat disetel dari Admin → Exercises:
> pilih **Repetisi** atau **Berdurasi (timer)**. Gerakan baru default ke repetisi.

---

## 4. Mengisi `.env`

Semua konfigurasi dibaca dari variabel lingkungan. **Jangan** commit `.env`
(sudah ada di `.gitignore`). Isi `.env` dari `.env.example`:

| Variabel           | Contoh nilai              | Keterangan                                                        |
|--------------------|---------------------------|-------------------------------------------------------------------|
| `PORT`             | `3000`                    | Port HTTP server                                                   |
| `NODE_ENV`         | `development`             | Lingkungan berjalan                                               |
| `DB_HOST`          | `127.0.0.1`               | Host MySQL                                                          |
| `DB_PORT`          | `3306`                    | Port MySQL                                                          |
| `DB_USER`          | `root`                    | User MySQL                                                          |
| `DB_PASS`          | *(kosongkan bila tanpa sandi)* | Password MySQL                                               |
| `DB_NAME`          | `workout_tracker`         | Nama database (dibuat otomatis oleh migrate/autosync)              |
| `DB_AUTOSYNC`      | `true`                    | `true` → sync tabel saat startup; `false` → andalkan `npm run migrate` |
| `GEMINI_API_KEY`   | `AIza...`                 | Kunci API Gemini. **Placeholder** → jalur Premium mengembalikan 502 + fallback |
| `GEMINI_MODEL`     | `gemini-3.8-flash`        | Model Gemini yang dipakai                                         |
| `GEMINI_TIMEOUT_MS`| `8000`                    | Batas waktu panggilan Gemini (ms). Melewati → 504 + fallback       |
| `CLOUDFLARE_ACCOUNT_ID` | *(isi sendiri)*     | Account ID Cloudflare untuk Workers AI (server-side)              |
| `CLOUDFLARE_API_TOKEN` | *(isi sendiri)*       | Token Cloudflare Workers AI (server-side; jangan dibagikan/commit) |
| `CLOUDFLARE_IMAGE_MODEL` | `@cf/black-forest-labs/flux-1-schnell` | Model gambar Workers AI |
| `CLOUDFLARE_IMAGE_TIMEOUT_MS` | `90000`     | Batas waktu generate gambar (ms)                                   |
| `DETIK_PER_REP`    | `3`                       | Estimasi detik/repetisi untuk hitung kalori gerakan berbasis set   |

**Kredensial rahasia tidak pernah ditulis di kode** — hanya dari `.env`.

---

## 5. Daftar Endpoint

Prefix dasar: **`/api/v1`**. Format response konsisten:
`{ "status": "success" | "fail" | "error", "message"?, "data"?, "errors"? }`.

### Users (`/api/v1/users`)

| Method   | Path                              | Deskripsi                                   | Sukses | Error                      |
|----------|-----------------------------------|---------------------------------------------|--------|----------------------------|
| `POST`   | `/api/v1/users`                   | Registrasi user baru (password di-hash)     | 201    | 400 (validasi), 409 (email)|
| `POST`   | `/api/v1/users/login`             | **Login**: cocokkan kredensial dengan hash bcrypt (scope `withPassword`) | 200 | 400 (validasi), **401** (email/password salah) |
| `GET`    | `/api/v1/users`                   | Daftar user: `?is_premium=&sort=&order=&limit=&offset=` | 200 | —        |
| `GET`    | `/api/v1/users/:id`               | Detail profil sendiri (Admin dapat melihat semua) + workout log ringkas | 200 | 401, 403, 404 |
| `PUT`    | `/api/v1/users/:id`               | Update profil / **upgrade premium**         | 200    | 400, 404                   |
| `DELETE` | `/api/v1/users/:id`               | Soft delete (paranoid)                       | 200    | 404, 409 (masih punya log) |
| `GET`    | `/api/v1/users/:id/workout-logs`  | **Nested**: log latihan sendiri (Admin dapat melihat semua) | 200 | 401, 403, 404 |

> Field profil yang bisa diubah user lewat `PUT /users/:id`: `username`, `nama`,
> `umur`, `gender` (`male`/`female`), `berat_badan`, `tinggi_badan`, dan `tujuan_fitness`.
> Hanya Admin yang boleh mengubah `role` atau `is_premium`; paket Premium dibeli melalui
> endpoint pembayaran, bukan dengan mengedit profil.
>
> Login memakai **satu pesan 401** untuk email tak dikenal maupun password salah (tidak
> membocorkan akun mana yang terdaftar), dicocokkan case-insensitive pada email, dan
> responsnya tidak pernah memuat `password`.

Riwayat workout dapat diurutkan berdasarkan tanggal, durasi sesi, atau kalori.
Durasi yang tidak diinput langsung diestimasi dari set × repetisi × `DETIK_PER_REP`.
Dashboard juga menampilkan estimasi target aktivitas mingguan dewasa: 150 menit
aktivitas moderat, dikonversi memakai asumsi 3.5 MET dan berat badan; angka ini
adalah acuan umum, bukan target medis personal.

### Exercises (`/api/v1/exercises`)

| Method   | Path                     | Deskripsi                                            | Sukses | Error                     |
|----------|--------------------------|------------------------------------------------------|--------|---------------------------|
| `GET`    | `/api/v1/exercises`      | Daftar + filter; opsional bearer token menampilkan media global dan media milik user saja | 200 | — |
| `GET`    | `/api/v1/exercises/image-quota` | Sisa kuota gambar AI Premium (30/bulan, 5/hari; waktu UTC) | 200 | 401, 403 |
| `POST`   | `/api/v1/exercises/:id/generate-image` | Buat atau ulang gambar statis pribadi (Premium; maksimal 30 sukses/bulan dan 5/hari) | 201 | 401, 403, 404, 429, 502/503/504 |
| `GET`    | `/api/v1/exercises/:id/media/:mediaId/content` | Ambil gambar AI pribadi dengan autentikasi pemilik | 200 | 401, 404 |
| `POST`   | `/api/v1/exercises`      | Tambah gerakan (master data Admin)                    | 201    | 400, 409 (nama kembar)     |
| `PATCH`  | `/api/v1/exercises/:id`  | Update sebagian (tanpa default yang menyelinap)        | 200    | 400, 404                  |
| `DELETE` | `/api/v1/exercises/:id`  | Hapus gerakan                                         | 200    | 404, 409 (masih dirujuk)   |

> Tidak ada `GET /exercises/:id` — memanggilnya menghasilkan **405** dengan header `Allow: PATCH, DELETE`.
>
> Gambar pribadi hanya dihitung setelah berhasil; reservasi request yang gagal dibatalkan.
> Media katalog Admin dibagikan ke pengguna dan diprioritaskan di atas gambar AI pribadi.

### Workout Logs (`/api/v1/workout-logs`)

| Method | Path                             | Deskripsi                                                        | Sukses | Error                          |
|--------|----------------------------------|-----------------------------------------------------------------|--------|--------------------------------|
| `POST` | `/api/v1/workout-logs`           | Catat 1 sesi + `details[]` (N:M via pivot, kalori dihitung service) | 201  | 400, 404 (user/exercise), 409 (freemium) |
| `GET`  | `/api/v1/workout-logs/statistik` | **Agregat raw SQL**: `?user_id=&mulai=&sampai=` (WAJIB sebelum `/:id`) | 200 | 400 (tanpa `user_id`)          |
| `GET`  | `/api/v1/workout-logs/:id`       | Detail log + exercises + **kolom pivot** (`set`, dst.)           | 200    | 404                            |

### Recommendation (`/api/v1/recommendations`) — integrasi Gemini

| Method | Path                                | Deskripsi                                                        | Sukses | Error                          |
|--------|-------------------------------------|-----------------------------------------------------------------|--------|--------------------------------|
| `POST` | `/api/v1/recommendations/generate`  | Free → template DB standar. Premium → Gemini dengan pemetaan alat kustom, rencana 4/5 hari, dan katalog lokal yang hanya memakai alat terpilih; upstream gagal → fallback | 200 | 400 (alat/jumlah hari), 404 (user), **502/504** (upstream) |

Untuk Premium, kirim `peralatan` sebagai daftar dipisahkan koma (contoh:
`mesin lat pulldown, leg curl/extension, treadmill, matras`) dan
`jumlah_hari` bernilai `4` atau `5`. Nama alat dinormalisasi ke katalog
exercise; Free tetap menerima template standar dan tidak menggunakan pemetaan
alat kustom.

### Admin API (Tahap A)

Admin menggunakan JWT terpisah dari status Premium:

- Setelah login, akun ber-role Admin langsung masuk ke Dashboard Admin; navigasi workout pengguna biasa disembunyikan dan rute pengguna diarahkan kembali ke Dashboard.
- `POST /api/v1/users/login` — mengembalikan `access_token`; refresh token hanya di HttpOnly cookie
- `POST /api/v1/users/refresh` — rotasi refresh cookie dan memperbarui access token
- `GET /api/v1/admin/dashboard` — menerima `start_date` dan `end_date` (`YYYY-MM-DD`), serta `granularity` (`day`, `week`, atau `month`); mengembalikan ringkasan, tren, pendapatan per mata uang, dan lima exercise terpopuler. Tanpa parameter, laporan mencakup 30 hari terakhir. Dashboard Admin menyediakan ekspor CSV dan JSON saja.
- `GET/PATCH/DELETE /api/v1/admin/users` (filter, soft-delete, restore, payment & workout history)
- `GET/POST/PATCH/DELETE /api/v1/admin/equipments`
- `GET/POST/PATCH/DELETE /api/v1/admin/exercises`
- Daftar equipment dan exercise memakai pagination: `limit` maksimal 10 (default 10) dan `offset`; response daftar menyertakan `total`.
- `POST /api/v1/admin/exercises/:id/generate-image` — generate gambar exercise via Cloudflare Workers AI; hasil disimpan sebagai media utama dan audit log
- `GET/POST /api/v1/admin/exercises/:id/media` — lihat atau upload media
- `GET/POST/PATCH/DELETE /api/v1/admin/pricing-plans`
- `GET /api/v1/admin/audit-logs`

Pengguna Premium dapat membuat contoh AI per gerakan dari halaman LOG. Hasilnya
disimpan sebagai media pribadi dan hanya disertakan pada katalog untuk pemiliknya;
media pribadi didahulukan daripada media global pada tampilan pemilik. Pengguna
Free ditolak server dengan 403. Satu akun hanya dapat membuat satu gambar untuk
setiap gerakan; permintaan berikutnya mengembalikan hasil yang sudah ada.
Admin tetap dapat membuat atau mengunggah media global melalui Admin.

Generate gambar dilakukan manual per gerakan (tidak ada generate massal). Isi `CLOUDFLARE_ACCOUNT_ID` dan
`CLOUDFLARE_API_TOKEN` pada `.env` server; kredensial tidak pernah dikirim ke browser.
Model default adalah `@cf/black-forest-labs/flux-1-schnell`. Hasil JPEG disimpan di
`public/uploads/exercises/` dan dicatat sebagai media. Media utama yang siap akan
ditampilkan di katalog contoh gerakan LOG dan popup workout terpandu; bila belum
ada, aset demo statis tetap menjadi fallback. Tanpa konfigurasi endpoint
mengembalikan 503. File disimpan di `public/uploads/exercises/` dengan URL acak;
API mengisolasi media berdasarkan pemilik, tetapi URL file itu sendiri bukan
mekanisme privasi kriptografis.

Semua route `/api/v1/admin/*` membutuhkan `Authorization: Bearer <access_token>`
dan role `admin`. Token tidak boleh dibuat dari `is_premium`.

Migrasi database non-destructive untuk instalasi lama:

```bash
npm run migrate:phase-a
```

Untuk instalasi yang tabel `exercise_media`-nya sudah dibuat sebelum kepemilikan
media diperkenalkan, jalankan migrasi non-destructive berikut. Migrasi ini juga
mengizinkan riwayat gambar ulang dan memindahkan gambar AI pribadi lama keluar
dari folder statis publik:

```bash
npm run migrate:exercise-media-owner
```

### Payments (`/api/v1/payments`) — integrasi Midtrans (Snap)

| Method | Path                            | Deskripsi                                                                 | Sukses | Error                                        |
|--------|---------------------------------|---------------------------------------------------------------------------|--------|----------------------------------------------|
| `GET`  | `/api/v1/payments/plans`        | Daftar paket aktif untuk ditampilkan pada halaman Upgrade Premium         | 200    | 500 |
| `POST` | `/api/v1/payments/transaction`  | Buat transaksi Premium untuk user dari JWT → `snap_token` + `redirect_url` | 201 | 400 (validasi), 404 (user/paket), 409 (Premium aktif), **502** (Midtrans), 503 (key kosong) |
| `POST` | `/api/v1/payments/sync` | Cek maksimal lima transaksi yang menunggu konfirmasi milik pengguna yang login melalui Get Status Midtrans | 200 | 401 (login), 502 (Midtrans), 503 (key kosong) |
| `POST` | `/api/v1/payments/notification` | **Webhook** Midtrans; verifikasi `signature_key` (SHA-512) → `settlement`/`capture` menaikkan `is_premium` (idempoten) | 200    | 400 (nominal/order_id), **403** (signature salah) |

`GET /payments/plans` bersifat publik karena hanya mengembalikan paket aktif.

Untuk Sandbox lokal, buka `/app` dari localhost atau 127.0.0.1. Setelah pembayaran di Snap, kembali ke Home. Akun Free otomatis mengecek transaksi ke server. Jika konfirmasi belum masuk, klik **Cek Status Pembayaran** tanpa membuat transaksi baru. Server mengabaikan status di URL redirect dan mencocokkan order, pemilik serta nominal dengan data transaksi.

Atur `APP_URL` ke origin aplikasi bila memakai domain lain agar Snap kembali ke `/app`. Untuk memproses pembayaran saat pengguna menutup browser, arahkan *Payment Notification URL* di Midtrans ke `https://<domain-publik>/api/v1/payments/notification`. Lihat [panduan webhook Midtrans](https://docs.midtrans.com/docs/https-notification-webhooks).
Endpoint transaksi membutuhkan JWT dan selalu menggunakan user dari token; bila
Premium masih aktif, masa paket baru ditambahkan setelah expiry yang sedang berjalan.

### Info

| Method | Path | Deskripsi                    | Sukses |
|--------|------|------------------------------|--------|
| `GET`  | `/`  | Penanda hidup + daftar route | 200    |

---

## 6. Postman Collection (butir 6 UTS)

Berkas di folder [`postman/`](./postman):

- `workout-tracker.postman_collection.json` — collection API berurutan, termasuk alur user/workout, refresh token, dan Admin CRUD.
- `local.postman_environment.json` — environment lokal (`baseUrl`, akun Admin fixture, serta sakelar untuk integrasi eksternal).

**Cara pakai:** Postman → **Import** → pilih kedua berkas → pilih environment
*Workout Tracker - Local*. Pastikan MySQL Laragon aktif dan server berjalan
(`npm run dev`), lalu jalankan **Runner** pada collection. Request menggunakan
data uji dan membuat beberapa record; collection menghapus record CRUD sementara
yang dibuatnya, tetapi tidak menghapus seluruh data database.

Environment menggunakan `http://localhost:3000`. Jika akun Admin fixture tidak
ada di database, sesuaikan `adminEmail` dan `adminPassword` dengan akun lokal.
Collection menyimpan access token hasil login dan menjalankan refresh melalui
cookie HttpOnly. Request Admin mewarisi Bearer token tersebut.

Integrasi berbiaya/bergantung pada file **tidak berjalan otomatis**:

- `runMidtransSandbox=true` hanya untuk membuat transaksi memakai **kunci Sandbox**.
- `runPaymentWebhook=true` menjalankan simulasi settlement untuk transaksi yang
  berhasil dibuat. Kunci di Environment Postman harus sama dengan
  `MIDTRANS_SERVER_KEY` pada `.env`; jangan gunakan kunci Production untuk tes ini.
- `runImageGeneration=true` memanggil Cloudflare Workers AI dan memerlukan
  `CLOUDFLARE_ACCOUNT_ID` serta `CLOUDFLARE_API_TOKEN` di `.env`.
- `runMediaUpload=true` menjalankan upload; pilih file secara manual pada request
  di Postman terlebih dahulu.

Sakelar tersebut default-nya `false`, jadi Runner standar tidak membuat transaksi
Midtrans atau memanggil Cloudflare. Pengujian standar tetap mencakup status autentikasi,
validasi, route Admin, serta penolakan signature webhook yang tidak valid.

---

## 7. Struktur Proyek

```
.
├── index.js                 # Titik masuk: HANYA merakit middleware/router/server
├── config                   # (via src/config) koneksi Sequelize + sync
├── scripts/
│   └── migrate.js           # CREATE DATABASE + schema.sql + seed.sql
├── sql/
│   ├── schema.sql           # DDL 4 tabel (cermin src/models)
│   └── seed.sql             # Data awal (user, exercise, log + pivot)
├── postman/                 # Collection + environment
├── public/                  # Frontend (HTML + CSS + JS, Bootstrap 5, vanilla)
│   ├── index.html           # Shell SPA: topbar, 4 halaman, bottom nav, 2 modal
│   ├── css/style.css        # Tema FITAI (dark default + light, mobile-first)
│   ├── js/                  # api.js, app.js (router & halaman), demo-assets.js
│   └── assets/demo/         # Rak GIF/video contoh gerakan (lihat bagian 7.2)
├── RANCANGAN.md             # Perancangan lengkap sistem
└── src/
    ├── config/database.js   # instance Sequelize, testConnection, syncDatabase
    ├── models/              # User, Exercise, WorkoutLog, WorkoutDetail, index(asosiasi)
    ├── middlewares/         # validation(Joi), errorHandler, logger, notFound, methodNotAllowed
    ├── controllers/         # user, exercise, workoutLog, recommendation
    └── routes/              # user, exercise, workoutLog, recommendation, index
```

Alur permintaan: **route → middleware validasi → controller → model (ORM) → MySQL**.
`index.js` hanya merakit; tidak ada logika bisnis di route; controller tidak pernah
menyimpan `req.body` mentah (memakai `req.validated` hasil Joi).

---

## 7.1 Frontend (folder `public/`)

Satu server yang sama menyajikan API **dan** aplikasinya. Bootstrap 5 diambil dari
`node_modules` (route `/vendor/bootstrap`), jadi tetap jalan tanpa internet; hanya
font Google yang bersifat opsional.

```bash
npm run migrate && npm start
# buka  http://localhost:3000/app   (atau /index.html)
```

`GET /` tetap mengembalikan JSON informasi service (kontrak Postman tidak berubah);
UI berada di `/app`.

| Halaman (hash route) | Endpoint yang dipakai                                                            |
|----------------------|----------------------------------------------------------------------------------|
| **Auth** (sebelum masuk) | `POST /users/login` (tab MASUK), `POST /users` (tab DAFTAR), lalu `GET /users/:id` |
| **Home** `#/home`    | `GET /users/:id` (log ikut terbawa) — streak, statistik, weekly activity, body metrics, recent sessions + **toggle dark/light** |
| **Log** `#/log`      | `GET /exercises` (pencarian kata kunci + filter equipment & bagian tubuh, 20 hasil per halaman), `POST /exercises` (mode CUSTOM), `POST /workout-logs` |
| **AI Coach** `#/coach` | `POST /recommendations/generate` (Free = template DB, Premium = Gemini + fallback 502/504) |
| **Progress** `#/progress` | Statistik dan riwayat sesi dengan filter tanggal, gerakan, equipment & bagian tubuh serta pagination |
| **Profil** (tombol kanan atas) | `PUT /users/:id` — username, gender (male/female), umur, berat & tinggi badan |

Catatan implementasi frontend:

- **Dark mode adalah default**; pilihan tema disimpan di `localStorage` (`fitai_theme`).
- **Login & registrasi diverifikasi server**: layar Auth memakai tab MASUK/DAFTAR dan memanggil
  `POST /users/login` — password dibandingkan dengan hash bcrypt di backend, jadi kredensial
  tidak pernah diperiksa di browser.
- Akun aktif (id user) disimpan di `localStorage` (`fitai_user_id`) sebagai penanda sesi,
  karena service ini belum memakai JWT; `#btnLogout` menghapusnya.
- Grid gerakan mendukung **multi-select**: satu klik “LOG” = satu sesi berisi semua gerakan
  yang dipilih (relasi N:M lewat `workout_details`).
- Katalog gerakan dimulai dengan 20 hasil dan mendukung pencarian nama serta tombol
  “LIHAT LEBIH BANYAK”; daftar tidak menampilkan seluruh katalog sekaligus.
- Timer sesi di halaman LOG menyediakan fase **EXERCISE** dan **BREAK**, durasi yang bisa
  diatur (1–3600 detik), serta kontrol mulai/jeda dan reset.
- Kolom beban (`WEIGHT (KG)`) tidak ada di skema service, maka dikirim sebagai `catatan`
  sesi, mis. `"@ 8kg"`.
- Semua teks yang disisipkan ke DOM melewati `esc()` (anti XSS), dan error backend
  (pesan Joi Bahasa Indonesia) ditampilkan apa adanya lewat toast/modal.

## 7.2 Rak Contoh Gerakan (GIF / Video) di Halaman LOG

Halaman LOG sudah punya rak pratinjau contoh gerakan: panel media dengan rasio 16:9
(di antara grid gerakan dan input SETS), tombol `▶` di setiap kartu untuk membuka
versi besar di modal, dan tombol **PERBESAR**. Rak ini sengaja dibuat *siap-aset*:
kalau file belum tersedia, yang muncul hanyalah placeholder berisi emoji + lokasi
file yang harus diisi, sehingga ukuran layout tidak berubah.

Cara menambahkan aset (pilih salah satu, tanpa mengubah kode UI):

1. **Konvensi nama file** — taruh aset di `public/assets/demo/` dengan nama slug
   latihan: `squat.gif`, `dumbbell-curl.mp4`, `treadmill.webm`. UI menguji ekstensi
   berurutan `.gif → .mp4 → .webm` lewat HEAD request yang hasilnya di-cache,
   jadi satu file yang belum ada hanya diperiksa sekali per sesi.
2. **Peta eksplisit** pada `DEMO_ASSETS` di `public/js/demo-assets.js` — dipakai bila
   nama file tidak mengikuti konvensi atau asetnya URL eksternal:

```js
const DEMO_ASSETS = {
  "dumbbell curl": { src: "/assets/demo/bicep.gif" },
  "treadmill":     { src: "/assets/demo/lari.mp4", poster: "/assets/demo/lari.jpg", credit: "Sumber: …" },
  "plank":         { src: "https://…/plank.gif" },
};
```

Catatan implementasi:

- Tipe media ditebak dari ekstensi: `mp4/webm/mov` dirender sebagai
  `<video controls autoplay muted loop playsinline>`, GIF dan gambar lain dirender
  sebagai `<img>`.
- Pratinjau mengikuti kartu yang dipilih / yang sedang mendapat fokus keyboard, dan
  juga nama yang sedang diketik saat mode CUSTOM aktif.
- Token async terpisah untuk rak dan modal, sehingga hasil probe lama tidak menimpa
  tampilan yang baru.
- `public/assets/demo/_sample-squat.svg` hanyalah animasi contoh (placeholder) untuk
  membuktikan jalur render bekerja — hapus entri `squat` di `DEMO_ASSETS` begitu GIF
  gerakan yang sebenarnya dimasukkan.
- `premium-muscle-up.svg` dan `premium-dragon-flag.svg` adalah ilustrasi preview
  sementara untuk dua gerakan premium seeded; keduanya bukan panduan teknik gerakan.

---

## 8. Aturan Bisnis Penting

- **Freemium**: user **Free** tidak boleh mencatat gerakan `is_premium_only` → **409**.
  Upgrade `is_premium` hanya lewat `PUT /users/:id` (jalur Admin/pembayaran), bukan
  saat registrasi.
- **Kalori dihitung server** (`total_kalori`, `kalori_terbakar`), tidak dipercaya dari
  klien. Gerakan berbasis `set × repetition × DETIK_PER_REP / 60`, atau `durasi_menit`.
- **Soft delete user** (paranoid): `DELETE` hanya mengisi `deleted_at`; user yang masih
  punya log aktif tidak bisa dihapus (→ 409).
- **Integritas master data**: `exercise` yang masih dirujuk `workout_details` tidak bisa
  dihapus (→ 409).
- **Keamanan error**: `errorHandler` memusatkan response error tanpa membocorkan
  stack/nama tabel/SQL ke klien.

---

## 9. Pemecahan Masalah

| Gejala                                   | Penyebab & solusi                                                       |
|------------------------------------------|-------------------------------------------------------------------------|
| `Unknown database 'workout_tracker'`     | Jalankan `npm run migrate` (atau biarkan `DB_AUTOSYNC=true` saat start). |
| `ECONNREFUSED 127.0.0.1:3306`            | MySQL belum menyala / `DB_PORT` salah. Nyalakan server MySQL.            |
| `[SQL] Not overriding built-in method ...: set` | Wajar: kolom pivot `set` bentrok dgn method Sequelize. Data & JSON tetap benar; baca via `get("set")`. |
| Jalur Premium selalu 502                 | `GEMINI_API_KEY` belum diisi asli — memang intended (fallback).          |
