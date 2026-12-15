/**
 * FITAI — FRONTEND APP
 * ====================
 * SPA sederhana (hash router) yang memakai seluruh endpoint /api/v1:
 *   users (list/get/put) · exercises (list/create) · workout-logs
 *   (create/get/statistik/nested) · recommendations/generate (Gemini)
 *
 * Pembagian isi file:
 *   1. util & state      5. halaman LOG
 *   2. tema & shell      6. halaman AI COACH
 *   3. router            7. halaman PROGRESS
 *   4. halaman AUTH      8. modal PROFIL
 */

/* ==================================================================== */
/* 1. UTIL & STATE                                                       */
/* ==================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const LS = { user: "fitai_user_id", theme: "fitai_theme" };
const HISTORY_PAGE_SIZE = 10;

const state = {
  user: null,
  pendingPremiumScroll: false,
  logs: [], // ringkasan: { id, tanggal, total_kalori, catatan }
  details: {}, // logId -> log lengkap (dengan exercises + kolom pivot)
  exercises: [],
  exerciseCache: {},
  exerciseFilters: { equipment: "", body_part: "", kategori: "", keyword: "", sort: "nama_latihan", order: "asc" },
  exerciseQueryKey: null,
  exerciseTotal: 0,
  exerciseRequest: 0,
  history: { from: "", to: "", keyword: "", equipment: "", body_part: "", sort: "tanggal", order: "desc", offset: 0 },
  draft: {
    selectedIds: [],
    exercisePlans: {},
    previewId: null,
    custom: false,
    namaCustom: "",
    customPlan: { sets: 3, target: 12, rest: 60 },
    weight: "",
  },
  workoutTimer: {
    active: false,
    phase: "exercise",
    remaining: 30,
    running: false,
    started: false,
    endsAt: null,
    currentIndex: 0,
    currentSet: 1,
    waiting: false,
    saving: false,
    plan: [],
  },
  coach: { durasi: 20, jumlahHari: 4, peralatan: [], customEquipment: "", goal: "", note: "", result: null, error: null },
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());
const parseISO = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00`);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const isPremiumActive = (user = state.user) =>
  Boolean(user?.is_premium) &&
  (!user.premium_expires_at || new Date(user.premium_expires_at) > new Date());

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Tue, Nov 3" */
const fmtDate = (d) => `${DAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
const fmtDateUpper = (d) => fmtDate(d).toUpperCase();

/** Sapaan sesuai jam perangkat. */
const greeting = () => {
  const h = new Date().getHours();
  if (h < 11) return "GOOD MORNING,";
  if (h < 15) return "GOOD AFTERNOON,";
  if (h < 19) return "GOOD EVENING,";
  return "GOOD NIGHT,";
};

const EMOJI_RULES = [
  ["curl", "🏋️"], ["squat", "🦵"], ["sumo", "🦵"], ["lunge", "🦵"], ["leg", "🦵"],
  ["bridge", "🍑"], ["glute", "🍑"], ["treadmill", "🏃"], ["lari", "🏃"], ["run", "🏃"],
  ["cardio", "🏃"], ["push", "💪"], ["bench", "💪"], ["plank", "⏱️"], ["core", "⏱️"],
  ["row", "🚣"], ["burpee", "🤸"], ["muscle", "💪"], ["dragon", "🐉"], ["band", "🎗️"],
  ["kettle", "🔔"], ["jump", "🦘"], ["yoga", "🧘"], ["sit", "🧎"], ["bike", "🚴"],
];
const exEmoji = (name) => {
  const n = String(name || "").toLowerCase();
  const hit = EMOJI_RULES.find(([k]) => n.includes(k));
  return hit ? hit[1] : "🏋️";
};

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const dayWord = (n) => (n === 1 ? "day" : "days");

/** Baris ringkas satu rincian: "3 × 12 reps" / "2 menit". */
const detailLabel = (d) => {
  const pivot = d.WorkoutDetail || d.workout_detail || {};
  const set = num(pivot.set, 1);
  if (pivot.repetition) return `${set} × ${pivot.repetition} reps`;
  if (pivot.durasi_detik) return `${set} × ${pivot.durasi_detik} detik`;
  if (pivot.durasi_menit) return `${set} × ${pivot.durasi_menit} menit`;
  return `${set} set`;
};

function toast(message, variant = "success") {
  const el = $("#fitToast");
  $("#fitToastBody").textContent = message;
  el.classList.remove("text-bg-success", "text-bg-danger", "text-bg-dark");
  el.classList.add(variant === "danger" ? "text-bg-danger" : variant === "info" ? "text-bg-dark" : "text-bg-success");
  bootstrap.Toast.getOrCreateInstance(el, { delay: 3200 }).show();
}

function showPremiumUpsell(reason = "Upgrade untuk membuka program latihan AI yang lebih personal.") {
  if (isPremiumActive()) return;
  $("#premiumUpsellReason").textContent = reason;
  bootstrap.Modal.getOrCreateInstance($("#modalPremiumUpgrade")).show();
}

function bindPremiumUpsell() {
  const modal = $("#modalPremiumUpgrade");
  $("#btnPremiumPlans").addEventListener("click", () => {
    state.pendingPremiumScroll = true;
  });
  modal.addEventListener("hidden.bs.modal", () => {
    if (!state.pendingPremiumScroll) return;
    if (currentRoute() === "home") {
      state.pendingPremiumScroll = false;
      $("#premiumUpgradeCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    location.hash = "#/home";
  });
}

const spinnerBlock = (label = "Memuat data…") =>
  `<div class="text-center py-5">
     <div class="spinner-border" role="status"></div>
     <p class="fit-mono mt-3 mb-0">${esc(label)}</p>
   </div>`;

const errorBlock = (message, retryLabel = "COBA LAGI") =>
  `<div class="fit-card text-center py-4">
     <div style="font-size:1.6rem">⚠️</div>
     <p class="mt-2 mb-3">${esc(message)}</p>
     <button class="btn fit-chip" id="btnRetry">${esc(retryLabel)}</button>
   </div>`;

/* ==================================================================== */
/* 2. TEMA & SHELL                                                       */
/* ==================================================================== */

const applyTheme = (theme) => {
  document.documentElement.setAttribute("data-bs-theme", theme);
  localStorage.setItem(LS.theme, theme);
  $("#themeIcon").textContent = theme === "dark" ? "🌙" : "☀️";
  $("#btnTheme").title = theme === "dark" ? "Ganti ke light mode" : "Ganti ke dark mode";
  $$(".fit-theme-opt").forEach((b) => b.classList.toggle("active", b.dataset.theme === theme));
};

const toggleTheme = () =>
  applyTheme(document.documentElement.getAttribute("data-bs-theme") === "dark" ? "light" : "dark");

const currentTheme = () => localStorage.getItem(LS.theme) || "dark"; // default: dark

function bindShell() {
  $("#btnTheme").addEventListener("click", toggleTheme);
  $("#btnSidebar").addEventListener("click", () => setSidebarOpen(true));
  $("#btnSidebarClose").addEventListener("click", () => setSidebarOpen(false));
  $("#sidebarOverlay").addEventListener("click", () => setSidebarOpen(false));
  $$("#desktopSidebar .nav-item").forEach((link) =>
    link.addEventListener("click", () => setSidebarOpen(false))
  );

  // Satu listener untuk semua aset demo: kalau file belum ada (404), coba
  // ekstensi berikutnya dari daftar kandidat, lalu jatuh ke placeholder.
  document.addEventListener(
    "error",
    (e) => {
      const el = e.target;
      if (el && el.classList && el.classList.contains("fit-demo-media")) demoMediaGagal(el);
    },
    true // error resource TIDAK bubble, jadi wajib pakai capture
  );
}

function setSidebarOpen(open) {
  const sidebar = $("#desktopSidebar");
  const overlay = $("#sidebarOverlay");
  const button = $("#btnSidebar");
  sidebar.classList.toggle("is-open", open);
  overlay.hidden = !open;
  document.body.classList.toggle("sidebar-open", open);
  button.setAttribute("aria-expanded", String(open));
}

let deferredPwaInstall = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPwaInstall = event;
  const installButton = $("#btnPwaInstall");
  if (installButton) installButton.hidden = false;
  toast("FITAI siap dipasang sebagai aplikasi");
});

window.addEventListener("appinstalled", () => {
  deferredPwaInstall = null;
  const installButton = $("#btnPwaInstall");
  if (installButton) installButton.hidden = true;
  toast("FITAI berhasil dipasang ✅");
});

$("#btnPwaInstall")?.addEventListener("click", async () => {
  if (!deferredPwaInstall) return;
  await deferredPwaInstall.prompt();
  await deferredPwaInstall.userChoice;
  deferredPwaInstall = null;
  $("#btnPwaInstall").hidden = true;
});

$("#btnPwaUpdate")?.addEventListener("click", () => {
  navigator.serviceWorker.getRegistration().then((registration) => {
    registration?.waiting?.postMessage({ type: "SKIP_WAITING" });
  });
});

// Saat instalasi pertama, jangan putus pengecekan pembayaran yang sedang berjalan.
if (navigator.serviceWorker) {
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (controlled) window.location.reload();
    controlled = true;
  });
}

function updateTopbar() {
  $("#topbarActions").hidden = !state.user;
  if (!state.user) return;
  const isAdmin = state.user.role === "admin";
  $("#avatarLetter").textContent = (state.user.username || state.user.nama || "F").slice(0, 1).toUpperCase();
  $("#topStreak").textContent = hitungStreak(state.logs);
  $$(".admin-only").forEach((item) => {
    item.hidden = !isAdmin;
  });
  $$(".user-only").forEach((item) => {
    item.hidden = isAdmin;
  });
  $("#topStreak").parentElement.hidden = isAdmin;
}

/* ==================================================================== */
/* 3. ROUTER                                                             */
/* ==================================================================== */

const ROUTES = {
  home: renderHome,
  log: renderLog,
  coach: renderCoach,
  progress: renderProgress,
  admin: renderAdmin,
};

const currentRoute = () => {
  const raw = (location.hash || "#/home").replace(/^#\/?/, "").split("?")[0];
  const routeName = raw.startsWith("admin/") ? "admin" : raw;
  return ROUTES[routeName] ? routeName : "home";
};

async function renderRoute() {
  const route = currentRoute();
  if (state.user?.role === "admin" && route !== "admin") {
    location.hash = "#/admin/dashboard";
    return;
  }
  $$("#bottomnav .nav-item").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  $$("#desktopSidebar .nav-item").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  const app = $("#app");
  app.innerHTML = spinnerBlock();
  window.scrollTo({ top: 0, behavior: "smooth" });
  try {
    await ROUTES[route](app);
    if (state.pendingPremiumScroll && $("#premiumUpgradeCard")) {
      state.pendingPremiumScroll = false;
      $("#premiumUpgradeCard").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  } catch (err) {
    app.innerHTML = errorBlock(err.message || "Gagal memuat halaman");
    $("#btnRetry")?.addEventListener("click", renderRoute);
  }
}

/* ==================================================================== */
/* DATA ACCESS                                                           */
/* ==================================================================== */

/** Muat user + seluruh log ringkasnya (endpoint GET /users/:id sudah include). */
async function loadUser(id) {
  const res = await api.getUser(id);
  state.user = res.data;
  state.logs = res.data.workout_logs || [];
  state.details = {};
  $("#bottomnav").hidden = false;
  $("#btnSidebar").hidden = false;
  updateTopbar();
}

async function refreshLogs() {
  const res = await api.getUser(state.user.id);
  state.user = res.data;
  state.logs = res.data.workout_logs || [];
  updateTopbar();
}

/** Log lengkap (dengan exercises + kolom pivot), di-cache per id. */
async function logDetail(logId) {
  if (!state.details[logId]) {
    const res = await api.getLog(logId);
    state.details[logId] = res.data;
  }
  return state.details[logId];
}

const logsOnDate = (iso) => state.logs.filter((l) => String(l.tanggal).slice(0, 10) === iso);

/** Sesi berturut-turut sampai hari ini (hari tanpa log memutus rantai). */
function hitungStreak(logs) {
  const dates = new Set(logs.map((l) => String(l.tanggal).slice(0, 10)));
  let cursor = new Date();
  if (!dates.has(toISO(cursor))) cursor = addDays(cursor, -1); // hari ini boleh belum mencatat
  let streak = 0;
  while (dates.has(toISO(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Group log per tanggal, terbaru dulu: [{ iso, date, logs:[...] }] */
function groupByDate(logs) {
  const map = new Map();
  logs.forEach((l) => {
    const iso = String(l.tanggal).slice(0, 10);
    if (!map.has(iso)) map.set(iso, []);
    map.get(iso).push(l);
  });
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([iso, rows]) => ({ iso, date: parseISO(iso), logs: rows }));
}

/* ==================================================================== */
/* 4. HALAMAN AUTH (login / daftar)                                      */
/* ==================================================================== */

// Kredensial akun CONTOH yang berasal dari sql/seed.sql. Fungsinya hanya
// mempercepat uji coba (mengetik manual tetap bebas); kalau seed diubah atau
// password diganti, tombol ini tinggal memperbarui daftar di bawah.
const AKUN_CONTOH = [
  { email: "sari@test.com", password: "password123", label: "SARI · PREMIUM" },
  { email: "andi@test.com", password: "rahasia123", label: "ANDI · FREE" },
  { email: "bima@test.com", password: "rahasia123", label: "BIMA · FREE" },
];

/** Kumpulkan pesan Joi per field menjadi satu baris; fallback ke pesan umum. */
function pesanValidasi(err) {
  const perField = err.errors && Object.values(err.errors).flat().join(" · ");
  return perField || err.message || "Terjadi kesalahan";
}

function alertAuth(pesan, jenis = "danger") {
  return `<div class="alert alert-${jenis} py-2 mb-3" style="font-size:.85rem" role="alert">${esc(
    pesan
  )}</div>`;
}

function renderAuth(message, tab = "login") {
  updateTopbar();
  $("#bottomnav").hidden = true;
  $("#btnSidebar").hidden = true;
  setSidebarOpen(false);
  const app = $("#app");
  app.innerHTML = `
    <div class="fit-auth">
      <p class="fit-mono mb-1">${tab === "login" ? "MASUK KE" : "BUAT AKUN BARU DI"}</p>
      <h1 class="fit-display fit-page-title mb-3">FITAI</h1>

      <div class="d-flex gap-2 mb-3" role="tablist" aria-label="Masuk atau daftar">
        <button type="button" class="btn fit-chip ${tab === "login" ? "active" : ""}"
                role="tab" aria-selected="${tab === "login"}" data-authtab="login">MASUK</button>
        <button type="button" class="btn fit-chip ${tab === "register" ? "active" : ""}"
                role="tab" aria-selected="${tab === "register"}" data-authtab="register">DAFTAR</button>
      </div>

      <div id="authMessage">${message ? alertAuth(message) : ""}</div>
      <div id="authForm"></div>
    </div>`;

  $$("[data-authtab]").forEach((b) =>
    b.addEventListener("click", () => renderAuth(null, b.dataset.authtab))
  );

  if (tab === "login") tampilFormLogin();
  else tampilFormRegister();
}

function templateKredensial(nama, tipe, placeholder, autocomplete, extra = "") {
  const password = tipe === "password";
  return `
    <label class="fit-mono form-label" for="${nama}">${nama.toUpperCase()}</label>
    <div class="position-relative">
      <input class="form-control fit-input ${password ? "pe-5" : ""}" id="${nama}" name="${nama}" type="${tipe}"
             placeholder="${placeholder}" autocomplete="${autocomplete}" ${extra} />
      ${
        password
          ? `<button type="button" class="fit-input-toggle" data-lihat-password aria-pressed="false"
                   aria-label="Tampilkan atau sembunyikan ${nama}">👁</button>`
          : ""
      }
    </div>`;
}

/* ------------------------------- LOGIN ------------------------------- */
function tampilFormLogin() {
  $("#authForm").innerHTML = `
    <div class="fit-card">
      <form id="formLogin" novalidate>
        ${templateKredensial("email", "email", "email@contoh.com", "username", "required")}
        <div class="mt-3">${templateKredensial("password", "password", "••••••••", "current-password", "required")}</div>
        <button class="btn fit-btn-primary mt-3" type="submit">MASUK</button>
      </form>
    </div>

    <div class="fit-card mt-3">
      <div class="fit-mono mb-2" style="font-size:.62rem">ATAU PAKAI AKUN CONTOH (SEED)</div>
      <div class="d-flex flex-wrap gap-2">
        ${AKUN_CONTOH.map(
          (a) => `<button type="button" class="btn fit-chip py-0 px-2" data-isi-kredensial
                       data-email="${esc(a.email)}" data-password="${esc(a.password)}">${esc(a.label)}</button>`
        ).join("")}
      </div>
      <p class="fit-auth-note mt-2 mb-0">Klik untuk mengisi otomatis, lalu tekan MASUK.</p>
    </div>`;

  const form = $("#formLogin");
  bindSakelarPassword(form);

  $$("[data-isi-kredensial]").forEach((b) =>
    b.addEventListener("click", () => {
      form.email.value = b.dataset.email;
      form.password.value = b.dataset.password;
      form.password.focus();
    })
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("[type=submit]");
    const body = Object.fromEntries(new FormData(form).entries());
    await kirimAuth(form, btn, "MASUK", () => api.login(body));
  });
}

/* ----------------------------- REGISTER ---------------------------- */
function tampilFormRegister() {
  $("#authForm").innerHTML = `
    <div class="fit-card">
      <form id="formRegister" novalidate>
        <div class="row g-2">
          <div class="col-6">
            <label class="fit-mono form-label" for="nama">NAMA</label>
            <input class="form-control fit-input" id="nama" name="nama" placeholder="Nama Lengkap"
                   minlength="3" maxlength="100" autocomplete="name" required />
          </div>
          <div class="col-6">
            <label class="fit-mono form-label" for="username">USERNAME</label>
            <input class="form-control fit-input" id="username" name="username" placeholder="opsional"
                   minlength="3" maxlength="50" autocomplete="username" />
          </div>
        </div>

        <div class="mt-3">${templateKredensial("email", "email", "email@contoh.com", "username", "required")}</div>
        <div class="mt-3">${templateKredensial("password", "password", "min. 8 karakter", "new-password", "minlength='8' required")}</div>
        <div class="mt-3">${templateKredensial("konfirmasi", "password", "sama seperti di atas", "new-password", "required")}</div>

        <button class="btn fit-btn-primary mt-3" type="submit">DAFTAR &amp; MASUK</button>
        <p class="fit-auth-note mt-3 mb-0">
          Username boleh dikosongkan — otomatis diambil dari prefix email.
          Berat, tinggi, umur, dan gender diisi kemudian lewat menu profil.
          Akun baru selalu mulai sebagai <code>FREE</code>.
        </p>
      </form>
    </div>`;

  const form = $("#formRegister");
  bindSakelarPassword(form);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Cek cocok di klien lebih dulu: hemat satu round-trip ke server.
    const { email, nama, username, password, konfirmasi } = Object.fromEntries(
      new FormData(form).entries()
    );
    if (password !== konfirmasi) {
      tampilkanAuthError(form, "Field konfirmasi password harus sama dengan password");
      return;
    }

    const btn = form.querySelector("[type=submit]");
    const body = { nama, email, password };
    if (username) body.username = username; // backend menurunkan dari email bila kosong
    await kirimAuth(form, btn, "DAFTAR & MASUK", () => api.register(body));
  });
}

/* ------------------------- UTIL PENGIRIMAN AUTH --------------------- */
/** Sakelar 👁 pada semua field password di dalam satu form. */
function bindSakelarPassword(form) {
  $$("[data-lihat-password]", form).forEach((tombol) => {
    tombol.addEventListener("click", () => {
      const input = tombol.previousElementSibling;
      const tampil = input.type === "password";
      input.type = tampil ? "text" : "password";
      tombol.setAttribute("aria-pressed", String(tampil));
      tombol.textContent = tampil ? "🙈" : "👁";
      input.focus();
    });
  });
}

function tampilkanAuthError(form, pesan) {
  $("#authMessage").innerHTML = alertAuth(pesan);
  $("#authMessage").scrollIntoView({ block: "nearest" });
  form.querySelector("[type=submit]")?.focus();
}

/** Kirim form auth; sukses = langsung masuk, gagal = pesan per field. */
async function kirimAuth(form, btn, labelAwal, panggilApi) {
  $("#authMessage").innerHTML = "";
  btn.disabled = true;
  btn.textContent = "MEMERIKSA…";
  try {
    const res = await panggilApi();
    await masukUser(res.data.id); // toast sambutan sudah ada di masukUser()
    return res;
  } catch (err) {
    tampilkanAuthError(form, err.status === 401 ? err.message : pesanValidasi(err));
    btn.disabled = false;
    btn.textContent = labelAwal;
  }
}

async function masukUser(id) {
  localStorage.setItem(LS.user, String(id));
  // Draft LOG & hasil coach milik akun sebelumnya tidak boleh ikut ke akun baru.
  state.draft = {
    selectedIds: [],
    exercisePlans: {},
    previewId: null,
    custom: false,
    namaCustom: "",
    customPlan: { sets: 3, target: 12, rest: 60 },
    weight: "",
  };
  state.coach = {
    durasi: 20,
    jumlahHari: 4,
    peralatan: [],
    customEquipment: "",
    note: "",
    result: null,
    error: null,
  };
  await loadUser(id);
  // renderRoute dipanggil langsung, hindari permintaan ganda dari hashchange.
  history.replaceState(null, "", state.user.role === "admin" ? "#/admin/dashboard" : "#/home");
  await renderRoute();
  toast(`Halo, ${state.user.username || state.user.nama}! 👋`);
}

/* ==================================================================== */
/* 5. HALAMAN HOME                                                       */
/* ==================================================================== */

async function renderHome(app) {
  const u = state.user;
  const premium = isPremiumActive(u);
  const activePlans = u.role === "user" && !premium ? await api.listActivePricingPlans() : { data: [] };
  const today = todayISO();
  const nama = (u.username || u.nama || "athlete").toUpperCase();

  const totalSesi = state.logs.length;
  const tujuhHari = [...Array(7)].map((_, i) => toISO(addDays(new Date(), i - 6)));
  const hariAktif = new Set(state.logs.map((l) => String(l.tanggal).slice(0, 10)));
  const thisWeek = tujuhHari.filter((d) => hariAktif.has(d)).length;
  const kaloriHariIni = logsOnDate(today).reduce((s, l) => s + num(l.total_kalori), 0);
  const caloriesLastSevenDays = state.logs
    .filter((log) => tujuhHari.includes(String(log.tanggal).slice(0, 10)))
    .reduce((sum, log) => sum + num(log.total_kalori), 0);

  const groups = groupByDate(state.logs).slice(0, 3);
  for (const g of groups) {
    g.exercises = (await Promise.all(g.logs.map((l) => logDetail(l.id)))).flatMap((d) => d.exercises || []);
  }

  const berat = num(u.berat_badan);
  const tinggi = num(u.tinggi_badan);
  const umur = num(u.umur);
  const weeklyActivityTarget = umur >= 18 && berat > 0 ? Math.round(3.5 * berat * (150 / 60)) : 0;
  const weeklyActivityProgress = weeklyActivityTarget
    ? Math.min((caloriesLastSevenDays / weeklyActivityTarget) * 100, 100)
    : 0;

  app.innerHTML = `
    <section class="fit-hero">
      <div>
        <p class="fit-mono mb-1">${greeting()}</p>
        <h1 class="fit-display fit-page-title">${esc(nama)}</h1>
      </div>
      <div class="text-end">
        <p class="fit-mono mb-1">TODAY</p>
        <div class="fit-display" style="font-size:1rem;color:var(--fit-lime)">${fmtDateUpper(new Date())}</div>
      </div>
    </section>

    <div class="d-flex justify-content-end mb-2">
      <div class="d-flex gap-1">
        <button class="btn fit-chip fit-theme-opt" data-theme="dark">🌙 DARK</button>
        <button class="btn fit-chip fit-theme-opt" data-theme="light">☀️ LIGHT</button>
      </div>
    </div>

    <div class="fit-streak-card mb-2">
      <div>
        <p class="fit-mono mb-1">CURRENT STREAK</p>
        <div class="fit-streak-value">${hitungStreak(state.logs)} <span style="font-size:1rem">${dayWord(hitungStreak(state.logs))}</span></div>
      </div>
      <div class="fit-streak-fire">🔥</div>
    </div>

    <div class="fit-stat-grid">
      <div class="fit-stat">
        <p class="fit-mono mb-1">TOTAL SESSIONS</p>
        <div class="fit-stat-value">${totalSesi}</div>
      </div>
      <div class="fit-stat ${thisWeek ? "fit-card-accent" : ""}">
        <p class="fit-mono mb-1">THIS WEEK</p>
        <div class="fit-stat-value" style="color:var(--fit-lime)">${thisWeek} <span class="fit-stat-unit">${dayWord(thisWeek)}</span></div>
      </div>
      <div class="fit-stat">
        <p class="fit-mono mb-1">TODAY</p>
        <div class="fit-stat-value">${Math.round(kaloriHariIni)} <span class="fit-stat-unit">kcal</span></div>
      </div>
    </div>

    ${u.role === "user" ? `<section class="fit-card mt-3">
      <p class="fit-mono mb-1">ESTIMASI AKTIVITAS 7 HARI</p>
      ${weeklyActivityTarget ? `<div class="d-flex justify-content-between align-items-baseline">
        <strong>${Math.round(caloriesLastSevenDays)} / ${weeklyActivityTarget} kcal</strong>
        <span class="fit-mono">${Math.round(weeklyActivityProgress)}%</span>
      </div>
      <div class="fit-bar mt-2"><span style="width:${weeklyActivityProgress}%"></span></div>
      <p class="fit-mono mt-2 mb-0" style="font-size:.62rem">Acuan umum dewasa: 150 menit aktivitas moderat/minggu (asumsi 3.5 MET; kcal = MET × berat × jam). Estimasi log dan bukan target medis personal.</p>` : `<p class="fit-mono mb-0">Target estimasi umum hanya ditampilkan untuk pengguna dewasa dengan berat badan terisi. Total kcal latihan tetap tersedia di Progress.</p>`}
    </section>` : ""}

    <h2 class="fit-section-title">Weekly Activity</h2>
    <div class="fit-week-grid">
      ${tujuhHari
        .map((iso) => {
          const d = parseISO(iso);
          const aktif = hariAktif.has(iso);
          const isToday = iso === today;
          return `<div>
            <div class="fit-week-cell ${aktif ? "is-active" : ""} ${isToday ? "is-today" : ""}" title="${fmtDate(d)}${aktif ? " · aktif" : ""}"></div>
            <span class="fit-week-label">${DAY_SHORT[d.getDay()]}</span>
          </div>`;
        })
        .join("")}
    </div>

    <h2 class="fit-section-title">Body Metrics</h2>
    <div class="fit-metric-grid">
      <div class="fit-card">
        <p class="fit-mono mb-1">WEIGHT</p>
        <div class="fit-stat-value">${berat || "—"} <span class="fit-stat-unit">kg</span></div>
        <div class="fit-bar"><span style="width:${berat ? Math.min((berat / 150) * 100, 100) : 0}%"></span></div>
      </div>
      <div class="fit-card">
        <p class="fit-mono mb-1">HEIGHT</p>
        <div class="fit-stat-value">${tinggi || "—"} <span class="fit-stat-unit">cm</span></div>
        <div class="fit-bar is-orange"><span style="width:${tinggi ? Math.min((tinggi / 200) * 100, 100) : 0}%"></span></div>
      </div>
    </div>
    <p class="fit-mono mt-2" style="font-size:.65rem">
      ${u.gender ? `GENDER: ${esc(u.gender).toUpperCase()}` : "GENDER: BELUM DIISI"} · UMUR: ${umur || "—"} · ${premium ? `PREMIUM ✦${u.premium_expires_at ? ` · BERAKHIR ${esc(String(u.premium_expires_at).slice(0, 10))}` : ""}` : "FREE"}
    </p>

    ${u.role === "user" && !premium ? `<section class="fit-card mt-3" id="premiumUpgradeCard">
      <p class="fit-mono mb-1">UPGRADE KE PREMIUM</p>
      <p class="mb-2">Buka rekomendasi AI dan pemetaan equipment custom.</p>
      ${activePlans.data.length ? `<div class="d-flex flex-wrap gap-2">
        <select id="premiumPlanSelect" class="form-select fit-input flex-fill">${activePlans.data.map((plan) => `<option value="${plan.id}">${esc(plan.name)} · Rp${num(plan.price)} · ${num(plan.duration_days)} hari</option>`).join("")}</select>
        <button class="btn fit-btn-primary" id="btnSubscribe">PILIH PAKET</button>
      </div>` : `<p class="fit-mono mb-0">Belum ada paket aktif.</p>`}
      <button class="btn fit-chip mt-2" id="btnCheckPayment">CEK STATUS PEMBAYARAN</button>
      <p class="small mt-2 mb-0" id="paymentMessage" role="status"></p>
    </section>` : ""}

    <h2 class="fit-section-title">Recent Sessions</h2>
    <div id="homeRecent">
      ${
        groups.length
          ? groups
              .map(
                (g) => `<div class="fit-list-item">
                  <div>
                    <div class="fit-display" style="font-size:.9rem">${fmtDateUpper(g.date)}</div>
                    <div class="fit-mono">${g.exercises.length || g.logs.length} exercises · ${Math.round(
                  g.logs.reduce((s, l) => s + num(l.total_kalori), 0)
                )} kcal</div>
                  </div>
                  <div class="fit-emoji-row">${
                    g.exercises.slice(0, 3).map((e) => exEmoji(e.nama_latihan)).join("") || "💪"
                  }</div>
                </div>`
              )
              .join("")
          : `<div class="fit-card text-center py-4">
               <p class="fit-mono mb-2">BELUM ADA LATIHAN TERCATAT</p>
               <a href="#/log" class="btn fit-chip">+ CATAT SEKARANG</a>
             </div>`
      }
    </div>

    <div class="d-flex gap-2 mt-4">
      <a href="#/log" class="btn fit-btn-primary flex-fill">+ LOG WORKOUT</a>
      <a href="#/coach" class="btn fit-chip flex-fill">✦ AI COACH</a>
    </div>`;

  $$(".fit-theme-opt").forEach((b) => b.addEventListener("click", () => applyTheme(b.dataset.theme)));
  $("#btnSubscribe")?.addEventListener("click", startPremiumCheckout);
  $("#btnCheckPayment")?.addEventListener("click", () => checkPremiumPayment(true));
  applyTheme(currentTheme());
  if ($("#btnCheckPayment")) checkPremiumPayment();
}

async function checkPremiumPayment(manual = false) {
  const button = $("#btnCheckPayment");
  if (!button || button.disabled) return;
  const subscribe = $("#btnSubscribe");
  const message = $("#paymentMessage");
  const user = state.user;
  button.disabled = true;
  if (subscribe) subscribe.disabled = true;
  message.textContent = "Memeriksa pembayaran…";
  try {
    const result = await api.syncPayment();
    if (state.user !== user || result.data.user_id !== user.id) return;
    if (result.data.is_premium) {
      user.is_premium = true;
      user.premium_expires_at = result.data.premium_expires_at;
      toast("Premium aktif! Fitur Premium sudah bisa digunakan.");
      if (currentRoute() === "home") await renderRoute();
    } else {
      message.textContent = manual || result.data.has_pending_payment ? result.message : "";
    }
  } catch (err) {
    message.textContent = err.message;
  } finally {
    button.disabled = false;
    if (subscribe) subscribe.disabled = false;
  }
}

// Tombol Kembali dari Snap bisa memulihkan halaman tanpa DOMContentLoaded.
window.addEventListener("pageshow", (event) => {
  if (event.persisted && state.user && currentRoute() === "home") renderRoute();
});

async function startPremiumCheckout() {
  const button = $("#btnSubscribe");
  if (!button) return;
  button.disabled = true;
  $("#btnCheckPayment").disabled = true;
  const originalLabel = button.textContent;
  button.textContent = "MEMBUAT TRANSAKSI…";
  try {
    const planId = Number($("#premiumPlanSelect").value);
    const result = await api.createPaymentTransaction(planId);
    if (!result.data?.redirect_url) throw new Error("URL pembayaran tidak diterima dari Midtrans");
    window.location.assign(result.data.redirect_url);
  } catch (err) {
    toast(err.message, "danger");
    button.disabled = false;
    const check = $("#btnCheckPayment");
    if (check) check.disabled = false;
    button.textContent = originalLabel;
  }
}

/* ==================================================================== */
/* 5b. HALAMAN LOG                                                       */
/* ==================================================================== */

const KATEGORI_CUSTOM = "full body";
const KALORI_CUSTOM = 7;
const EQUIPMENT_FILTER_OPTIONS = [
  ["bodyweight", "Tanpa alat"],
  ["dumbbell", "Dumbbell"],
  ["barbell", "Barbell"],
  ["treadmill", "Treadmill"],
  ["resistance_band", "Resistance band"],
  ["kettlebell", "Kettlebell"],
  ["rings", "Rings"],
  ["other", "Lainnya"],
];
const BODY_PART_FILTER_OPTIONS = [
  ["chest", "Dada"],
  ["back", "Punggung"],
  ["shoulders", "Bahu"],
  ["arms", "Lengan"],
  ["core", "Core"],
  ["glutes", "Glutes"],
  ["legs", "Kaki"],
  ["cardio", "Kardio"],
  ["full body", "Seluruh tubuh"],
];

const labelEquipment = (value) =>
  EQUIPMENT_FILTER_OPTIONS.find(([key]) => key === value)?.[1] || value || "Tanpa alat";
const labelBodyPart = (value) =>
  BODY_PART_FILTER_OPTIONS.find(([key]) => key === value)?.[1] || value || "Seluruh tubuh";

/* --------------------------------------------------------------------------
 * RAK CONTOH GERAKAN (GIF / VIDEO)
 * Peta aset & konvensi nama file: public/js/demo-assets.js + public/assets/demo/
 * ------------------------------------------------------------------------ */

/** Gerakan yang sedang ditampilkan di rak demo. */
function previewDemo() {
  const d = state.draft;
  if (d.custom) return { id: null, nama_latihan: d.namaCustom || "" };
  const id = d.previewId ?? d.selectedIds[d.selectedIds.length - 1];
  return state.exercises.find((e) => e.id === Number(id))
    || state.exerciseCache[id]
    || state.exercises[0]
    || null;
}

function templateDemoHead(nama) {
  return `
    <div class="fit-demo-head">
      <div class="fit-demo-name">${esc(nama || "PILIH GERAKAN UNTUK MELIHAT CONTOH")}</div>
      <button type="button" class="btn fit-chip py-0 px-2" id="btnDemoPerbesar">PERBESAR</button>
    </div>`;
}

/** Shell sinkron (dipakai saat render halaman); isinya diisi perbaruiDemoPanel(). */
function templateDemoPanel() {
  const ex = previewDemo();
  return `${templateDemoHead(ex?.nama_latihan || "")}${templateDemoLoading()}`;
}

function templateDemoLoading() {
  return `
    <div class="fit-demo-media-wrap is-loading">
      <div class="fit-demo-empty"><p class="fit-mono mb-0">MEMUAT CONTOH…</p></div>
    </div>`;
}

let demoPanelToken = 0;
let demoModalToken = 0;

/** Isi ulang hanya rak demo (tanpa render ulang seluruh halaman). */
async function perbaruiDemoPanel() {
  const panel = $("#demoPanel");
  if (!panel) return;
  const nama = previewDemo()?.nama_latihan || "";
  const token = ++demoPanelToken;
  let media;
  try {
    media = await isiDemo(nama, { exercise: previewDemo() });
  } catch (error) {
    if (token !== demoPanelToken || $("#demoPanel") !== panel) return;
    panel.innerHTML = `${templateDemoHead(nama)}${templateDemoLoadError(nama)}`;
    toast(error.message || "Gagal memuat media gerakan.", "danger");
    return;
  }
  // Abaikan hasil lama bila pengguna sudah pindah pilihan / pindah halaman.
  if (token !== demoPanelToken || $("#demoPanel") !== panel) return;
  panel.innerHTML = `${templateDemoHead(nama)}${media}`;
}

/** File gagal dimuat: coba kandidat ekstensi lain, terakhir baru placeholder. */
function demoMediaGagal(el) {
  const wrap = el.closest(".fit-demo-media-wrap");
  if (!wrap) return;

  const kandidat = (wrap.dataset.kandidat || "").split(",").filter(Boolean);
  const sisa = kandidat.slice(kandidat.indexOf(el.getAttribute("src") || "") + 1);

  if (sisa.length > 0) {
    const src = sisa[0];
    if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(src)) {
      const video = document.createElement("video");
      video.className = "fit-demo-media";
      video.src = src;
      video.controls = true;
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      el.replaceWith(video);
    } else {
      el.src = src; // bila masih 404, listener error memanggil fungsi ini lagi
    }
    return;
  }

  const nama = wrap.dataset.demoNama || "";
  wrap.outerHTML = templateDemoPlaceholder(nama, exEmoji(nama), demoSlug(nama));
}

let demoModalInstance = null;

function templateModalDemo(nama, media) {
  return `
    ${media}
    <p class="fit-mono mt-2 mb-0" style="font-size:.62rem">VOLUME DITULIS DI FORM LOG</p>`;
}

async function bukaDemoModal(ex) {
  if (!ex) return;
  const nama = ex.nama_latihan || "";
  $("#modalDemoLabel").textContent = nama || "Custom";
  $("#modalDemoBody").innerHTML = templateModalDemo(nama, templateDemoLoading());

  const btnPilih = $("#modalDemoPick");
  btnPilih.dataset.id = ex.id || "";
  btnPilih.dataset.nama = nama;
  btnPilih.hidden = !ex.id;
  btnPilih.textContent = state.draft.selectedIds.includes(ex.id)
    ? "✓ TERPILIH · BATAL"
    : "+ PILIH GERAKAN INI";

  demoModalInstance = demoModalInstance || new bootstrap.Modal($("#modalDemo"));
  demoModalInstance.show();

  const token = ++demoModalToken;
  let media;
  try {
    media = await isiDemo(nama, { besar: true, exercise: ex });
  } catch (error) {
    if (token !== demoModalToken) return;
    $("#modalDemoBody").innerHTML = templateModalDemo(nama, templateDemoLoadError(nama));
    toast(error.message || "Gagal memuat media gerakan.", "danger");
    return;
  }
  // Token khusus modal: hasil lama dibuang hanya bila modal sudah dibuka lagi.
  if (token !== demoModalToken) return;
  $("#modalDemoBody").innerHTML = templateModalDemo(nama, media);
}

function bindDemoModal() {
  $("#modalDemoPick").addEventListener("click", (e) => {
    const id = Number(e.currentTarget.dataset.id);
    if (!id) return;

    if (state.draft.selectedIds.includes(id)) {
      state.draft.selectedIds = state.draft.selectedIds.filter((x) => x !== id);
      delete state.draft.exercisePlans[id];
    } else {
      state.draft.selectedIds = [...state.draft.selectedIds, id];
      const exercise = state.exerciseCache[id] || state.exercises.find((item) => item.id === id);
      state.draft.exercisePlans[id] = exercise?.mode_latihan === "timed"
        ? { sets: 4, target: 30, rest: 60 }
        : { sets: 3, target: 12, rest: 60 };
      state.draft.previewId = id;
      state.draft.custom = false; // kembalikan katalog agar pilihan terlihat
    }
    e.currentTarget.blur(); // hindari fokus terjebak di dalam modal
    demoModalInstance?.hide();
    renderRoute();
  });
}

let workoutTimerInterval = null;

const durasiTimer = (seconds) => `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;

const exerciseTimer = () => {
  const timer = state.workoutTimer;
  return timer.plan[timer.currentIndex];
};

function renderWorkoutTimer() {
  const timer = state.workoutTimer;
  if (!timer.active) return;
  const exercise = exerciseTimer();
  const phase = $("#guidedWorkoutPhase");
  if (!exercise || !phase) return;
  const isRest = timer.phase === "break";
  const isTimed = exercise.mode === "timed";
  const finalSet = timer.currentSet >= exercise.sets;
  const lastExercise = timer.currentIndex === timer.plan.length - 1;
  const stepText = isRest
    ? finalSet
      ? lastExercise ? "SESI SELESAI" : `BERIKUTNYA: ${timer.plan[timer.currentIndex + 1].name}`
      : `SET ${timer.currentSet + 1} / ${exercise.sets}`
    : `SET ${timer.currentSet} / ${exercise.sets}`;

  $("#guidedWorkoutLabel").textContent = exercise.name;
  $("#guidedWorkoutPhase").textContent = isRest ? "ISTIRAHAT" : isTimed ? "GERAKAN · TIMER" : "GERAKAN · REPETISI";
  $("#guidedWorkoutProgress").textContent = `${timer.currentIndex + 1} / ${timer.plan.length} GERAKAN · ${stepText}`;
  $("#guidedWorkoutDisplay").textContent = isRest
    ? durasiTimer(timer.remaining)
    : isTimed
      ? durasiTimer(timer.running || timer.waiting ? timer.remaining : exercise.target)
      : `${exercise.target} REP`;
  $("#guidedWorkoutStatus").textContent = isRest
    ? timer.running ? "ISTIRAHAT BERJALAN" : timer.waiting ? "ISTIRAHAT SELESAI · LANJUTKAN" : "ISTIRAHAT"
    : isTimed
      ? timer.running ? "TIMER BERJALAN" : timer.waiting ? "WAKTU SET SELESAI" : "TEKAN SAAT SIAP"
      : "SELESAIKAN REPETISI, LALU TANDAI SET";

  const action = $("#btnGuidedAction");
  action.hidden = isRest || isTimed;
  action.disabled = timer.running || timer.waiting;
  action.textContent = "SET SELESAI · MULAI ISTIRAHAT";

  const start = $("#btnGuidedStart");
  start.hidden = isRest || !isTimed || timer.running || timer.waiting || timer.started;
  start.textContent = "MULAI TIMER SET";

  const advance = $("#btnGuidedAdvance");
  advance.hidden = !timer.waiting;
  advance.disabled = !timer.waiting || timer.saving;
  advance.textContent = timer.saving ? "MENYIMPAN LOG…" : isRest
    ? finalSet
      ? lastExercise ? "SELESAI & SIMPAN LOG" : `LANJUT · ${timer.plan[timer.currentIndex + 1].name}`
      : `LANJUT KE SET ${timer.currentSet + 1}`
    : "MULAI ISTIRAHAT";
  $("#btnGuidedPause").hidden = timer.waiting || !timer.started;
  $("#btnGuidedPause").textContent = timer.running ? "JEDA" : "LANJUTKAN TIMER";
  $("#btnGuidedCancel").disabled = timer.saving;
  $("#btnGuidedClose").disabled = timer.saving;
}

async function muatDemoLatihanTerpandu() {
  const exercise = exerciseTimer();
  const container = $("#guidedWorkoutDemo");
  if (!exercise || !container) return;
  const token = `${exercise.id ?? "custom"}-${exercise.name}`;
  if (container.dataset.exercise === token) return;
  container.dataset.exercise = token;
  container.innerHTML = templateDemoLoading();
  const media = await isiDemo(exercise.name, { besar: true, exercise });
  if (container.dataset.exercise === token && state.workoutTimer.active) container.innerHTML = media;
}

function bukaWorkoutTerpandu() {
  const modalElement = $("#guidedWorkoutModal");
  if (!modalElement) return;
  bootstrap.Modal.getOrCreateInstance(modalElement, { backdrop: "static", keyboard: false }).show();
  renderWorkoutTimer();
  muatDemoLatihanTerpandu();
}

function hentikanTimerWorkout() {
  if (workoutTimerInterval) clearInterval(workoutTimerInterval);
  workoutTimerInterval = null;
}

function perbaruiTimerWorkout() {
  const timer = state.workoutTimer;
  if (!timer.running || !timer.endsAt) return;
  timer.remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
  if (timer.remaining === 0) {
    timer.running = false;
    timer.endsAt = null;
    timer.waiting = true;
    hentikanTimerWorkout();
    toast(timer.phase === "exercise" ? "Waktu set selesai 💪" : "Waktu istirahat selesai 🔥", "info");
  }
  renderWorkoutTimer();
}

function mulaiFaseWorkout(phase) {
  const timer = state.workoutTimer;
  timer.phase = phase;
  timer.waiting = false;
  timer.saving = false;
  timer.remaining = phase === "exercise" ? exerciseTimer().target : exerciseTimer().rest;
  timer.running = true;
  timer.started = true;
  timer.endsAt = Date.now() + timer.remaining * 1000;
  hentikanTimerWorkout();
  workoutTimerInterval = setInterval(perbaruiTimerWorkout, 250);
  renderWorkoutTimer();
}

function mulaiAtauJedaTimer() {
  const timer = state.workoutTimer;
  if (!timer.active || timer.waiting) return;
  if (timer.running) {
    perbaruiTimerWorkout();
    if (!timer.running) return;
    timer.running = false;
    timer.endsAt = null;
    hentikanTimerWorkout();
    renderWorkoutTimer();
    return;
  }

  timer.running = true;
  timer.started = true;
  timer.endsAt = Date.now() + timer.remaining * 1000;
  hentikanTimerWorkout();
  workoutTimerInterval = setInterval(perbaruiTimerWorkout, 250);
  renderWorkoutTimer();
}

function mulaiTimerSet() {
  const timer = state.workoutTimer;
  if (!timer.active || timer.phase !== "exercise" || exerciseTimer().mode !== "timed" || timer.waiting) return;
  mulaiAtauJedaTimer();
}

function tandaiSetSelesai(app) {
  const timer = state.workoutTimer;
  if (!timer.active || timer.phase !== "exercise" || timer.running || timer.waiting) return;
  mulaiFaseWorkout("break");
}

function mulaiLatihanWorkout(app) {
  const draft = state.draft;
  const timer = state.workoutTimer;
  const plan = draft.selectedIds
    .map((id) => state.exerciseCache[id] || state.exercises.find((exercise) => exercise.id === id))
    .filter(Boolean)
    .map((exercise) => {
      const defaults = exercise.mode_latihan === "timed"
        ? { sets: 4, target: 30, rest: 60 }
        : { sets: 3, target: 12, rest: 60 };
      return {
        id: exercise.id,
        name: exercise.nama_latihan,
        mode: exercise.mode_latihan === "timed" ? "timed" : "repetition",
        media: exercise.media,
        ...defaults,
        ...(draft.exercisePlans[exercise.id] || {}),
      };
    });

  if (draft.custom) {
    const name = draft.namaCustom.trim();
    if (name.length < 3) {
      $("#logError").textContent = "Nama gerakan custom minimal 3 karakter";
      return;
    }
    plan.push({ id: null, name, mode: "repetition", ...draft.customPlan });
  }
  if (!plan.length) {
    $("#logError").textContent = "Pilih gerakan untuk membuat rencana latihan";
    return;
  }

  $("#logError").textContent = "";
  timer.plan = plan;
  timer.currentIndex = 0;
  timer.currentSet = 1;
  timer.active = true;
  timer.phase = "exercise";
  timer.running = false;
  timer.started = false;
  timer.waiting = false;
  timer.remaining = plan[0].target;
  renderLog(app);
  bukaWorkoutTerpandu();
}

function lanjutWorkout(app) {
  const timer = state.workoutTimer;
  if (!timer.active || timer.running || !timer.waiting) return;
  if (timer.phase === "exercise") {
    mulaiFaseWorkout("break");
    return;
  }
  const exercise = exerciseTimer();
  if (timer.currentSet >= exercise.sets && timer.currentIndex === timer.plan.length - 1) {
    simpanLog(app);
    return;
  }
  timer.waiting = false;
  timer.running = false;
  timer.started = false;
  timer.endsAt = null;
  if (timer.currentSet < exercise.sets) {
    timer.currentSet += 1;
  } else if (timer.currentIndex < timer.plan.length - 1) {
    timer.currentIndex += 1;
    timer.currentSet = 1;
    muatDemoLatihanTerpandu();
  }
  timer.phase = "exercise";
  timer.started = false;
  timer.remaining = exerciseTimer().target;
  renderWorkoutTimer();
}

async function buatContohAI(exerciseId, button, app, regenerate = false) {
  const exercise = state.exerciseCache[exerciseId] || state.exercises.find((item) => item.id === exerciseId);
  if (!exercise || !isPremiumActive()) return;
  button.disabled = true;
  button.textContent = "MEMBUAT…";
  try {
    if (regenerate) {
      const quota = (await api.getPersonalImageQuota()).data;
      const confirmation = `Buat ulang gambar ${exercise.nama_latihan}?\n\nSisa kuota: ${quota.dailyRemaining}/${quota.dailyLimit} hari ini dan ${quota.monthlyRemaining}/${quota.monthlyLimit} bulan ini.\nGambar lama tetap digunakan jika pembuatan gagal.`;
      if (!window.confirm(confirmation)) {
        button.disabled = false;
        button.textContent = "BUAT ULANG AI";
        return;
      }
    }
    await api.generatePersonalExerciseImage(exerciseId, {
      prompt: `Ilustrasi edukatif profesional untuk memperjelas teknik ${exercise.nama_latihan}; tampilkan posisi tubuh dan gerakan dengan jelas, anatomi proporsional, latar bersih, tanpa teks atau watermark`,
      is_primary: true,
    });
    state.exerciseQueryKey = null;
    await renderLog(app);
    toast("Contoh AI pribadi berhasil dibuat ✅");
  } catch (err) {
    button.disabled = false;
    button.textContent = regenerate ? "BUAT ULANG AI" : "BUAT CONTOH AI";
    toast(err.message || "Gagal membuat contoh AI", "danger");
  }
}

function batalkanWorkoutTerpandu() {
  const timer = state.workoutTimer;
  timer.active = false;
  timer.running = false;
  timer.started = false;
  timer.waiting = false;
  timer.saving = false;
  timer.endsAt = null;
  timer.plan = [];
  timer.currentIndex = 0;
  timer.currentSet = 1;
  hentikanTimerWorkout();
  bootstrap.Modal.getInstance($("#guidedWorkoutModal"))?.hide();
  toast("Sesi dibatalkan. Rencana latihan tetap tersimpan.", "info");
  renderRoute();
}

const kunciQueryLatihan = () =>
  JSON.stringify([state.exerciseFilters.keyword, state.exerciseFilters.equipment, state.exerciseFilters.body_part, state.exerciseFilters.kategori, state.exerciseFilters.sort, state.exerciseFilters.order]);

async function renderLog(app) {
  const d = state.draft;
  const timer = state.workoutTimer;
  const queryKey = kunciQueryLatihan();
  if (queryKey !== state.exerciseQueryKey) {
    const requestId = ++state.exerciseRequest;
    const res = await api.listExercises({ limit: 100, offset: 0, ...state.exerciseFilters });
    if (requestId !== state.exerciseRequest) return;
    state.exercises = res.data;
    res.data.forEach((exercise) => { state.exerciseCache[exercise.id] = exercise; });
    state.exerciseTotal = res.total;
    state.exerciseQueryKey = queryKey;
  }

  const today = todayISO();
  const groupsToday = groupByDate(state.logs.filter((l) => String(l.tanggal).slice(0, 10) === today));
  for (const g of groupsToday) {
    g.exercises = (await Promise.all(g.logs.map((l) => logDetail(l.id)))).flatMap((x) => x.exercises || []);
  }
  const jumlahHariIni = groupsToday.reduce((s, g) => s + g.exercises.length, 0);
  const selectedExercises = d.selectedIds
    .map((id) => state.exerciseCache[id] || state.exercises.find((exercise) => exercise.id === id))
    .filter(Boolean);
  const selectedCount = selectedExercises.length + (d.custom ? 1 : 0);
  const planReady = selectedCount > 0 && (!d.custom || d.namaCustom.trim().length >= 3);
  const planSettings = (exercise) => {
    const defaults = exercise.mode_latihan === "timed"
      ? { sets: 4, target: 30, rest: 60 }
      : { sets: 3, target: 12, rest: 60 };
    return { ...defaults, ...(d.exercisePlans[exercise.id] || {}) };
  };
  const configFields = (key, settings, timed) => `
    <div class="fit-plan-config">
      <label>SET<input class="form-control fit-input" data-plan-id="${key}" data-plan-field="sets" type="number" min="1" max="20" value="${settings.sets}"></label>
      <label>${timed ? "DETIK / SET" : "REPS / SET"}<input class="form-control fit-input" data-plan-id="${key}" data-plan-field="target" type="number" min="1" max="${timed ? 3600 : 600}" value="${settings.target}"></label>
      <label>ISTIRAHAT (DETIK)<input class="form-control fit-input" data-plan-id="${key}" data-plan-field="rest" type="number" min="1" max="3600" value="${settings.rest}"></label>
    </div>`;
  const renderPlanItems = () => {
    const plannedExercises = d.selectedIds
      .map((id) => state.exerciseCache[id] || state.exercises.find((exercise) => exercise.id === id))
      .filter(Boolean);
    const plannedCount = plannedExercises.length + (d.custom ? 1 : 0);
    const items = plannedExercises.map((exercise, index) => {
      const timed = exercise.mode_latihan === "timed";
      const settings = planSettings(exercise);
      return `<div class="fit-plan-item">
        <div class="fit-plan-title"><span class="fit-mono">${index + 1}.</span> <b>${esc(exercise.nama_latihan)}</b>
          <small class="fit-mono">${timed ? "LATIHAN BERDURASI" : "LATIHAN REPETISI"}</small></div>
        <div class="fit-plan-controls">${configFields(exercise.id, settings, timed)}
          <button type="button" class="btn fit-chip" data-remove-plan="${exercise.id}" aria-label="Hapus ${esc(exercise.nama_latihan)} dari rencana">HAPUS</button>
        </div>
      </div>`;
    });
    if (d.custom) {
      items.push(`<div class="fit-plan-item">
        <div class="fit-plan-title"><span class="fit-mono">${plannedCount}.</span> <b>${esc(d.namaCustom.trim() || "Gerakan custom")}</b><small class="fit-mono">LATIHAN REPETISI</small></div>
        <div class="fit-plan-controls">${configFields("custom", d.customPlan, false)}</div>
      </div>`);
    }
    return items.join("") || `<p class="fit-mono mb-0">Pilih gerakan untuk dimasukkan ke rencana.</p>`;
  };

  app.innerHTML = `
    <section class="fit-hero">
      <div>
        <p class="fit-mono mb-1">LOGGING FOR</p>
        <h1 class="fit-display fit-page-title">${fmtDateUpper(new Date())}</h1>
      </div>
    </section>

    ${timer.active ? `<section class="fit-card fit-session-timer mb-3" aria-label="Latihan terpandu aktif">
      <p class="fit-mono mb-2">SESI TERPANDU BERLANGSUNG</p>
      <button type="button" class="btn fit-btn-primary" id="btnReopenGuidedWorkout">BUKA PANDUAN LATIHAN</button>
      <button type="button" class="btn fit-chip ms-2" id="btnCancelGuidedWorkout">BATALKAN SESI</button>
    </section>` : ""}

    <div class="fit-card">
      <div id="workoutSetup" ${timer.active ? "hidden" : ""}>
      <div class="d-flex align-items-center justify-content-between mb-3">
        <h2 class="fit-display mb-0" style="font-size:1rem">ADD EXERCISE</h2>
        <div class="d-flex align-items-center gap-2">
          <span class="fit-badge-lime ${selectedCount ? "" : "d-none"}" id="pickCount">${selectedCount} picked</span>
          <button class="btn fit-chip ${d.custom ? "active" : ""}" id="btnCustom">CUSTOM</button>
        </div>
      </div>

      <p class="fit-mono mb-2" style="font-size:.62rem">Pilih satu atau lebih gerakan untuk satu sesi</p>

      <div id="exerciseCatalog" ${d.custom ? "hidden" : ""}>
      <label class="fit-mono form-label" for="exerciseSearch">CARI GERAKAN</label>
      <input type="search" class="form-control fit-input mb-3" id="exerciseSearch"
             placeholder="Ketik nama gerakan…" value="${esc(state.exerciseFilters.keyword)}"
             autocomplete="off" />

      <div class="row g-2 mb-3" aria-label="Filter gerakan">
        <div class="col-6">
          <label class="fit-mono form-label" for="filterEquipment">EQUIPMENT</label>
          <select class="form-select fit-input" id="filterEquipment">
            <option value="">Semua equipment</option>
            ${EQUIPMENT_FILTER_OPTIONS.map(
              ([value, label]) => `<option value="${value}" ${state.exerciseFilters.equipment === value ? "selected" : ""}>${esc(label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="filterBodyPart">BAGIAN TUBUH</label>
          <select class="form-select fit-input" id="filterBodyPart">
            <option value="">Semua bagian</option>
            ${BODY_PART_FILTER_OPTIONS.map(
              ([value, label]) => `<option value="${esc(value)}" ${state.exerciseFilters.body_part === value ? "selected" : ""}>${esc(label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="filterCategory">KATEGORI</label>
          <select class="form-select fit-input" id="filterCategory">
            <option value="">Semua kategori</option>
            ${["upper body", "lower body", "core", "cardio", "full body"].map((value) => `<option value="${value}" ${state.exerciseFilters.kategori === value ? "selected" : ""}>${esc(value)}</option>`).join("")}
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="exerciseSort">URUTKAN</label>
          <select class="form-select fit-input" id="exerciseSort">
            ${[["nama_latihan", "Nama"], ["kategori", "Tipe/kategori"], ["kalori_per_menit", "Estimasi kalori/menit"]].map(([value, label]) => `<option value="${value}" ${state.exerciseFilters.sort === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </div>
        <div class="col-12">
          <label class="fit-mono form-label" for="exerciseOrder">ARAH PENGURUTAN</label>
          <select class="form-select fit-input" id="exerciseOrder">
            <option value="asc" ${state.exerciseFilters.order === "asc" ? "selected" : ""}>Naik (A–Z / kecil–besar)</option>
            <option value="desc" ${state.exerciseFilters.order === "desc" ? "selected" : ""}>Turun (Z–A / besar–kecil)</option>
          </select>
        </div>
      </div>

      <div id="exercisePicker" class="fit-ex-grid mb-3" tabindex="0" role="region" aria-label="Daftar gerakan, gulir untuk melihat lainnya" ${d.custom ? "hidden" : ""}>
        ${state.exercises
          .map((e) => {
            const terkunci = e.is_premium_only && !state.user.is_premium;
            const terpilih = d.selectedIds.includes(e.id);
            const mediaLatihan = e.media || [];
            const punyaMediaKatalog = mediaLatihan.some((media) => media?.url && !media.is_personal);
            const punyaGambarAI = mediaLatihan.some((media) =>
              media?.url && media.is_personal && media.source === "text_to_image" && media.media_type === "image"
            );
            const aksiContohAI = punyaMediaKatalog
              ? ""
              : isPremiumActive()
                ? punyaGambarAI
                  ? `<button type="button" class="btn fit-ex-ai" data-regenerate-personal-image="${e.id}">BUAT ULANG AI</button>`
                  : `<button type="button" class="btn fit-ex-ai" data-generate-personal-image="${e.id}">BUAT CONTOH AI</button>`
                : `<button type="button" class="btn fit-ex-ai" data-personal-image-upgrade="${e.id}">AI · PREMIUM ✦</button>`;
            // Kartu = div[role=button] agar tombol ▶ di dalamnya tidak jadi
            // <button> di dalam <button> (HTML invalid + tidak bisa di-tab).
            return `<div class="fit-ex-btn ${terpilih ? "active" : ""} ${terkunci ? "is-locked" : ""} ${aksiContohAI ? "has-ai-action" : ""}"
                         data-id="${e.id}" role="button" tabindex="0"
                         ${terkunci
                           ? `title="${esc(e.nama_latihan)} khusus Premium. Klik untuk melihat paket." aria-label="${esc(e.nama_latihan)} terkunci. Klik untuk melihat paket Premium."`
                           : `aria-pressed="${terpilih}"`}>
                      <span class="ex-emoji">${terkunci ? "🔒" : exEmoji(e.nama_latihan)}</span>
                      <span>${esc(e.nama_latihan)}<small class="fit-mono d-block">${e.mode_latihan === "timed" ? "TIMER" : "REPETISI"} · ${esc(labelEquipment(e.equipment))} · ${esc(labelBodyPart(e.body_part))}</small></span>
                      ${aksiContohAI}
                      ${
                        terkunci
                          ? ""
                          : `<button type="button" class="fit-ex-demo" data-demo-id="${e.id}"
                                   aria-label="Lihat contoh gerakan ${esc(e.nama_latihan)}">▶</button>`
                      }
                    </div>`;
          })
          .join("")}
      </div>
      ${state.exercises.length > 10 && !d.custom ? `<p class="fit-mono mb-2" style="font-size:.62rem;opacity:.7">Gulir daftar gerakan untuk melihat pilihan lainnya.</p>` : ""}
      <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
        <span class="fit-mono" id="exerciseResultCount">${state.exercises.length} dari ${state.exerciseTotal} gerakan</span>
      </div>
      </div>

      <div id="customBox" ${d.custom ? "" : "hidden"} class="mb-3">
        <input class="form-control fit-input" id="customName" placeholder="Exercise name…"
               value="${esc(d.namaCustom)}" minlength="3" maxlength="100" />
        <p class="fit-mono mt-2 mb-0" style="font-size:.62rem">
          Nama baru akan disimpan sebagai exercise katalog (kategori: ${KATEGORI_CUSTOM}, ${KALORI_CUSTOM} kcal/menit)
        </p>
      </div>

      <section class="fit-workout-plan mb-3" aria-label="Rencana gerakan terpilih">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h3 class="fit-mono mb-0">RENCANA LATIHAN</h3>
          <span class="fit-mono" id="workoutPlanCount">${selectedCount} gerakan</span>
        </div>
        <div id="workoutPlanItems">${renderPlanItems()}</div>
      </section>

      <div class="fit-demo" id="demoPanel">${templateDemoPanel()}</div>

      <div class="row g-2 mt-1">
        <div class="col-6">
          <div class="fit-mono form-label">WEIGHT (KG) OPTIONAL</div>
          <input type="number" class="form-control fit-input" id="inWeight" min="0.5" max="500" step="0.5"
                 placeholder="—" value="${d.weight}" />
        </div>
      </div>

      <button class="btn fit-btn-primary mt-3" id="btnWorkoutStart" type="button" ${planReady ? "" : "disabled"}>MULAI LATIHAN · ${selectedCount}</button>
      <div class="text-danger small mt-2" id="logError"></div>
      </div>
      ${timer.active ? `<p class="fit-mono mb-0">Selesaikan semua gerakan untuk menyimpan sesi ke log.</p>` : ""}
    </div>

    <div class="d-flex align-items-center justify-content-between mt-4 mb-2">
      <h2 class="fit-section-title mb-0">Today's Log</h2>
      <span class="fit-badge-lime">${jumlahHariIni} exercises</span>
    </div>
    <div id="todayList">
      ${
        jumlahHariIni
          ? groupsToday
              .map(
                (g) => g.exercises
                  .map(
                    (e) => `<div class="fit-list-item">
                      <span class="ex-emoji" style="font-size:1.2rem">${exEmoji(e.nama_latihan)}</span>
                      <div class="flex-fill">
                        <div class="fit-display" style="font-size:.85rem">${esc(e.nama_latihan)}</div>
                        <div class="fit-mono">${esc(detailLabel(e))}${e.WorkoutDetail?.kalori_terbakar ? ` · ${Math.round(num(e.WorkoutDetail.kalori_terbakar))} kcal` : ""}</div>
                      </div>
                    </div>`
                  )
                  .join("")
              )
              .join("")
          : `<div class="fit-card text-center py-4"><p class="fit-mono mb-0">BELUM ADA LATIHAN HARI INI</p></div>`
      }
    </div>`;

  /* ------------------------------ wiring ------------------------------ */
  $("#btnCustom").addEventListener("click", () => {
    if (timer.active) return;
    state.draft.custom = !state.draft.custom;
    renderLog(app);
  });

  $("#filterEquipment").addEventListener("change", (e) => {
    state.exerciseFilters.equipment = e.target.value;
    state.exercisePagination.offset = 0;
    renderLog(app);
  });
  $("#filterBodyPart").addEventListener("change", (e) => {
    state.exerciseFilters.body_part = e.target.value;
    state.exercisePagination.offset = 0;
    renderLog(app);
  });
  $("#exercisePrevious")?.addEventListener("click", () => {
    state.exercisePagination.offset = Math.max(0, state.exercisePagination.offset - state.exercisePagination.limit);
    renderLog(app);
  });
  $("#exerciseNext")?.addEventListener("click", () => {
    if (state.exercisePagination.offset + state.exercisePagination.limit >= state.exercisePagination.total) return;
    state.exercisePagination.offset += state.exercisePagination.limit;
    renderLog(app);
  });
  $("#filterCategory").addEventListener("change", (e) => {
    state.exerciseFilters.kategori = e.target.value;
    renderLog(app);
  });
  $("#exerciseSort").addEventListener("change", (e) => {
    state.exerciseFilters.sort = e.target.value;
    renderLog(app);
  });
  $("#exerciseOrder").addEventListener("change", (e) => {
    state.exerciseFilters.order = e.target.value;
    renderLog(app);
  });
  let pencarianTimer;
  $("#exerciseSearch")?.addEventListener("input", (e) => {
    state.exerciseFilters.keyword = e.target.value.trim();
    clearTimeout(pencarianTimer);
    pencarianTimer = setTimeout(() => renderLog(app), 250);
  });
  // Kartu gerakan: klik ▶ = lihat contoh, klik badan kartu = pilih/deselect.
  $("#exercisePicker")?.addEventListener("click", (e) => {
    const regenerateButton = e.target.closest("[data-regenerate-personal-image]");
    if (regenerateButton) {
      e.preventDefault();
      e.stopPropagation();
      buatContohAI(Number(regenerateButton.dataset.regeneratePersonalImage), regenerateButton, app, true);
      return;
    }

    const generateButton = e.target.closest("[data-generate-personal-image]");
    if (generateButton) {
      e.preventDefault();
      e.stopPropagation();
      buatContohAI(Number(generateButton.dataset.generatePersonalImage), generateButton, app);
      return;
    }

    const upgradeButton = e.target.closest("[data-personal-image-upgrade]");
    if (upgradeButton) {
      e.preventDefault();
      e.stopPropagation();
      toast("Pembuatan contoh AI tersedia khusus untuk pengguna Premium.", "info");
      $("#btnProfile")?.click();
      return;
    }

    // Tombol ▶ kecil: buka modal contoh gerakan, bukan memilih latihan.
    const pemicuDemo = e.target.closest("[data-demo-id]");
    if (pemicuDemo) {
      state.draft.previewId = Number(pemicuDemo.dataset.demoId);
      perbaruiDemoPanel();
      bukaDemoModal(state.exercises.find((x) => x.id === state.draft.previewId));
      return;
    }

    const btn = e.target.closest("[data-id]");
    if (!btn || timer.active) return;
    if (btn.classList.contains("is-locked")) {
      const exercise = state.exercises.find((item) => item.id === Number(btn.dataset.id));
      showPremiumUpsell(
        `${exercise?.nama_latihan || "Gerakan ini"} khusus Premium. Upgrade untuk membuka latihan eksklusif, rekomendasi AI personal, dan pemetaan alat yang lebih lengkap.`
      );
      return;
    }
    const id = Number(btn.dataset.id);
    // Multi-select: satu sesi bisa berisi beberapa gerakan sekaligus.
    if (state.draft.selectedIds.includes(id)) {
      state.draft.selectedIds = state.draft.selectedIds.filter((x) => x !== id);
      delete state.draft.exercisePlans[id];
    } else {
      state.draft.selectedIds = [...state.draft.selectedIds, id];
      state.draft.exercisePlans[id] = state.exercises.find((exercise) => exercise.id === id)?.mode_latihan === "timed"
        ? { sets: 4, target: 30, rest: 60 }
        : { sets: 3, target: 12, rest: 60 };
    }
    state.draft.previewId = id;
    btn.classList.toggle("active");
    btn.setAttribute("aria-pressed", String(btn.classList.contains("active")));
    perbaruiJumlahPilih();
    perbaruiDemoPanel();
  });

  // Kartu sekarang div[role=button], jadi Enter/Space ditangani manual.
  $("#exercisePicker")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const btn = e.target.closest("[data-id]");
    if (!btn || timer.active) return;
    e.preventDefault();
    btn.click();
  });

  // Fokus/keyboard pada kartu juga memindahkan pratinjau demo.
  $("#exercisePicker")?.addEventListener("focusin", (e) => {
    const btn = e.target.closest("[data-id]");
    if (!btn || btn.classList.contains("is-locked")) return;
    state.draft.previewId = Number(btn.dataset.id);
    perbaruiDemoPanel();
  });

  $("#demoPanel")?.addEventListener("click", (e) => {
    if (!e.target.closest("#btnDemoPerbesar")) return;
    bukaDemoModal(previewDemo());
  });

  const perbaruiJumlahPilih = () => {
    const badge = $("#pickCount");
    if (!badge) return;
    const n = state.draft.selectedIds.length + (state.draft.custom ? 1 : 0);
    badge.textContent = `${n} picked`;
    badge.classList.toggle("d-none", n === 0);
    $("#workoutPlanCount").textContent = `${n} gerakan`;
    $("#btnWorkoutStart").textContent = `MULAI LATIHAN · ${n}`;
    $("#workoutPlanItems").innerHTML = renderPlanItems();
    $("#btnWorkoutStart").disabled = n === 0 || (state.draft.custom && state.draft.namaCustom.trim().length < 3);
  };

  $("#workoutSetup").addEventListener("click", (e) => {
    const removeButton = e.target.closest("[data-remove-plan]");
    if (!removeButton) return;
    const id = Number(removeButton.dataset.removePlan);
    state.draft.selectedIds = state.draft.selectedIds.filter((itemId) => itemId !== id);
    delete state.draft.exercisePlans[id];
    const card = $(`[data-id="${id}"]`, $("#exercisePicker"));
    card?.classList.remove("active");
    card?.setAttribute("aria-pressed", "false");
    if (state.draft.previewId === id) state.draft.previewId = state.draft.selectedIds[state.draft.selectedIds.length - 1] || null;
    perbaruiJumlahPilih();
    perbaruiDemoPanel();
  });

  $("#workoutSetup").addEventListener("input", (e) => {
    const input = e.target;
    if (!input.matches("[data-plan-field]")) return;
    const key = input.dataset.planId;
    const plan = key === "custom"
      ? state.draft.customPlan
      : (state.draft.exercisePlans[key] ||= { sets: 3, target: 12, rest: 60 });
    plan[input.dataset.planField] = Number(input.value);
  });

  $("#workoutSetup").addEventListener("change", (e) => {
    const input = e.target;
    if (!input.matches("[data-plan-field]")) return;
    const value = Number(input.value);
    const mode = input.dataset.planId === "custom" ? "repetition" : state.exerciseCache[input.dataset.planId]?.mode_latihan;
    const max = input.dataset.planField === "sets" ? 20
      : input.dataset.planField === "target" ? mode === "timed" ? 3600 : 600
        : 3600;
    if (!Number.isInteger(value) || value < 1 || value > max) {
      input.value = Math.max(1, Math.min(max, Number.isInteger(value) ? value : 1));
      const key = input.dataset.planId;
      const plan = key === "custom" ? state.draft.customPlan : state.draft.exercisePlans[key];
      plan[input.dataset.planField] = Number(input.value);
      toast(`Nilai harus 1–${max}`, "danger");
      return;
    }
    const key = input.dataset.planId;
    const plan = key === "custom" ? state.draft.customPlan : state.draft.exercisePlans[key];
    plan[input.dataset.planField] = value;
  });

  $("#customName")?.addEventListener("input", (e) => {
    state.draft.namaCustom = e.target.value;
    perbaruiJumlahPilih();
    perbaruiDemoPanel(); // pratinjau ikut nama yang sedang diketik
  });

  $("#inWeight").addEventListener("input", (e) => (state.draft.weight = e.target.value));

  $("#btnWorkoutStart").addEventListener("click", () => {
    const planInputs = $$("[data-plan-field]", $("#workoutSetup"));
    if (planInputs.some((input) => !input.reportValidity())) return;
    mulaiLatihanWorkout(app);
  });
  $("#btnReopenGuidedWorkout")?.addEventListener("click", bukaWorkoutTerpandu);
  const guidedModal = $("#guidedWorkoutModal");
  if (guidedModal && !guidedModal.dataset.eventsBound) {
    $("#btnGuidedStart").addEventListener("click", mulaiTimerSet);
    $("#btnGuidedAction").addEventListener("click", () => tandaiSetSelesai(app));
    $("#btnGuidedPause").addEventListener("click", mulaiAtauJedaTimer);
    $("#btnGuidedAdvance").addEventListener("click", () => lanjutWorkout(app));
    $("#btnGuidedCancel").addEventListener("click", batalkanWorkoutTerpandu);
    $("#btnGuidedClose").addEventListener("click", batalkanWorkoutTerpandu);
    guidedModal.dataset.eventsBound = "true";
  }
  perbaruiJumlahPilih(); // pulihkan badge & label tombol setelah render ulang
  perbaruiDemoPanel(); // isi rak contoh gerakan (probe file GIF/MP4)
}

async function simpanLog(app) {
  const d = state.draft;
  const errBox = $("#logError");
  if (errBox) errBox.textContent = "";

  const timer = state.workoutTimer;
  if (timer.saving) return;
  timer.saving = true;
  renderWorkoutTimer();
  try {
    const plan = state.workoutTimer.plan;
    if (!plan.length) throw new Error("Rencana latihan kosong");
    const custom = plan.find((exercise) => !exercise.id);
    if (custom) custom.id = await pastikanExercise(custom.name);

    const body = {
      user_id: state.user.id,
      tanggal: todayISO(),
      details: plan.map((exercise) => ({
        exercise_id: exercise.id,
        set: exercise.sets,
        ...(exercise.mode === "timed"
          ? { durasi_detik: exercise.target }
          : { repetition: exercise.target }),
      })),
    };
    if (d.weight) body.catatan = `@ ${d.weight}kg`;

    await api.createLog(body);
    state.draft.selectedIds = [];
    state.draft.exercisePlans = {};
    state.draft.custom = false;
    state.draft.namaCustom = "";
    state.draft.customPlan = { sets: 3, target: 12, rest: 60 };
    timer.active = false;
    timer.running = false;
    timer.started = false;
    timer.waiting = false;
    timer.saving = false;
    timer.endsAt = null;
    timer.currentIndex = 0;
    timer.currentSet = 1;
    timer.remaining = 30;
    timer.plan = [];
    hentikanTimerWorkout();
    bootstrap.Modal.getInstance($("#guidedWorkoutModal"))?.hide();
    await refreshLogs();
    toast(`${plan.length} gerakan tercatat 🔥`);
    await renderLog(app);
  } catch (err) {
    timer.saving = false;
    renderWorkoutTimer();
    if (errBox) errBox.textContent = err.message || "Gagal menyimpan log";
    toast(err.message || "Gagal menyimpan log", "danger");
  }
}

/** Buat exercise custom; kalau nama sudah ada (409), pakai id yang sudah ada. */
async function pastikanExercise(nama) {
  try {
    const res = await api.createExercise({
      nama_latihan: nama,
      kategori: KATEGORI_CUSTOM,
      kalori_per_menit: KALORI_CUSTOM,
      is_premium_only: false,
    });
    return res.data.id;
  } catch (err) {
    if (err.status === 409) {
      const list = await api.listExercises({ keyword: nama });
      const found = list.data.find((e) => e.nama_latihan.toLowerCase() === nama.toLowerCase());
      if (found) return found.id;
    }
    throw err;
  }
}

/* ==================================================================== */
/* 6. HALAMAN AI COACH                                                   */
/* ==================================================================== */

const DURASI_OPSI = [10, 20, 30, 45, 60];
const PERALATAN_OPSI = ["Dumbbell", "Barbell", "Treadmill", "Resistance Band", "Bodyweight", "Kettlebell"];

async function renderCoach(app) {
  const c = state.coach;

  app.innerHTML = `
    <section class="fit-hero">
      <div>
        <p class="fit-mono mb-1">POWERED BY GEMINI</p>
        <h1 class="fit-display fit-page-title">AI COACH</h1>
      </div>
      ${isPremiumActive()
        ? `<span class="fit-badge-lime">PREMIUM ✦</span>`
        : `<button type="button" class="fit-badge-lime fit-badge-button" id="btnCoachPremium"
             aria-haspopup="dialog" aria-controls="modalPremiumUpgrade" title="Lihat manfaat Premium">FREE</button>`}
    </section>

    <div class="fit-card">
      <div class="fit-mono form-label">AVAILABLE TIME</div>
      <div class="d-flex flex-wrap gap-2 mb-3">
        ${DURASI_OPSI.map((m) => `<button class="btn fit-chip" data-durasi="${m}">${m}m</button>`).join("")}
      </div>

      <div class="fit-mono form-label">PROGRAM LENGTH</div>
      <div class="d-flex flex-wrap gap-2 mb-3">
        ${[4, 5].map((hari) => `<button class="btn fit-chip" data-jumlah-hari="${hari}">${hari} DAYS</button>`).join("")}
      </div>

      <div class="fit-mono form-label">EQUIPMENT AVAILABLE</div>
      <div class="d-flex flex-wrap gap-2 mb-3">
        ${PERALATAN_OPSI.map((p) => `<button class="btn fit-chip" data-peralatan="${p}">${esc(p)}</button>`).join("")}
      </div>
      ${
        state.user.is_premium
          ? `<input class="form-control fit-input mb-3" id="coachCustomEquipment" maxlength="120"
              value="${esc(c.customEquipment)}"
              placeholder="PRO: mesin lat pulldown, leg curl/extension, matras (pisahkan dengan koma)" />`
          : `<p class="fit-mono mb-3" style="opacity:.7">Pemetaan alat khusus tersedia untuk akun Premium.</p>`
      }

      <div class="fit-mono form-label">TELL AI MORE (OPTIONAL)</div>
      <label class="fit-mono form-label" for="coachGoal">TUJUAN FITNESS</label>
      <input class="form-control fit-input mb-3" id="coachGoal" maxlength="120"
        value="${esc(c.goal || state.user.tujuan_fitness || "")}"
        placeholder="Contoh: bulking, fat loss, kekuatan, kebugaran umum" />
      <textarea class="form-control fit-input" id="coachNote" maxlength="500"
        placeholder="e.g. I want to focus on glutes and legs today, intermediate level…">${esc(c.note)}</textarea>
      <p class="fit-mono mt-2 mb-0" style="font-size:.62rem;opacity:.7">AI Coach menggunakan tujuan dan data profil (umur, tinggi, berat, gender) untuk personalisasi rekomendasi.</p>

      <button class="btn fit-btn-primary mt-3" id="btnGenerate">✦ GENERATE WORKOUT PLAN</button>
    </div>

    <div id="coachResult" class="mt-4">${c.result ? templateHasilCoach(c.result) : ""}</div>`;

  $$("[data-durasi]").forEach((b) => b.classList.toggle("active", Number(b.dataset.durasi) === c.durasi));
  $$("[data-jumlah-hari]").forEach((b) => b.classList.toggle("active", Number(b.dataset.jumlahHari) === c.jumlahHari));
  $$("[data-peralatan]").forEach((b) => b.classList.toggle("active", c.peralatan.includes(b.dataset.peralatan)));

  $$("[data-durasi]").forEach((b) =>
    b.addEventListener("click", () => {
      c.durasi = Number(b.dataset.durasi);
      $$("[data-durasi]").forEach((x) => x.classList.toggle("active", x === b));
    })
  );
  $$("[data-peralatan]").forEach((b) =>
    b.addEventListener("click", () => {
      const p = b.dataset.peralatan;
      c.peralatan = c.peralatan.includes(p) ? c.peralatan.filter((x) => x !== p) : [...c.peralatan, p];
      b.classList.toggle("active");
    })
  );
  $$("[data-jumlah-hari]").forEach((b) =>
    b.addEventListener("click", () => {
      c.jumlahHari = Number(b.dataset.jumlahHari);
      $$("[data-jumlah-hari]").forEach((x) => x.classList.toggle("active", x === b));
    })
  );
  if ($("#coachCustomEquipment")) {
    $("#coachCustomEquipment").addEventListener("input", (e) => (c.customEquipment = e.target.value));
  }
  $("#coachGoal").addEventListener("input", (e) => (c.goal = e.target.value));
  $("#coachNote").addEventListener("input", (e) => (c.note = e.target.value));
  $("#btnGenerate").addEventListener("click", () => generatePlan(app));
  $("#btnCoachPremium")?.addEventListener("click", () => showPremiumUpsell());

  bindLogGerakan(app);
}

/** Bangun payload: `kondisi` wajib (min 5 karakter) walau user tidak menulis catatan. */
function payloadCoach() {
  const c = state.coach;
  const equipment = [...c.peralatan, c.customEquipment.trim()].filter(Boolean).join(", ");
  const kondisi =
    c.note.trim() ||
    `Workout singkat ${c.durasi} menit${equipment ? ` dengan peralatan ${equipment}` : ""} untuk semua level.`;
  return {
    user_id: state.user.id,
    kondisi,
    tujuan_fitness: c.goal.trim() || state.user.tujuan_fitness || undefined,
    durasi_menit: c.durasi,
    jumlah_hari: c.jumlahHari,
    peralatan: equipment.slice(0, 120) || undefined,
  };
}

async function generatePlan(app) {
  const btn = $("#btnGenerate");
  const box = $("#coachResult");
  btn.disabled = true;
  btn.textContent = "MENGHUBUNGAI AI…";
  box.innerHTML = spinnerBlock("Coach menyusun program…");

  try {
    const res = await api.generate(payloadCoach());
    state.coach.result = res.data;
    state.coach.error = null;
    box.innerHTML = templateHasilCoach(res.data);
  } catch (err) {
    // 502/504 dari service sudah membawa fallback gerakan dari DB (lihat
    // recommendationController) — tampilkan pesan + fallback, jangan crash.
    const fallback = err.payload?.data?.gerakan ? err.payload.data : null;
    state.coach.error = err.message;
    box.innerHTML = `
      <div class="fit-card" style="border-color:var(--fit-orange)">
        <p class="fit-mono mb-1" style="color:var(--fit-orange)">LAYANAN AI BERMASALAH</p>
        <p class="mb-3" style="font-size:.9rem">${esc(err.message)}</p>
        ${fallback ? templateHasilCoach(fallback) : `<p class="fit-mono mb-0">Coba lagi beberapa saat.</p>`}
      </div>`;
    toast(err.message, "danger");
  } finally {
    btn.disabled = false;
    btn.textContent = "✦ GENERATE WORKOUT PLAN";
    bindLogGerakan(app);
  }
}

function templateHasilCoach(data) {
  const gerakan = data.gerakan || data.gerakan_katalog_lokal || [];
  const sumberLabel = {
    gemini_ai: "GEMINI AI",
    template_database: "TEMPLATE DATABASE",
    fallback_database: "FALLBACK DATABASE",
  }[data.sumber];

  return `
    ${
      data.arahan_ai
        ? `<div class="fit-card mb-3">
             <p class="fit-mono mb-2">ARAHAN AI (${esc(sumberLabel || data.tipe_akun || "")})</p>
             <div class="fit-ai-text">${esc(data.arahan_ai)}</div>
           </div>`
        : ""
    }
    ${data.pesan ? `<div class="fit-card mb-3"><p class="mb-0" style="font-size:.88rem">${esc(data.pesan)}</p></div>` : ""}
    ${
      data.rencana_harian?.length
        ? `<h2 class="fit-section-title">Program ${data.jumlah_hari || data.rencana_harian.length} Hari</h2>
           ${data.rencana_harian
             .map(
               (hari) => `<div class="fit-card mb-2">
                 <div class="fit-display" style="font-size:.88rem">HARI ${hari.hari} · ${esc(hari.fokus)}</div>
                 <div class="fit-mono mt-2">${hari.gerakan.map((g) => esc(g.gerakan)).join(" · ")}</div>
               </div>`
             )
             .join("")}`
        : ""
    }

    <h2 class="fit-section-title">Gerakan yang Disarankan</h2>
    ${gerakan
      .map(
        (g) => `<div class="fit-list-item">
          <span class="ex-emoji" style="font-size:1.2rem">${exEmoji(g.gerakan)}</span>
          <div class="flex-fill">
            <div class="fit-display" style="font-size:.82rem">${esc(g.gerakan)}</div>
            <div class="fit-mono">${esc(g.kelompok_otot)} · ${num(g.estimasi_kalori_per_menit)} kcal/menit</div>
          </div>
          <button class="btn fit-chip" data-log-exercise="${g.exercise_id}" data-log-name="${esc(g.gerakan)}">+ LOG</button>
        </div>`
      )
      .join("")}`;
}

/** Tombol + LOG pada hasil rekomendasi -> catat 3 set x 12 reps hari ini. */
function bindLogGerakan(root) {
  $$("[data-log-exercise]", root).forEach((b) =>
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await api.createLog({
          user_id: state.user.id,
          tanggal: todayISO(),
          catatan: "dari rekomendasi AI coach",
          details: [{ exercise_id: Number(b.dataset.logExercise), set: 3, repetition: 12 }],
        });
        await refreshLogs();
        b.textContent = "✓ LOGGED";
        toast(`${b.dataset.logName} tercatat ✅`);
      } catch (err) {
        b.disabled = false;
        toast(err.message, "danger");
      }
    })
  );
}

/* ==================================================================== */
/* 7. HALAMAN ADMIN                                                      */
/* ==================================================================== */

const ADMIN_TABS = [
  ["dashboard", "DASHBOARD"],
  ["users", "USERS"],
  ["equipments", "EQUIPMENT"],
  ["exercises", "EXERCISES"],
  ["pricing", "PRICING"],
  ["audit", "AUDIT LOG"],
];
const ADMIN_PAGE_SIZE = 10;
const adminDashboardFilters = {
  start_date: toISO(addDays(new Date(), -29)),
  end_date: todayISO(),
  granularity: "day",
};
const adminUserFilters = { keyword: "", role: "", premium: "", includeDeleted: false, offset: 0 };
const adminEquipmentFilters = { offset: 0 };
const adminExerciseFilters = { keyword: "", category: "", sort: "nama_latihan", order: "asc", offset: 0 };

async function renderAdmin(app) {
  if (state.user?.role !== "admin") {
    app.innerHTML = `<div class="fit-card"><p class="fit-mono mb-2">AKSES DITOLAK</p><p>Halaman ini khusus administrator.</p><a href="#/home" class="btn fit-btn-primary">KEMBALI</a></div>`;
    return;
  }

  const raw = (location.hash || "").replace(/^#\/admin\/?/, "").split("?")[0];
  const active = ADMIN_TABS.map(([key]) => key).includes(raw) ? raw : "dashboard";

  app.innerHTML = `



    <section class="fit-hero">
      <div><p class="fit-mono mb-1">CONTROL CENTER</p><h1 class="fit-display fit-page-title">ADMIN</h1></div>
      <span class="fit-badge-lime">ADMIN ✦</span>
    </section>
    <div class="fit-admin-tabs d-flex gap-2 overflow-auto mb-3">
      ${ADMIN_TABS.map(([key, label]) => `<a class="btn fit-chip ${active === key ? "active" : ""}" href="#/admin/${key}">${label}</a>`).join("")}
    </div>
    <div id="adminPanel"><div class="text-center py-5"><div class="spinner-border text-success"></div></div></div>`;

  const panel = $("#adminPanel");
  try {
    if (active === "dashboard") await renderAdminDashboard(panel);
    if (active === "users") await renderAdminUsers(panel);
    if (active === "equipments") await renderAdminEquipments(panel);
    if (active === "exercises") await renderAdminExercises(panel);
    if (active === "pricing") await renderAdminPricing(panel);
    if (active === "audit") await renderAdminAudit(panel);
  } catch (err) {
    panel.innerHTML = `<div class="fit-card"><p class="text-danger mb-0">${esc(err.message)}</p></div>`;
  }
}

function openAdminForm({ title, submitLabel = "SIMPAN", fields, onSubmit }) {
  const modalElement = $("#modalAdminForm");
  const form = $("#formAdmin");
  $("#modalAdminFormLabel").textContent = title;
  $("#adminFormSubmit").textContent = submitLabel;
  $("#adminFormSubmit").hidden = false;
  $("#adminFormBody").innerHTML = fields.map((field) => {
    const id = `adminField-${field.name}`;
    const common = `class="${field.type === "textarea" ? "form-control" : field.type === "select" ? "form-select" : "form-control"} fit-input" id="${id}" name="${field.name}" ${field.required ? "required" : ""}`;
    let control;
    if (field.type === "textarea") {
      control = `<textarea ${common} rows="${field.rows || 3}" maxlength="${field.maxlength || 1000}">${esc(field.value ?? "")}</textarea>`;
    } else if (field.type === "select") {
      control = `<select ${common}>${field.options.map(([value, label]) => `<option value="${esc(value)}" ${String(field.value) === String(value) ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
    } else if (field.type === "checkbox") {
      control = `<div class="form-check form-switch"><input class="form-check-input" id="${id}" name="${field.name}" type="checkbox" ${field.value ? "checked" : ""}><label class="form-check-label" for="${id}">${esc(field.label)}</label></div>`;
      return `<div class="mb-3">${control}</div>`;
    } else if (field.type === "file") {
      control = `<input ${common} type="file" accept="${esc(field.accept || "*/*")}" ${field.multiple ? "multiple" : ""} />`;
    } else {
      const inputType = field.type === "number" ? "number" : "text";
      control = `<input ${common} type="${inputType}" value="${esc(field.value ?? "")}" ${field.min !== undefined ? `min="${field.min}"` : ""} ${field.max !== undefined ? `max="${field.max}"` : ""} ${field.step ? `step="${field.step}"` : ""} ${field.maxlength ? `maxlength="${field.maxlength}"` : ""} />`;
    }
    return `<div class="mb-3">${field.type === "checkbox" ? "" : `<label class="fit-mono form-label" for="${id}">${esc(field.label)}</label>`}${control}${field.help ? `<div class="form-text">${esc(field.help)}</div>` : ""}</div>`;
  }).join("");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submit = $("#adminFormSubmit");
    submit.disabled = true;
    const data = {};
    for (const field of fields) {
      const input = form.elements[field.name];
      if (field.type === "checkbox") data[field.name] = input.checked;
      else if (field.type === "file") data[field.name] = field.multiple ? [...input.files] : input.files[0] || null;
      else if (field.type === "number") data[field.name] = input.value === "" ? null : Number(input.value);
      else if (field.type === "csv") data[field.name] = input.value.split(",").map((value) => value.trim()).filter(Boolean);
      else data[field.name] = input.value.trim();
    }
    try {
      await onSubmit(data);
      bootstrap.Modal.getOrCreateInstance(modalElement).hide();
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      submit.disabled = false;
    }
  };
  bootstrap.Modal.getOrCreateInstance(modalElement).show();
}

function confirmAdminAction(message) {
  return new Promise((resolve) => {
    const modalElement = $("#modalAdminConfirm");
    let confirmed = false;
    $("#adminConfirmText").textContent = message;
    modalElement.addEventListener("hidden.bs.modal", () => resolve(confirmed), { once: true });
    $("#adminConfirmSubmit").onclick = () => {
      confirmed = true;
      bootstrap.Modal.getOrCreateInstance(modalElement).hide();
    };
    bootstrap.Modal.getOrCreateInstance(modalElement).show();
  });
}

function showAdminDetails(title, content) {
  const modalElement = $("#modalAdminForm");
  $("#modalAdminFormLabel").textContent = title;
  $("#adminFormSubmit").hidden = true;
  $("#adminFormBody").innerHTML = content;
  $("#formAdmin").onsubmit = (event) => event.preventDefault();
  bootstrap.Modal.getOrCreateInstance(modalElement).show();
}

async function renderAdminDashboard(panel) {
  const res = await api.adminDashboard(adminDashboardFilters);
  const d = res.data;
  const report = d.report;
  const formatNumber = (value) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(Number(value) || 0);
  const formatCurrency = ({ currency, amount }) =>
    new Intl.NumberFormat("id-ID", { style: "currency", currency }).format(Number(amount) || 0);
  const cards = [
    ["TOTAL PENGGUNA", d.total_users],
    ["FREE", d.free_users],
    ["PREMIUM AKTIF", d.active_premium_users],
    ["ADMIN", d.admin_users],
    ["EXERCISES", d.total_exercises],
    ["EQUIPMENT", d.total_equipments],
  ];
  const summaryCards = [
    ["PENGGUNA BARU", report.summary.new_users],
    ["PENGGUNA AKTIF", report.summary.active_users],
    ["SESI WORKOUT", report.summary.workout_sessions],
    ["RATA-RATA SESI / PENGGUNA AKTIF", report.summary.average_sessions_per_active_user],
    ["ESTIMASI KALORI", `${formatNumber(report.summary.estimated_calories_burned)} kcal`],
    ["TRANSAKSI BERHASIL", report.summary.paid_transactions],
  ];
  const revenueText = report.summary.revenue_by_currency.length
    ? report.summary.revenue_by_currency.map(formatCurrency).join(" · ")
    : "0";
  const visibleTrend = report.trend.slice(-100);
  const reportCurrencies = [...new Set(report.trend.flatMap((row) => row.revenue_by_currency.map((entry) => entry.currency)))];
  panel.innerHTML = `
    <section class="fit-card mb-3">
      <form id="adminDashboardFilters">
        <div class="row g-2 align-items-end">
          <div class="col-6 col-md-3"><label class="fit-mono form-label" for="adminReportStart">DARI</label><input id="adminReportStart" class="form-control fit-input" type="date" value="${esc(report.period.start_date)}" required></div>
          <div class="col-6 col-md-3"><label class="fit-mono form-label" for="adminReportEnd">SAMPAI</label><input id="adminReportEnd" class="form-control fit-input" type="date" value="${esc(report.period.end_date)}" required></div>
          <div class="col-6 col-md-2"><label class="fit-mono form-label" for="adminReportGranularity">KELOMPOK</label>
            <select id="adminReportGranularity" class="form-select fit-input">
              <option value="day" ${report.period.granularity === "day" ? "selected" : ""}>Harian</option>
              <option value="week" ${report.period.granularity === "week" ? "selected" : ""}>Mingguan</option>
              <option value="month" ${report.period.granularity === "month" ? "selected" : ""}>Bulanan</option>
            </select>
          </div>
          <div class="col-6 col-md-4 d-flex gap-2 fit-report-actions">
            <button type="submit" class="btn fit-btn-primary">TERAPKAN</button>
            <button type="button" class="btn fit-chip" id="adminReportCsv">EKSPOR CSV</button>
            <button type="button" class="btn fit-chip" id="adminReportJson">EKSPOR JSON</button>
          </div>
        </div>
        <p class="fit-mono mt-2 mb-0">Laporan hanya diekspor, tidak mengubah atau mengimpor data. Kalori merupakan estimasi.</p>
      </form>
    </section>
    <h2 class="fit-section-title">RINGKASAN SAAT INI</h2>
    <div class="fit-admin-stat-grid">
      ${cards.map(([label, value]) => `<div class="fit-card"><p class="fit-mono mb-1">${label}</p><div class="fit-stat-value">${value}</div></div>`).join("")}
    </div>
    <div class="row g-3 mt-1">
      <div class="col-md-6"><div class="fit-card"><p class="fit-mono mb-1">WORKOUT LOG</p><div class="fit-stat-value">${d.total_workout_logs}</div></div></div>
      <div class="col-md-6"><div class="fit-card"><p class="fit-mono mb-1">TRANSAKSI PAID</p><div class="fit-stat-value">${d.paid_transactions}</div></div></div>
    </div>
    <h2 class="fit-section-title">LAPORAN PERIODE · ${esc(report.period.start_date)} — ${esc(report.period.end_date)}</h2>
    <div class="fit-admin-stat-grid">
      ${summaryCards.map(([label, value]) => `<div class="fit-card"><p class="fit-mono mb-1">${label}</p><div class="fit-stat-value">${formatNumber(value)}</div></div>`).join("")}
      <div class="fit-card"><p class="fit-mono mb-1">PENDAPATAN KOTOR</p><div class="fit-stat-value">${esc(revenueText)}</div></div>
    </div>
    <h2 class="fit-section-title">VISUALISASI LAPORAN</h2>
    <div class="fit-report-chart-grid">
      <section class="fit-card fit-report-chart-card">
        <h3 class="fit-report-chart-title">PENGGUNA</h3>
        <div class="fit-report-legend">
          <span><i class="fit-report-legend-new"></i>Pengguna baru</span>
          <span><i class="fit-report-legend-active"></i>Pengguna aktif</span>
        </div>
        ${renderAdminLineChart(visibleTrend)}
      </section>
      <section class="fit-card fit-report-chart-card">
        <h3 class="fit-report-chart-title">SESI WORKOUT</h3>
        <p class="fit-mono fit-report-chart-note">30 periode terakhir · arahkan ke batang untuk detail</p>
        ${renderAdminBarChart(visibleTrend, (row) => row.workout_sessions, formatNumber, "Grafik sesi workout")}
      </section>
      <section class="fit-card fit-report-chart-card">
        <h3 class="fit-report-chart-title">PENDAPATAN KOTOR</h3>
        <p class="fit-mono fit-report-chart-note">Setiap mata uang ditampilkan terpisah.</p>
        ${reportCurrencies.length ? reportCurrencies.map((currency) => {
    const currencyTrend = visibleTrend.map((row) => ({
      ...row,
      chart_amount: row.revenue_by_currency.find((entry) => entry.currency === currency)?.amount || 0,
    }));
    return `<h4 class="fit-report-currency">${esc(currency)}</h4>${renderAdminBarChart(
      currencyTrend,
      (row) => row.chart_amount,
      (amount) => formatCurrency({ currency, amount }),
      `Grafik pendapatan ${currency}`,
    )}`;
  }).join("") : `<p class="fit-mono fit-report-empty">Belum ada pendapatan pada periode ini.</p>`}
      </section>
      <section class="fit-card fit-report-chart-card">
        <h3 class="fit-report-chart-title">LATIHAN TERPOPULER</h3>
        ${renderAdminExerciseChart(report.top_exercises, formatNumber)}
      </section>
    </div>
    <h2 class="fit-section-title">TREN ${report.period.granularity === "day" ? "HARIAN" : report.period.granularity === "week" ? "MINGGUAN" : "BULANAN"}</h2>
    <div class="fit-card fit-admin-table-wrap">
      <div class="fit-report-table-wrap">
        <table class="table table-sm align-middle mb-0 fit-report-table">
          <thead><tr><th>PERIODE</th><th>PENGGUNA BARU</th><th>AKTIF</th><th>SESI</th><th>EST. KCAL</th><th>TRANSAKSI</th><th>PENDAPATAN</th></tr></thead>
          <tbody>${visibleTrend.length ? visibleTrend.map((row) => `<tr>
            <td>${esc(row.period_start)}${row.period_end !== row.period_start ? ` — ${esc(row.period_end)}` : ""}</td>
            <td>${formatNumber(row.new_users)}</td><td>${formatNumber(row.active_users)}</td>
            <td>${formatNumber(row.workout_sessions)}</td><td>${formatNumber(row.estimated_calories)}</td>
            <td>${formatNumber(row.paid_transactions)}</td>
            <td>${row.revenue_by_currency.length ? esc(row.revenue_by_currency.map(formatCurrency).join(" · ")) : "—"}</td>
          </tr>`).join("") : `<tr><td colspan="7" class="fit-mono">Tidak ada aktivitas pada rentang ini.</td></tr>`}</tbody>
        </table>
      </div>
      ${report.trend.length > visibleTrend.length ? `<p class="fit-mono p-2 mb-0">Menampilkan 100 periode terakhir. Ekspor memuat seluruh periode.</p>` : ""}
    </div>`;

  $("#adminDashboardFilters").addEventListener("submit", (event) => {
    event.preventDefault();
    adminDashboardFilters.start_date = $("#adminReportStart").value;
    adminDashboardFilters.end_date = $("#adminReportEnd").value;
    adminDashboardFilters.granularity = $("#adminReportGranularity").value;
    renderRoute();
  });
  $("#adminReportCsv").addEventListener("click", () => downloadAdminReport("csv", d));
  $("#adminReportJson").addEventListener("click", () => downloadAdminReport("json", d));
}

function renderAdminLineChart(rows) {
  const data = rows.slice(-30);
  const series = [
    { key: "new_users", label: "Pengguna baru", color: "var(--fit-lime)" },
    { key: "active_users", label: "Pengguna aktif", color: "#54d8d0" },
  ];
  const maxValue = Math.max(1, ...data.flatMap((row) => series.map((line) => Number(row[line.key]) || 0)));
  const left = 54;
  const top = 18;
  const width = 680;
  const height = 190;
  const x = (index) => data.length < 2 ? left + width / 2 : left + (index / (data.length - 1)) * width;
  const y = (value) => top + height - ((Number(value) || 0) / maxValue) * height;
  const ticks = [...new Set([0, Math.ceil(maxValue / 2), maxValue])];
  const xTickIndexes = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];
  if (!data.length || !data.some((row) => series.some((line) => Number(row[line.key]) > 0))) {
    return `<p class="fit-mono fit-report-empty">Belum ada aktivitas pengguna pada periode ini.</p>`;
  }

  return `<svg class="fit-report-svg" viewBox="0 0 760 260" role="img" aria-label="Grafik pengguna baru dan aktif">
    ${ticks.map((tick) => `<g>
      <line class="fit-report-gridline" x1="${left}" y1="${y(tick)}" x2="${left + width}" y2="${y(tick)}"></line>
      <text class="fit-report-axis-label" x="${left - 10}" y="${y(tick) + 4}" text-anchor="end">${new Intl.NumberFormat("id-ID").format(tick)}</text>
    </g>`).join("")}
    ${series.map((line) => {
    const points = data.map((row, index) => `${x(index).toFixed(1)},${y(row[line.key]).toFixed(1)}`).join(" ");
    return `<g>
      <polyline class="fit-report-line" stroke="${line.color}" points="${points}"></polyline>
      ${data.map((row, index) => `<circle class="fit-report-point" fill="${line.color}" cx="${x(index).toFixed(1)}" cy="${y(row[line.key]).toFixed(1)}" r="3.5">
        <title>${esc(row.period_start)}${row.period_end !== row.period_start ? ` — ${esc(row.period_end)}` : ""} · ${esc(line.label)}: ${Number(row[line.key]) || 0}</title>
      </circle>`).join("")}
    </g>`;
  }).join("")}
    ${xTickIndexes.map((index) => `<text class="fit-report-axis-label" x="${x(index)}" y="${top + height + 24}" text-anchor="${index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"}">${esc(data[index].period_start)}</text>`).join("")}
  </svg>`;
}

function renderAdminBarChart(rows, getValue, formatValue, ariaLabel) {
  const data = rows.slice(-30);
  const values = data.map((row) => Number(getValue(row)) || 0);
  const maxValue = Math.max(1, ...values);
  const left = 54;
  const top = 18;
  const width = 680;
  const height = 190;
  const slot = width / Math.max(data.length, 1);
  const barWidth = Math.min(28, slot * 0.62);
  const y = (value) => top + height - ((Number(value) || 0) / maxValue) * height;
  const ticks = [...new Set([0, Math.ceil(maxValue / 2), maxValue])];
  const xTickIndexes = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];
  if (!data.length || !values.some((value) => value > 0)) {
    return `<p class="fit-mono fit-report-empty">Belum ada data untuk digambarkan.</p>`;
  }

  return `<svg class="fit-report-svg" viewBox="0 0 760 260" role="img" aria-label="${esc(ariaLabel)}">
    ${ticks.map((tick) => `<g>
      <line class="fit-report-gridline" x1="${left}" y1="${y(tick)}" x2="${left + width}" y2="${y(tick)}"></line>
      <text class="fit-report-axis-label" x="${left - 10}" y="${y(tick) + 4}" text-anchor="end">${esc(formatValue(tick))}</text>
    </g>`).join("")}
    ${data.map((row, index) => {
    const value = values[index];
    const barHeight = (value / maxValue) * height;
    const barX = left + index * slot + (slot - barWidth) / 2;
    const label = `${row.period_start}${row.period_end !== row.period_start ? ` — ${row.period_end}` : ""}`;
    return `<rect class="fit-report-bar" x="${barX.toFixed(1)}" y="${(top + height - barHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(barHeight, 1).toFixed(1)}" rx="3">
      <title>${esc(label)} · ${esc(formatValue(value))}</title>
    </rect>`;
  }).join("")}
    ${xTickIndexes.map((index) => `<text class="fit-report-axis-label" x="${left + index * slot + slot / 2}" y="${top + height + 24}" text-anchor="${index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"}">${esc(data[index].period_start)}</text>`).join("")}
  </svg>`;
}

function renderAdminExerciseChart(exercises, formatNumber) {
  if (!exercises.length) return `<p class="fit-mono fit-report-empty">Belum ada latihan pada periode ini.</p>`;
  const maxUsage = Math.max(1, ...exercises.map((exercise) => Number(exercise.usage_count) || 0));
  return `<div class="fit-report-exercise-chart" role="img" aria-label="Grafik lima latihan terpopuler">
    ${exercises.map((exercise, index) => {
    const usage = Number(exercise.usage_count) || 0;
    const percentage = (usage / maxUsage) * 100;
    return `<div class="fit-report-exercise-row">
      <div class="fit-report-exercise-label"><span>${index + 1}. ${esc(exercise.name)}</span><b>${formatNumber(usage)}</b></div>
      <div class="fit-report-exercise-track"><span style="width:${percentage.toFixed(1)}%"></span></div>
    </div>`;
  }).join("")}
  </div>`;
}

function downloadAdminReport(format, data) {
  const { report } = data;
  const generatedAt = new Date().toISOString();
  const filenameBase = `fitai-admin-report-${report.period.start_date}-${report.period.end_date}`;
  let content;
  let mimeType;

  if (format === "json") {
    content = JSON.stringify({ report_type: "fitai_admin_statistics", generated_at: generatedAt, ...data }, null, 2);
    mimeType = "application/json;charset=utf-8";
  } else {
    const header = [
      "schema_version", "generated_at", "timezone", "period_type",
      "period_start", "period_end", "metric_key", "metric_value", "unit",
      "currency", "dimension_key", "dimension_value", "dimension_label",
    ];
    const rows = [];
    const addRow = (periodType, periodStart, periodEnd, key, value, unit, currency = "", dimensionKey = "", dimensionValue = "", dimensionLabel = "") => {
      rows.push([
        report.schema_version, generatedAt, report.timezone, periodType,
        periodStart, periodEnd, key, value, unit, currency,
        dimensionKey, dimensionValue, dimensionLabel,
      ]);
    };
    const range = report.period;
    [
      ["registered_users", data.total_users, "users"],
      ["free_users", data.free_users, "users"],
      ["active_premium_users", data.active_premium_users, "users"],
      ["admin_users", data.admin_users, "users"],
      ["catalog_exercises", data.total_exercises, "exercises"],
      ["catalog_equipment", data.total_equipments, "equipment"],
      ["all_time_workout_sessions", data.total_workout_logs, "sessions"],
      ["all_time_paid_transactions", data.paid_transactions, "transactions"],
    ].forEach(([key, value, unit]) => addRow("snapshot", range.end_date, range.end_date, key, value, unit));
    [
      ["new_users", report.summary.new_users, "users"],
      ["active_users", report.summary.active_users, "users"],
      ["workout_sessions", report.summary.workout_sessions, "sessions"],
      ["average_sessions_per_active_user", report.summary.average_sessions_per_active_user, "sessions_per_user"],
      ["estimated_calories_burned", report.summary.estimated_calories_burned, "kcal_estimate"],
      ["paid_transactions", report.summary.paid_transactions, "transactions"],
    ].forEach(([key, value, unit]) => addRow("range", range.start_date, range.end_date, key, value, unit));
    (report.summary.revenue_by_currency.length ? report.summary.revenue_by_currency : [{ currency: "", amount: 0 }])
      .forEach(({ currency, amount }) => addRow("range", range.start_date, range.end_date, "gross_revenue", amount, "currency_amount", currency));
    report.trend.forEach((period) => {
      [
        ["new_users", period.new_users, "users"],
        ["active_users", period.active_users, "users"],
        ["workout_sessions", period.workout_sessions, "sessions"],
        ["average_sessions_per_active_user", period.average_sessions_per_active_user, "sessions_per_user"],
        ["estimated_calories_burned", period.estimated_calories, "kcal_estimate"],
        ["paid_transactions", period.paid_transactions, "transactions"],
      ].forEach(([key, value, unit]) => addRow(range.granularity, period.period_start, period.period_end, key, value, unit));
      (period.revenue_by_currency.length ? period.revenue_by_currency : [{ currency: "", amount: 0 }])
        .forEach(({ currency, amount }) => addRow(range.granularity, period.period_start, period.period_end, "gross_revenue", amount, "currency_amount", currency));
    });
    report.top_exercises.forEach((exercise) => addRow(
      "range", range.start_date, range.end_date, "exercise_usage_count", exercise.usage_count,
      "uses", "", "exercise_id", exercise.exercise_id, exercise.name,
    ));
    const escapeCsv = (value) => {
      const rawText = String(value ?? "");
      const text = /^[=+\-@\t\r]/.test(rawText) ? `'${rawText}` : rawText;
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    content = `\uFEFF${[header, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\r\n")}`;
    mimeType = "text/csv;charset=utf-8";
  }

  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filenameBase}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function renderAdminAudit(panel) {
  const res = await api.adminListAuditLogs({ limit: 50 });
  panel.innerHTML = `
    <h2 class="fit-section-title">AUDIT LOG</h2>
    <div class="fit-card fit-admin-table-wrap">
      ${res.data.length ? res.data.map((entry) => `<div class="fit-admin-row">
        <div><b>${esc(entry.action.toUpperCase())} · ${esc(entry.entity_type)}</b><div class="fit-mono">Admin #${entry.admin_id} · Entity #${entry.entity_id ?? "—"} · ${esc(entry.ip_address || "IP tidak tersedia")}</div></div>
        <span class="fit-mono">${esc(String(entry.created_at || "").replace("T", " ").slice(0, 19))}</span>
      </div>`).join("") : `<p class="fit-mono mb-0">Belum ada aktivitas Admin.</p>`}
    </div>
    <p class="fit-mono mt-2">${res.total} aktivitas tercatat</p>`;
}

async function renderAdminUsers(panel) {
  const query = {
    limit: 20,
    offset: adminUserFilters.offset,
    keyword: adminUserFilters.keyword,
    role: adminUserFilters.role,
    is_premium: adminUserFilters.premium,
    include_deleted: adminUserFilters.includeDeleted ? "true" : undefined,
  };
  const res = await api.adminListUsers(query);
  panel.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 class="fit-section-title mb-0">PENGELOLAAN USER</h2>
      <span class="fit-mono">${res.total} user</span>
    </div>
    <form class="fit-card mb-3" id="adminUserFilters">
      <div class="row g-2">
        <div class="col-md-5"><label class="fit-mono form-label" for="adminUserKeyword">CARI USER</label><input id="adminUserKeyword" class="form-control fit-input" value="${esc(adminUserFilters.keyword)}" placeholder="Nama, username, email"></div>
        <div class="col-6 col-md-3"><label class="fit-mono form-label" for="adminUserRole">ROLE</label><select id="adminUserRole" class="form-select fit-input"><option value="">Semua</option><option value="user" ${adminUserFilters.role === "user" ? "selected" : ""}>User</option><option value="admin" ${adminUserFilters.role === "admin" ? "selected" : ""}>Admin</option></select></div>
        <div class="col-6 col-md-2"><label class="fit-mono form-label" for="adminUserPremium">PAKET</label><select id="adminUserPremium" class="form-select fit-input"><option value="">Semua</option><option value="false" ${adminUserFilters.premium === "false" ? "selected" : ""}>Free</option><option value="true" ${adminUserFilters.premium === "true" ? "selected" : ""}>Premium</option></select></div>
        <div class="col-md-2 d-flex align-items-end"><button class="btn fit-btn-primary w-100" type="submit">FILTER</button></div>
      </div>
      <label class="form-check mt-3"><input class="form-check-input" id="adminIncludeDeleted" type="checkbox" ${adminUserFilters.includeDeleted ? "checked" : ""}><span class="form-check-label">Tampilkan user yang dihapus</span></label>
    </form>
    <div class="fit-card fit-admin-table-wrap">
      ${res.data.map((u) => `
        <div class="fit-admin-row" data-user-row="${u.id}">
          <div><b>${esc(u.nama)}</b><div class="fit-mono">${esc(u.email)} · ${u.role} · ${u.is_premium ? "PREMIUM" : "FREE"}${u.deletedAt || u.deleted_at ? " · DIHAPUS" : ""}</div></div>
          <div class="d-flex flex-wrap gap-2">
            <button class="btn fit-chip" data-user-details="${u.id}">DETAIL</button>
            ${!(u.deletedAt || u.deleted_at) ? `<button class="btn fit-chip" data-user-premium="${u.id}" data-value="${u.is_premium ? "false" : "true"}">${u.is_premium ? "SET FREE" : "SET PREMIUM"}</button>
            ${u.role === "admin" ? `<button class="btn fit-chip" data-user-role="${u.id}" data-value="user">SET USER</button>` : `<button class="btn fit-chip" data-user-role="${u.id}" data-value="admin">SET ADMIN</button>`}
            <button class="btn fit-chip" data-user-delete="${u.id}">HAPUS</button>` : `<button class="btn fit-chip" data-user-restore="${u.id}">PULIHKAN</button>`}
          </div>
        </div>`).join("")}
    </div>`;

  $("#adminUserFilters").addEventListener("submit", (event) => {
    event.preventDefault();
    adminUserFilters.keyword = $("#adminUserKeyword").value.trim();
    adminUserFilters.role = $("#adminUserRole").value;
    adminUserFilters.premium = $("#adminUserPremium").value;
    adminUserFilters.includeDeleted = $("#adminIncludeDeleted").checked;
    adminUserFilters.offset = 0;
    renderRoute();
  });
  $("#adminIncludeDeleted").addEventListener("change", () => $("#adminUserFilters").requestSubmit());
  $$("[data-user-premium]", panel).forEach((b) => b.addEventListener("click", () => updateAdminUser(b.dataset.userPremium, { is_premium: b.dataset.value === "true" })));
  $$("[data-user-role]", panel).forEach((b) => b.addEventListener("click", () => updateAdminUser(b.dataset.userRole, { role: b.dataset.value })));
  $$("[data-user-details]", panel).forEach((b) => b.addEventListener("click", () => openAdminUserDetails(Number(b.dataset.userDetails))));
  $$("[data-user-delete]", panel).forEach((b) => b.addEventListener("click", () => deleteAdminUser(Number(b.dataset.userDelete))));
  $$("[data-user-restore]", panel).forEach((b) => b.addEventListener("click", () => restoreAdminUser(Number(b.dataset.userRestore))));
  panel.insertAdjacentHTML("beforeend", `<div class="d-flex justify-content-between align-items-center mt-3">
    <button class="btn fit-chip" id="adminUsersPrevious" ${adminUserFilters.offset === 0 ? "disabled" : ""}>← SEBELUMNYA</button>
    <span class="fit-mono">${res.total ? adminUserFilters.offset + 1 : 0}–${Math.min(adminUserFilters.offset + res.data.length, res.total)} / ${res.total}</span>
    <button class="btn fit-chip" id="adminUsersNext" ${adminUserFilters.offset + 20 >= res.total ? "disabled" : ""}>SELANJUTNYA →</button>
  </div>`);
  $("#adminUsersPrevious").addEventListener("click", () => { adminUserFilters.offset = Math.max(0, adminUserFilters.offset - 20); renderRoute(); });
  $("#adminUsersNext").addEventListener("click", () => { adminUserFilters.offset += 20; renderRoute(); });
}

async function openAdminUserDetails(id) {
  try {
    const [payments, logs] = await Promise.all([
      api.adminListUserPayments(id),
      api.adminListUserWorkoutLogs(id),
    ]);
    const paymentRows = payments.data.length
      ? payments.data.map((item) => `<div class="fit-admin-row"><span>${esc(item.plan_name_snapshot)} · ${esc(item.status)}</span><span class="fit-mono">Rp${num(item.amount_snapshot)} · ${item.premium_starts_at ? esc(String(item.premium_starts_at).slice(0, 10)) : "belum aktif"} → ${item.premium_expires_at ? esc(String(item.premium_expires_at).slice(0, 10)) : "—"}</span></div>`).join("")
      : `<p class="fit-mono">Belum ada transaksi.</p>`;
    const logRows = logs.data.length
      ? logs.data.map((item) => `<div class="fit-admin-row"><div><b>${esc(String(item.tanggal).slice(0, 10))}</b><div class="fit-mono">${(item.exercises || []).map((exercise) => esc(exercise.nama_latihan)).join(", ") || "Tanpa rincian exercise"}</div></div><span class="fit-mono">${num(item.total_kalori)} kcal</span></div>`).join("")
      : `<p class="fit-mono">Belum ada workout log.</p>`;
    showAdminDetails(`DETAIL USER #${id}`, `<h6 class="fit-mono">PEMBAYARAN</h6>${paymentRows}<h6 class="fit-mono mt-4">WORKOUT</h6>${logRows}`);
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function deleteAdminUser(id) {
  if (!await confirmAdminAction("User akan di-soft-delete. Data aktivitasnya tetap tersimpan. Lanjutkan?")) return;
  try {
    await api.adminDeleteUser(id);
    toast("User berhasil dihapus ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function restoreAdminUser(id) {
  if (!await confirmAdminAction("Pulihkan user ini?")) return;
  try {
    await api.adminRestoreUser(id);
    toast("User berhasil dipulihkan ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function updateAdminUser(id, body) {
  try {
    await api.adminUpdateUser(id, body);
    toast("User berhasil diperbarui ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function renderAdminEquipments(panel) {
  const res = await api.adminListEquipments({
    limit: ADMIN_PAGE_SIZE,
    offset: adminEquipmentFilters.offset,
  });
  if (!res.data.length && adminEquipmentFilters.offset >= res.total && res.total > 0) {
    adminEquipmentFilters.offset = Math.floor((res.total - 1) / ADMIN_PAGE_SIZE) * ADMIN_PAGE_SIZE;
    await renderAdminEquipments(panel);
    return;
  }
  panel.innerHTML = `
    <div class="fit-admin-list-header mb-3"><h2 class="fit-section-title mb-0">EQUIPMENT</h2><button class="btn fit-btn-primary" id="adminAddEquipment">+ TAMBAH</button></div>
    <div class="fit-card fit-admin-table-wrap">
      ${res.data.length ? res.data.map((e) => `<div class="fit-admin-row">
        <div><b>${esc(e.icon)} ${esc(e.name)}</b><div class="fit-mono">${esc(e.slug)} · ${esc(e.category)} · ${e.is_active ? "AKTIF" : "NONAKTIF"}</div></div>
        <div class="d-flex gap-2"><button class="btn fit-chip" data-edit-equipment="${e.id}">EDIT</button><button class="btn fit-chip" data-delete-equipment="${e.id}">HAPUS</button></div>
      </div>`).join("") : `<p class="fit-mono mb-0">Belum ada equipment.</p>`}
    </div>`;

  panel.insertAdjacentHTML("beforeend", `<div class="d-flex justify-content-between align-items-center mt-3">
    <button class="btn fit-chip" id="adminEquipmentsPrevious" ${adminEquipmentFilters.offset === 0 ? "disabled" : ""}>← SEBELUMNYA</button>
    <span class="fit-mono">${res.total ? adminEquipmentFilters.offset + 1 : 0}–${Math.min(adminEquipmentFilters.offset + res.data.length, res.total)} / ${res.total}</span>
    <button class="btn fit-chip" id="adminEquipmentsNext" ${adminEquipmentFilters.offset + ADMIN_PAGE_SIZE >= res.total ? "disabled" : ""}>SELANJUTNYA →</button>
  </div>`);
  $("#adminEquipmentsPrevious").addEventListener("click", () => {
    adminEquipmentFilters.offset = Math.max(0, adminEquipmentFilters.offset - ADMIN_PAGE_SIZE);
    renderRoute();
  });
  $("#adminEquipmentsNext").addEventListener("click", () => {
    adminEquipmentFilters.offset += ADMIN_PAGE_SIZE;
    renderRoute();
  });
  $("#adminAddEquipment").addEventListener("click", () => openEquipmentModal());
  $$("[data-edit-equipment]", panel).forEach((b) => b.addEventListener("click", () => openEquipmentModal(res.data.find((e) => e.id === Number(b.dataset.editEquipment)))));
  $$("[data-delete-equipment]", panel).forEach((b) => b.addEventListener("click", () => deleteEquipmentConfirm(Number(b.dataset.deleteEquipment))));
}

function openEquipmentModal(existing = null) {
  openAdminForm({
    title: existing ? "EDIT EQUIPMENT" : "TAMBAH EQUIPMENT",
    fields: [
      { name: "name", label: "NAMA", value: existing?.name, required: true, maxlength: 100 },
      { name: "slug", label: "SLUG", value: existing?.slug, required: true, maxlength: 60 },
      { name: "category", label: "KATEGORI", value: existing?.category || "other", required: true, maxlength: 40 },
      { name: "description", label: "DESKRIPSI", type: "textarea", value: existing?.description, maxlength: 500 },
      { name: "icon", label: "ICON", value: existing?.icon || "🏋️", maxlength: 20 },
      { name: "aliases", label: "ALIAS (pisahkan dengan koma)", type: "csv", value: (existing?.aliases || []).join(", ") },
      { name: "is_active", label: "AKTIF", type: "checkbox", value: existing?.is_active ?? true },
      { name: "sort_order", label: "URUTAN", type: "number", value: existing?.sort_order ?? 0, min: 0 },
    ],
    onSubmit: async (body) => {
      if (existing) await api.adminUpdateEquipment(existing.id, body);
      else await api.adminCreateEquipment(body);
      toast("Equipment berhasil disimpan ✅");
      await renderRoute();
    },
  });
}

async function deleteEquipmentConfirm(id) {
  if (!await confirmAdminAction("Hapus/nonaktifkan equipment ini?")) return;
  try {
    await api.adminDeleteEquipment(id);
    toast("Equipment diperbarui ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function renderAdminExercises(panel) {
  const res = await api.adminListExercises({
    limit: ADMIN_PAGE_SIZE,
    offset: adminExerciseFilters.offset,
    category: adminExerciseFilters.category,
    keyword: adminExerciseFilters.keyword,
    sort: adminExerciseFilters.sort,
    order: adminExerciseFilters.order,
  });
  if (!res.data.length && adminExerciseFilters.offset >= res.total && res.total > 0) {
    adminExerciseFilters.offset = Math.floor((res.total - 1) / ADMIN_PAGE_SIZE) * ADMIN_PAGE_SIZE;
    await renderAdminExercises(panel);
    return;
  }
  panel.innerHTML = `
    <div class="fit-admin-list-header mb-3"><h2 class="fit-section-title mb-0">EXERCISES</h2><button class="btn fit-btn-primary" id="adminAddExercise">+ TAMBAH</button></div>
    <form class="fit-card mb-3" id="adminExerciseFilters">
      <div class="row g-2">
        <div class="col-md-4"><label class="fit-mono form-label" for="adminExerciseKeyword">CARI</label><input id="adminExerciseKeyword" class="form-control fit-input" value="${esc(adminExerciseFilters.keyword)}" placeholder="Nama exercise"></div>
        <div class="col-6 col-md-3"><label class="fit-mono form-label" for="adminExerciseCategory">KATEGORI</label><select id="adminExerciseCategory" class="form-select fit-input"><option value="">Semua</option>${["upper body", "lower body", "core", "cardio", "full body"].map((category) => `<option value="${category}" ${adminExerciseFilters.category === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></div>
        <div class="col-6 col-md-3"><label class="fit-mono form-label" for="adminExerciseSort">URUTKAN</label><select id="adminExerciseSort" class="form-select fit-input">${[["nama_latihan", "Nama"], ["kategori", "Tipe/kategori"], ["kalori_per_menit", "Estimasi kalori/menit"]].map(([value, label]) => `<option value="${value}" ${adminExerciseFilters.sort === value ? "selected" : ""}>${label}</option>`).join("")}</select></div>
        <div class="col-6 col-md-1"><label class="fit-mono form-label" for="adminExerciseOrder">ARAH</label><select id="adminExerciseOrder" class="form-select fit-input"><option value="asc" ${adminExerciseFilters.order === "asc" ? "selected" : ""}>A–Z</option><option value="desc" ${adminExerciseFilters.order === "desc" ? "selected" : ""}>Z–A</option></select></div>
        <div class="col-6 col-md-1 d-flex align-items-end"><button class="btn fit-btn-primary w-100" type="submit">OK</button></div>
      </div>
    </form>
    <div class="fit-card fit-admin-table-wrap">
      ${res.data.length ? res.data.map((e) => `<div class="fit-admin-row">
        <div><b>${esc(e.nama_latihan)}</b><div class="fit-mono">${esc(e.kategori)} · ${esc(e.mode_latihan === "timed" ? "berdurasi" : "repetisi")} · ${esc(e.equipment)} · ${esc(e.body_part)} · ${num(e.kalori_per_menit)} kcal/m</div></div>
        <div class="d-flex gap-2">
          <button class="btn fit-chip" data-media-exercise="${e.id}">MEDIA</button>
          <button class="btn fit-chip" data-generate-image="${e.id}">BUAT GAMBAR</button>
          <button class="btn fit-chip" data-edit-exercise="${e.id}">EDIT</button>
          <button class="btn fit-chip" data-delete-exercise="${e.id}">HAPUS</button>
        </div>
      </div>`).join("") : `<p class="fit-mono mb-0">Belum ada exercise yang cocok.</p>`}
    </div>`;
  panel.insertAdjacentHTML("beforeend", `<div class="d-flex justify-content-between align-items-center mt-3">
    <button class="btn fit-chip" id="adminExercisesPrevious" ${adminExerciseFilters.offset === 0 ? "disabled" : ""}>← SEBELUMNYA</button>
    <span class="fit-mono">${res.total ? adminExerciseFilters.offset + 1 : 0}–${Math.min(adminExerciseFilters.offset + res.data.length, res.total)} / ${res.total}</span>
    <button class="btn fit-chip" id="adminExercisesNext" ${adminExerciseFilters.offset + ADMIN_PAGE_SIZE >= res.total ? "disabled" : ""}>SELANJUTNYA →</button>
  </div>`);
  $("#adminExercisesPrevious").addEventListener("click", () => {
    adminExerciseFilters.offset = Math.max(0, adminExerciseFilters.offset - ADMIN_PAGE_SIZE);
    renderRoute();
  });
  $("#adminExercisesNext").addEventListener("click", () => {
    adminExerciseFilters.offset += ADMIN_PAGE_SIZE;
    renderRoute();
  });
  $("#adminExerciseFilters").addEventListener("submit", (event) => {
    event.preventDefault();
    adminExerciseFilters.keyword = $("#adminExerciseKeyword").value.trim();
    adminExerciseFilters.category = $("#adminExerciseCategory").value;
    adminExerciseFilters.sort = $("#adminExerciseSort").value;
    adminExerciseFilters.order = $("#adminExerciseOrder").value;
    adminExerciseFilters.offset = 0;
    renderRoute();
  });
  $("#adminAddExercise").addEventListener("click", openExerciseModal);
  $$("[data-media-exercise]", panel).forEach((b) => b.addEventListener("click", () => openExerciseMediaModal(Number(b.dataset.mediaExercise))));
  $$("[data-generate-image]", panel).forEach((b) => b.addEventListener("click", () => openExerciseImageGenerationModal(Number(b.dataset.generateImage))));
  $$("[data-edit-exercise]", panel).forEach((b) => b.addEventListener("click", () => openExerciseModal(res.data.find((item) => item.id === Number(b.dataset.editExercise)))));
  $$("[data-delete-exercise]", panel).forEach((b) => b.addEventListener("click", () => deleteExerciseConfirm(Number(b.dataset.deleteExercise))));
}

async function openExerciseMediaModal(exerciseId) {
  openAdminForm({
    title: "UPLOAD MEDIA EXERCISE",
    fields: [
      { name: "file", label: "FILE GAMBAR/GIF/VIDEO", type: "file", accept: "image/*,.gif,video/mp4,video/webm", required: true },
      { name: "is_primary", label: "JADIKAN MEDIA UTAMA", type: "checkbox" },
      { name: "credit", label: "KREDIT/SUMBER (opsional)", maxlength: 255 },
    ],
    onSubmit: async ({ file, is_primary, credit }) => {
      if (!file) throw new Error("Pilih file media terlebih dahulu");
      await api.adminUploadExerciseMedia(exerciseId, file, { source: "upload", is_primary, credit });
      toast("Media exercise berhasil diunggah ✅");
      await renderRoute();
    },
  });
}

function openExerciseModal(existing = null) {
  openAdminForm({
    title: existing ? "EDIT EXERCISE" : "TAMBAH EXERCISE",
    fields: [
      { name: "nama_latihan", label: "NAMA LATIHAN", value: existing?.nama_latihan, required: true, maxlength: 100 },
      { name: "kategori", label: "KATEGORI", type: "select", value: existing?.kategori || "full body", required: true, options: [["upper body", "Upper body"], ["lower body", "Lower body"], ["core", "Core"], ["cardio", "Cardio"], ["full body", "Full body"]] },
      { name: "mode_latihan", label: "TIPE PANDUAN", type: "select", value: existing?.mode_latihan || "repetition", required: true, options: [["repetition", "Repetisi"], ["timed", "Berdurasi (timer)"]] },
      { name: "equipment", label: "EQUIPMENT (slug)", value: existing?.equipment || "bodyweight", required: true, maxlength: 60 },
      { name: "body_part", label: "BAGIAN TUBUH", value: existing?.body_part || "full body", required: true, maxlength: 40 },
      { name: "kalori_per_menit", label: "KALORI PER MENIT (estimasi)", type: "number", value: existing?.kalori_per_menit ?? 5, min: 0.1, max: 50, step: 0.1, required: true },
      { name: "is_premium_only", label: "KHUSUS PREMIUM", type: "checkbox", value: existing?.is_premium_only || false },
    ],
    onSubmit: async (body) => {
      if (existing) await api.adminUpdateExercise(existing.id, body);
      else await api.adminCreateExercise(body);
      toast(existing ? "Exercise berhasil diperbarui ✅" : "Exercise berhasil ditambahkan ✅");
      await renderRoute();
    },
  });
}

function openExerciseImageGenerationModal(exerciseId) {
  openAdminForm({
    title: "GENERATE GAMBAR EXERCISE",
    fields: [
      { name: "prompt", label: "PROMPT GAMBAR", type: "textarea", required: true, maxlength: 1000, rows: 4, help: "Tulis instruksi visual yang spesifik. Gambar dibuat melalui Cloudflare Workers AI." },
      { name: "is_primary", label: "JADIKAN MEDIA UTAMA", type: "checkbox", value: true },
    ],
    onSubmit: async ({ prompt, is_primary }) => {
      const result = await api.adminGenerateExerciseImage(exerciseId, { prompt, is_primary });
      const exercise = state.exerciseCache[exerciseId];
      if (exercise && is_primary) exercise.media = [result.data];
      state.exerciseQueryKey = null;
      toast("Gambar exercise berhasil dibuat ✅");
      await renderRoute();
    },
  });
}

async function deleteExerciseConfirm(id) {
  if (!await confirmAdminAction("Hapus exercise ini?")) return;
  try {
    await api.adminDeleteExercise(id);
    toast("Exercise berhasil dihapus ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function renderAdminPricing(panel) {
  const res = await api.adminListPricing();
  panel.innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="fit-section-title mb-0">PRICING PLANS</h2><button class="btn fit-btn-primary" id="adminAddPricing">+ TAMBAH</button></div>
    <div class="fit-card fit-admin-table-wrap">
      ${res.data.map((p) => `<div class="fit-admin-row">
        <div><b>${esc(p.name)}</b><div class="fit-mono">${esc(p.code)} · Rp${num(p.price)} · ${p.duration_days} hari · ${p.is_active ? "AKTIF" : "NONAKTIF"}</div></div>
        <div class="d-flex gap-2"><button class="btn fit-chip" data-edit-pricing="${p.id}">EDIT</button><button class="btn fit-chip" data-delete-pricing="${p.id}">HAPUS</button></div>
      </div>`).join("")}
    </div>`;
  $("#adminAddPricing").addEventListener("click", openPricingModal);
  $$("[data-edit-pricing]", panel).forEach((b) => b.addEventListener("click", () => openPricingModal(res.data.find((item) => item.id === Number(b.dataset.editPricing)))));
  $$("[data-delete-pricing]", panel).forEach((b) => b.addEventListener("click", () => deletePricingConfirm(Number(b.dataset.deletePricing))));
}

function openPricingModal(existing = null) {
  openAdminForm({
    title: existing ? "EDIT PRICING" : "TAMBAH PRICING",
    fields: [
      { name: "code", label: "KODE PAKET", value: existing?.code, required: true, maxlength: 40 },
      { name: "name", label: "NAMA PAKET", value: existing?.name, required: true, maxlength: 100 },
      { name: "description", label: "DESKRIPSI", type: "textarea", value: existing?.description, maxlength: 500 },
      { name: "price", label: "HARGA (IDR)", type: "number", value: existing?.price, min: 1, max: 100000000, required: true },
      { name: "duration_days", label: "DURASI (HARI)", type: "number", value: existing?.duration_days, min: 1, max: 3650, required: true },
      { name: "features", label: "FITUR (pisahkan dengan koma)", type: "csv", value: (existing?.features || ["AI Coach", "Custom Equipment"]).join(", ") },
      { name: "is_active", label: "PAKET AKTIF", type: "checkbox", value: existing?.is_active ?? true },
      { name: "sort_order", label: "URUTAN", type: "number", value: existing?.sort_order ?? 0, min: 0 },
    ],
    onSubmit: async (body) => {
      body.currency = existing?.currency || "IDR";
      if (existing) await api.adminUpdatePricing(existing.id, body);
      else await api.adminCreatePricing(body);
      toast(existing ? "Paket berhasil diperbarui ✅" : "Paket berhasil ditambahkan ✅");
      await renderRoute();
    },
  });
}

async function deletePricingConfirm(id) {
  if (!await confirmAdminAction("Hapus/nonaktifkan paket ini?")) return;
  try {
    await api.adminDeletePricing(id);
    toast("Paket diperbarui ✅");
    await renderRoute();
  } catch (err) {
    toast(err.message, "danger");
  }
}

/* ==================================================================== */
/* 8. HALAMAN PROGRESS                                                   */
/* ==================================================================== */

async function renderProgress(app) {
  const history = state.history;
  const [stat, logList] = await Promise.all([
    api.getStatistik(state.user.id, { mulai: history.from, sampai: history.to }),
    api.listUserLogs(state.user.id, {
      limit: HISTORY_PAGE_SIZE,
      offset: history.offset,
      sort: history.sort,
      order: history.order,
      mulai: history.from,
      sampai: history.to,
      keyword: history.keyword,
      equipment: history.equipment,
      body_part: history.body_part,
    }),
  ]);

  const groups = groupByDate(logList.data);
  for (const g of groups) {
    g.detail = await Promise.all(g.logs.map((l) => logDetail(l.id)));
    g.exercises = g.detail.flatMap((d) =>
      (d.exercises || []).map((e) => ({
        nama: e.nama_latihan,
        label: detailLabel(e),
        kcal: num(e.WorkoutDetail?.kalori_terbakar),
        catatan: d.catatan,
      }))
    );
    g.kcal = g.logs.reduce((s, l) => s + num(l.total_kalori), 0);
    g.duration = g.logs.reduce((s, l) => s + num(l.durasi_menit), 0);
  }

  const frekuensi = new Map();
  groups.forEach((g) => g.exercises.forEach((e) => frekuensi.set(e.nama, (frekuensi.get(e.nama) || 0) + 1)));
  const mostLogged = [...frekuensi.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxCount = mostLogged.length ? mostLogged[0][1] : 1;

  const today = todayISO();
  const renderHistoryExercise = (exercise) => {
    const catatan = exercise.catatan && exercise.catatan.startsWith("@") ? ` ${esc(exercise.catatan)}` : "";
    return `<div class="fit-detail-line">
      <span>${exEmoji(exercise.nama)} <b style="font-size:.78rem">${esc(exercise.nama)}</b></span>
      <span class="fit-mono">${esc(exercise.label)}${catatan}</span>
    </div>`;
  };

  app.innerHTML = `
    <section class="fit-hero">
      <div>
        <p class="fit-mono mb-1">YOUR JOURNEY</p>
        <h1 class="fit-display fit-page-title">PROGRESS</h1>
      </div>
    </section>

    <div class="row g-2">
      <div class="col-6">
        <div class="fit-card fit-card-accent">
          <p class="fit-mono mb-1">TOTAL SESSIONS</p>
          <div class="fit-stat-value" style="color:var(--fit-lime)">${num(stat.data.total_sesi)}</div>
        </div>
      </div>
      <div class="col-6">
        <div class="fit-card">
          <p class="fit-mono mb-1">TOTAL EXERCISES</p>
          <div class="fit-stat-value">${num(stat.data.gerakan_divariasikan)}</div>
        </div>
      </div>
      <div class="col-6">
        <div class="fit-card">
          <p class="fit-mono mb-1">TOTAL KALORI</p>
          <div class="fit-stat-value">${Math.round(num(stat.data.total_kalori))} <span class="fit-stat-unit">kcal</span></div>
        </div>
      </div>
      <div class="col-6">
        <div class="fit-card">
          <p class="fit-mono mb-1">RATA / SESI</p>
          <div class="fit-stat-value">${Math.round(num(stat.data.rata_kalori_per_sesi))} <span class="fit-stat-unit">kcal</span></div>
        </div>
      </div>
    </div>

    <h2 class="fit-section-title">Most Logged</h2>
    <div class="fit-card">
      ${
        mostLogged.length
          ? mostLogged
              .map(
                ([nama, count]) => `<div class="fit-progress-row">
                  <span class="ex-emoji">${exEmoji(nama)}</span>
                  <span class="name">${esc(nama)}</span>
                  <span class="track"><span style="width:${(count / maxCount) * 100}%"></span></span>
                  <span class="count">${count}×</span>
                </div>`
              )
              .join("")
          : `<p class="fit-mono mb-0">Belum ada data.</p>`
      }
    </div>

    <h2 class="fit-section-title">Session History</h2>
    <form class="fit-card mb-3" id="historyFilters">
      <div class="row g-2">
        <div class="col-6">
          <label class="fit-mono form-label" for="historyFrom">DARI TANGGAL</label>
          <input class="form-control fit-input" id="historyFrom" type="date" value="${esc(history.from)}" />
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="historyTo">SAMPAI TANGGAL</label>
          <input class="form-control fit-input" id="historyTo" type="date" value="${esc(history.to)}" />
        </div>
        <div class="col-12">
          <label class="fit-mono form-label" for="historyKeyword">NAMA GERAKAN</label>
          <input class="form-control fit-input" id="historyKeyword" maxlength="100" placeholder="Cari gerakan…" value="${esc(history.keyword)}" />
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="historyEquipment">EQUIPMENT</label>
          <select class="form-select fit-input" id="historyEquipment">
            <option value="">Semua equipment</option>
            ${EQUIPMENT_FILTER_OPTIONS.map(
              ([value, label]) => `<option value="${value}" ${history.equipment === value ? "selected" : ""}>${esc(label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="historyBodyPart">BAGIAN TUBUH</label>
          <select class="form-select fit-input" id="historyBodyPart">
            <option value="">Semua bagian</option>
            ${BODY_PART_FILTER_OPTIONS.map(
              ([value, label]) => `<option value="${esc(value)}" ${history.body_part === value ? "selected" : ""}>${esc(label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="historySort">URUTKAN</label>
          <select class="form-select fit-input" id="historySort">
            <option value="tanggal" ${history.sort === "tanggal" ? "selected" : ""}>Tanggal</option>
            <option value="durasi_menit" ${history.sort === "durasi_menit" ? "selected" : ""}>Durasi sesi</option>
            <option value="total_kalori" ${history.sort === "total_kalori" ? "selected" : ""}>Kalori</option>
          </select>
        </div>
        <div class="col-6">
          <label class="fit-mono form-label" for="historyOrder">URUTAN</label>
          <select class="form-select fit-input" id="historyOrder">
            <option value="desc" ${history.order === "desc" ? "selected" : ""}>Terbesar / terbaru</option>
            <option value="asc" ${history.order === "asc" ? "selected" : ""}>Terkecil / terlama</option>
          </select>
        </div>
      </div>
      <div class="d-flex gap-2 mt-3">
        <button class="btn fit-btn-primary" type="submit">FILTER RIWAYAT</button>
        <button class="btn fit-chip" type="button" id="clearHistoryFilters">RESET</button>
      </div>
    </form>
    ${
      groups.length
        ? groups
            .map(
              (g, groupIndex) => `<div class="fit-card mb-3">
                <div class="d-flex justify-content-between align-items-start mb-2">
                  <div>
                    <div class="fit-display" style="font-size:.95rem">${fmtDateUpper(g.date)}</div>
                    <div class="fit-mono">${g.exercises.length} exercises · ${Math.round(g.duration)} min · ${Math.round(g.kcal)} kcal</div>
                  </div>
                  ${g.iso === today ? `<span class="fit-badge-lime">TODAY</span>` : ""}
                </div>
                <div class="fit-history-exercises" data-history-exercises="${groupIndex}" tabindex="0" role="region" aria-label="Daftar gerakan ${fmtDateUpper(g.date)}">
                  ${g.exercises.slice(0, 5).map(renderHistoryExercise).join("")}
                  ${g.exercises.length > 5 ? `<div class="fit-history-scroll-hint fit-mono" data-history-scroll-hint role="status">Gulir untuk memuat gerakan · 5 / ${g.exercises.length}</div>` : ""}
                </div>
              </div>`
            )
            .join("")
        : `<div class="fit-card text-center py-4"><p class="fit-mono mb-0">${logList.total ? "Tidak ada sesi yang cocok dengan filter." : "Belum ada sesi tersimpan."}</p></div>`
    }

    ${logList.total > HISTORY_PAGE_SIZE ? `<div class="d-flex align-items-center justify-content-between mt-2">
      <button class="btn fit-chip" id="historyPrevious" ${history.offset === 0 ? "disabled" : ""}>← SEBELUMNYA</button>
      <span class="fit-mono">${history.offset + 1}–${Math.min(history.offset + logList.data.length, logList.total)} / ${logList.total}</span>
      <button class="btn fit-chip" id="historyNext" ${history.offset + HISTORY_PAGE_SIZE >= logList.total ? "disabled" : ""}>SELANJUTNYA →</button>
    </div>` : `<p class="fit-mono mt-2">${logList.total} sesi</p>`}

    <a href="#/log" class="btn fit-btn-primary mt-2">+ TAMBAH SESI BARU</a>`;

  groups.forEach((g, groupIndex) => {
    const list = $(`[data-history-exercises="${groupIndex}"]`, app);
    if (!list || g.exercises.length <= 5) return;

    let renderedCount = 5;
    list.addEventListener("scroll", () => {
      if (list.scrollTop + list.clientHeight < list.scrollHeight - 8) return;

      const nextCount = Math.min(renderedCount + 5, g.exercises.length);
      const rows = g.exercises.slice(renderedCount, nextCount).map(renderHistoryExercise).join("");
      list.querySelector("[data-history-scroll-hint]")?.remove();
      list.insertAdjacentHTML("beforeend", rows);
      renderedCount = nextCount;
      if (renderedCount < g.exercises.length) {
        list.insertAdjacentHTML(
          "beforeend",
          `<div class="fit-history-scroll-hint fit-mono" data-history-scroll-hint role="status">Gulir untuk memuat gerakan · ${renderedCount} / ${g.exercises.length}</div>`
        );
      }
    });
  });

  $("#historyFilters").addEventListener("submit", (e) => {
    e.preventDefault();
    history.from = $("#historyFrom").value;
    history.to = $("#historyTo").value;
    history.keyword = $("#historyKeyword").value.trim();
    history.equipment = $("#historyEquipment").value;
    history.body_part = $("#historyBodyPart").value;
    history.sort = $("#historySort").value;
    history.order = $("#historyOrder").value;
    history.offset = 0;
    renderRoute();
  });
  $("#clearHistoryFilters").addEventListener("click", () => {
    Object.assign(history, { from: "", to: "", keyword: "", equipment: "", body_part: "", sort: "tanggal", order: "desc", offset: 0 });
    renderRoute();
  });
  $("#historyPrevious")?.addEventListener("click", () => {
    history.offset = Math.max(0, history.offset - HISTORY_PAGE_SIZE);
    renderRoute();
  });
  $("#historyNext")?.addEventListener("click", () => {
    history.offset += HISTORY_PAGE_SIZE;
    renderRoute();
  });
}

/* ==================================================================== */
/* 8. MODAL PROFIL                                                       */
/* ==================================================================== */

const tutupModalProfil = () => {
  // Pindahkan fokus sebelum modal disembunyikan; Bootstrap menolak aria-hidden
  // pada elemen yang masih berisi elemen fokus (warning konsol).
  document.activeElement?.blur?.();
  bootstrap.Modal.getOrCreateInstance($("#modalProfile")).hide();
};

function bukaModalProfil() {
  const u = state.user;
  if (!u) return;
  $("#pfUsername").value = u.username || "";
  $("#pfUmur").value = u.umur ?? "";
  $("#pfTinggi").value = u.tinggi_badan ?? "";
  $("#pfBerat").value = u.berat_badan ?? "";
  if ($("#pfGoal")) $("#pfGoal").value = u.tujuan_fitness ?? "";
  $("#pfEmail").textContent = `${u.email} · ${isPremiumActive(u) ? "PREMIUM" : "FREE"}`;
  $("#pfError").textContent = "";
  $$("[data-gender]").forEach((b) => b.classList.toggle("active", b.dataset.gender === u.gender));
}

function bindProfile() {
  $("#btnProfile").addEventListener("click", bukaModalProfil);

  $$("[data-gender]").forEach((b) =>
    b.addEventListener("click", () => {
      $$("[data-gender]").forEach((x) => x.classList.toggle("active", x === b));
      b.dataset.selected = "1";
    })
  );

  $("#formProfile").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.user) return;
    $("#pfError").textContent = "";

    const genderAktif = $$("[data-gender]").find((b) => b.classList.contains("active"));
    const angkaAtauNull = (v) => (v === "" ? null : num(v, null));

    const body = {
      username: $("#pfUsername").value.trim(),
      umur: angkaAtauNull($("#pfUmur").value),
      gender: genderAktif ? genderAktif.dataset.gender : null,
      berat_badan: angkaAtauNull($("#pfBerat").value),
      tinggi_badan: angkaAtauNull($("#pfTinggi").value),
      tujuan_fitness: $("#pfGoal")?.value.trim(),
    };

    try {
      const res = await api.updateUser(state.user.id, body);
      state.user = { ...state.user, ...res.data };
      updateTopbar();
      tutupModalProfil();
      toast("Profil diperbarui ✅");
      await renderRoute();
    } catch (err) {
      $("#pfError").textContent = pesanValidasi(err);
      toast(err.message, "danger");
    }
  });

  $("#btnLogout").addEventListener("click", async () => {
    try { await api.logout(); } catch (_) { /* tetap bersihkan sesi lokal */ }
    localStorage.removeItem(LS.user);
    localStorage.removeItem("fitai_access_token");
    localStorage.removeItem("fitai_refresh_token");
    state.user = null;
    state.logs = [];
    tutupModalProfil();
    renderAuth("Anda sudah keluar. Masuk kembali dengan email & password.");
  });
}

/* ==================================================================== */
/* BOOT                                                                  */
/* ==================================================================== */

window.addEventListener("hashchange", () => {
  if (state.user) renderRoute();
});

document.addEventListener("DOMContentLoaded", async () => {
  applyTheme(currentTheme());
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/service-worker.js?v=6").then((registration) => {
      registration.addEventListener("updatefound", () => {
        const newWorker = registration.installing;
        newWorker?.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) $("#pwaUpdateBanner").hidden = false;
        });
      });
    }).catch((err) => console.warn("Service worker belum aktif:", err));
  }
  window.addEventListener("fitai:session-expired", (event) => {
    state.user = null;
    state.logs = [];
    renderAuth(event.detail?.message || "Sesi telah berakhir. Silakan masuk kembali.");
  });
  bindShell();
  bindProfile();
  bindDemoModal();
  bindPremiumUpsell();

  const id = localStorage.getItem(LS.user);
  if (!id) {
    renderAuth();
    return;
  }
  try {
    await loadUser(id);
    await renderRoute();
  } catch (err) {
    localStorage.removeItem(LS.user);
    renderAuth(err.message);
  }
});
