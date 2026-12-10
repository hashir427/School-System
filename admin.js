import { neon } from 'https://esm.sh/@neondatabase/serverless@0.9.0';

// ========================================================
// DIRECT NEON POSTGRES CONNECTION
// ========================================================
const NEON_CONN_STRING = "postgresql://neondb_owner:npg_Pp7ZIAD6lOdm@ep-rapid-darkness-bekuo4wo-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require";
const sql = neon(NEON_CONN_STRING);

const LINKED_EMAIL_KEY = "ggps_linked_email_v1";
const STORE_PREFIX = "ggps_sawarcup_db_v16_";

const BODY_PRESETS = [
  { name: "Midnight Ocean (Dark)", type: "gradient", c1: "#071118", c2: "#0d2230", dir: "135deg" },
  { name: "Emerald Forest (Dark)", type: "gradient", c1: "#061a15", c2: "#0f3d32", dir: "135deg" },
  { name: "Royal Navy (Dark)", type: "gradient", c1: "#090d24", c2: "#162354", dir: "135deg" },
  { name: "Deep Plum (Dark)", type: "gradient", c1: "#180921", c2: "#361447", dir: "135deg" },
  { name: "Soft Ice Blue (Light)", type: "gradient", c1: "#e0f2fe", c2: "#f0f9ff", dir: "135deg" },
  { name: "Mint Cream (Light)", type: "gradient", c1: "#dcfce7", c2: "#f0fdf4", dir: "135deg" },
  { name: "Warm Ivory (Light)", type: "gradient", c1: "#fef3c7", c2: "#fffbeb", dir: "135deg" },
  { name: "Clean Slate (Light)", type: "solid", c1: "#eef2f6", c2: "#eef2f6", dir: "135deg" }
];

const LOGIN_PRESETS = [
  { name: "Teal Radial", type: "gradient", c1: "#133b4a", c2: "#071118", dir: "radial" },
  { name: "Golden Dawn", type: "gradient", c1: "#2c220c", c2: "#09151e", dir: "135deg" },
  { name: "Cyber Blue", type: "gradient", c1: "#0b2948", c2: "#06111c", dir: "135deg" },
  { name: "Emerald Glow", type: "gradient", c1: "#0c3b2e", c2: "#061410", dir: "radial" },
  { name: "Deep Indigo", type: "gradient", c1: "#1e1b4b", c2: "#090d16", dir: "135deg" },
  { name: "Sky Breeze (Light)", type: "gradient", c1: "#bae6fd", c2: "#e0f2fe", dir: "135deg" }
];

const DEFAULT_THEME = {
  bodyType: "gradient",
  bodyC1: "#071118",
  bodyC2: "#0d2230",
  bodyDir: "135deg",
  loginType: "gradient",
  loginC1: "#133b4a",
  loginC2: "#071118",
  loginDir: "radial",
  loginImg: "",
  loginOverlay: 45
};

let activeAdminEmail = (localStorage.getItem(LINKED_EMAIL_KEY) || "").trim().toLowerCase();
let db = null;

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, type = "warning") {
  const container = $("toasts");
  if (!container) return;
  const el = document.createElement("div");
  const bgClass =
    type === "success" ? "text-bg-success" :
    type === "danger" ? "text-bg-danger" :
    type === "info" ? "text-bg-info" : "text-bg-warning";
  el.className = `toast align-items-center ${bgClass} border-0 show mb-2`;
  el.innerHTML = `
    <div class="d-flex">
      <div class="toast-body fw-semibold">${esc(msg)}</div>
      <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function getStoreKey(email) {
  return STORE_PREFIX + (email || "guest");
}

function loadLocalDB(email) {
  if (!email) return null;
  try {
    const raw = localStorage.getItem(getStoreKey(email));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...parsed,
        sessionYear: parsed.sessionYear || "2026-2027",
        geofence: { lat: "", lng: "", radius: 150, ...(parsed.geofence || {}) },
        theme: { ...DEFAULT_THEME, ...(parsed.theme || {}) }
      };
    }
  } catch (e) {}
  return null;
}

async function ensureNeonTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS school_store (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
}

async function fetchAccountFromNeon(email) {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return null;

  await ensureNeonTable();
  const rows = await sql`SELECT data FROM school_store WHERE id = ${cleanEmail} LIMIT 1`;
  if (rows.length > 0 && rows[0].data) {
    return typeof rows[0].data === "string" ? JSON.parse(rows[0].data) : rows[0].data;
  }

  const legacy = await sql`SELECT data FROM school_store WHERE id = 'main_db' LIMIT 1`;
  if (legacy.length > 0 && legacy[0].data) {
    const parsedLegacy = typeof legacy[0].data === "string" ? JSON.parse(legacy[0].data) : legacy[0].data;
    if (parsedLegacy?.account?.email?.toLowerCase() === cleanEmail) {
      return parsedLegacy;
    }
  }
  return null;
}

async function saveAdminDB() {
  if (!activeAdminEmail || !db) return;
  try {
    localStorage.setItem(getStoreKey(activeAdminEmail), JSON.stringify(db));
  } catch (e) {}

  try {
    await ensureNeonTable();
    const jsonStr = JSON.stringify(db);
    await sql`
      INSERT INTO school_store (id, data, updated_at)
      VALUES (${activeAdminEmail}, ${jsonStr}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
    `;
  } catch (err) {
    console.error("Neon Save Error:", err);
    showToast("Cloud sync warning: Local storage mein save ho gaya hai.", "warning");
  }
}

// ========================================================
// INITIALIZATION & MASTER LOGIN GATE
// ========================================================
document.addEventListener("DOMContentLoaded", () => {
  initPasswordToggles();

  if (activeAdminEmail) {
    if ($("admEmailInput")) $("admEmailInput").value = activeAdminEmail;
    if ($("delConfirmEmail")) $("delConfirmEmail").value = activeAdminEmail;
    const localCached = loadLocalDB(activeAdminEmail);
    if (localCached?.theme) {
      applyThemeToDOM(localCached.theme);
    }
  }

  window.addEventListener("resize", () => {
    if (db?.theme) applyThemeToDOM(db.theme);
  });

  $("adminGateForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("admEmailInput").value.trim().toLowerCase();
    const pass = $("admPassInput").value.trim();

    const btn = $("admLoginBtn");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Verifying Admin...`;

    try {
      let accountData = await fetchAccountFromNeon(email);
      if (!accountData || !accountData.account) {
        accountData = loadLocalDB(email);
      }

      if (!accountData || !accountData.account) {
        return showToast("Is Email par koi school account nahi mila. Pehle School Portal mein account banayein.", "danger");
      }

      if (accountData.account.password !== pass) {
        return showToast("Master Password ghalat hai!", "danger");
      }

      activeAdminEmail = email;
      localStorage.setItem(LINKED_EMAIL_KEY, email);

      db = {
        ...accountData,
        sessionYear: accountData.sessionYear || "2026-2027",
        geofence: { lat: "", lng: "", radius: 150, ...(accountData.geofence || {}) },
        theme: { ...DEFAULT_THEME, ...(accountData.theme || {}) }
      };
      localStorage.setItem(getStoreKey(email), JSON.stringify(db));

      unlockAdminPanel();
    } catch (err) {
      showToast("Cloud se connect nahi ho saka. Internet check karein.", "danger");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-shield-lock-fill me-1"></i>Open Admin Control Panel`;
    }
  });

  $("admLockBtn")?.addEventListener("click", () => {
    $("admPassInput").value = "";
    $("adminAppView").classList.add("d-none");
    $("adminAuthView").classList.remove("d-none");
  });
});

function initPasswordToggles() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".toggle-eye");
    if (!btn) return;
    const input = $(btn.dataset.target);
    if (!input) return;
    const isPass = input.type === "password";
    input.type = isPass ? "text" : "password";
    const icon = btn.querySelector("i");
    if (icon) {
      icon.className = isPass ? "bi bi-eye-slash-fill text-info" : "bi bi-eye-fill text-warning";
    }
  });
}

function unlockAdminPanel() {
  const currentEmail = activeAdminEmail || db?.account?.email || "";
  activeAdminEmail = currentEmail.trim().toLowerCase();

  $("adminAuthView").classList.add("d-none");
  $("adminAppView").classList.remove("d-none");
  $("admActiveEmailLabel").textContent = `Account: ${activeAdminEmail}`;

  if ($("admSessionInput")) {
    $("admSessionInput").value = db.sessionYear || "2026-2027";
  }

  if ($("delConfirmEmail")) {
    $("delConfirmEmail").value = activeAdminEmail;
    $("delConfirmEmail").setAttribute("value", activeAdminEmail);
  }
  if ($("delConfirmPass")) {
    $("delConfirmPass").value = "";
  }

  applyThemeToDOM(db.theme);
  loadSecurityInputs();
  loadGeoInputs();
  initSessionSettings();
  initSecuritySettings();
  initDeleteAccount();
  initGeofence();
  initThemeStudio();
  showToast("Admin Control Panel unlock ho gaya!", "success");
}

// ========================================================
// 0. ACADEMIC SESSION SETTING
// ========================================================
function initSessionSettings() {
  const form = $("adminSessionForm");
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!db) return;
    const newSession = $("admSessionInput").value.trim();
    if (!newSession) {
      return showToast("Session likhein (e.g. 2027-2028).", "danger");
    }
    db.sessionYear = newSession;
    await saveAdminDB();
    showToast(`Active School Session "${newSession}" save ho gaya!`, "success");
  });
}

// ========================================================
// 1. PRINCIPAL SECURITY SETTINGS & DELETE ACCOUNT
// ========================================================
function loadSecurityInputs() {
  if (!db?.account) return;
  if ($("newAdminPin")) $("newAdminPin").value = db.account.pin || "";
  if ($("curSecQuestion")) $("curSecQuestion").value = db.account.question || "";
  if ($("curSecAnswer")) $("curSecAnswer").value = db.account.answer || "";
}

function initSecuritySettings() {
  const form = $("adminSecurityForm");
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!db?.account) return;
    const curPass = $("curMasterPass").value.trim();
    if (curPass !== db.account.password) {
      return showToast("Current Master Password ghalat hai!", "danger");
    }
    const newPass = $("newMasterPass").value.trim();
    const newPin = $("newAdminPin").value.trim();
    const q = $("curSecQuestion").value.trim();
    const a = $("curSecAnswer").value.trim().toLowerCase();

    if (!/^\d{4}$/.test(newPin)) {
      return showToast("Admin PIN 4 digits ka hona chahiye.", "danger");
    }

    if (newPass) db.account.password = newPass;
    db.account.pin = newPin;
    db.account.question = q;
    db.account.answer = a;

    await saveAdminDB();
    $("curMasterPass").value = "";
    $("newMasterPass").value = "";
    showToast("Principal Security Settings Neon Cloud mein save ho gayin!", "success");
  });
}

function initDeleteAccount() {
  const form = $("deleteAccountForm");
  if (!form) return;

  const currentEmail = activeAdminEmail || db?.account?.email || "";
  if ($("delConfirmEmail")) {
    $("delConfirmEmail").value = currentEmail;
    $("delConfirmEmail").setAttribute("value", currentEmail);
  }
  if ($("delConfirmPass")) {
    $("delConfirmPass").value = "";
  }

  if (form.dataset.bound) return;
  form.dataset.bound = "1";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const targetEmail = (activeAdminEmail || db?.account?.email || "").trim().toLowerCase();
    if (!db?.account || !targetEmail) return;

    const enteredEmail = $("delConfirmEmail").value.trim().toLowerCase();
    const enteredPass = $("delConfirmPass").value.trim();

    if (enteredEmail !== targetEmail) {
      return showToast("Account Email match nahi karti!", "danger");
    }

    if (!enteredPass || enteredPass !== db.account.password) {
      return showToast("Master Password ghalat hai! Account delete nahi hua.", "danger");
    }

    const firstConfirm = confirm(
      `⚠️ FINAL WARNING:\nKya aap waqai "${targetEmail}" ka poora school account aur iska saara record (Students, Teachers, Attendance, Results) hamesha ke liye DELETE karna chahte hain?\n\nYeh data dobara wapas nahi aa sakega!`
    );
    if (!firstConfirm) return;

    const btn = $("deleteAccountBtn");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Deleting Account & All Data...`;

    try {
      await ensureNeonTable();
      await sql`DELETE FROM school_store WHERE id = ${targetEmail}`;

      const legacy = await sql`SELECT data FROM school_store WHERE id = 'main_db' LIMIT 1`;
      if (legacy.length > 0 && legacy[0].data) {
        const parsedLegacy = typeof legacy[0].data === "string" ? JSON.parse(legacy[0].data) : legacy[0].data;
        if (parsedLegacy?.account?.email?.toLowerCase() === targetEmail) {
          await sql`DELETE FROM school_store WHERE id = 'main_db'`;
        }
      }

      localStorage.removeItem(getStoreKey(targetEmail));
      if ((localStorage.getItem(LINKED_EMAIL_KEY) || "").trim().toLowerCase() === targetEmail) {
        localStorage.removeItem(LINKED_EMAIL_KEY);
      }

      db = null;
      activeAdminEmail = "";

      alert("Account aur is email ka saara school data permanently delete ho gaya hai! Ab aap nayi email se naya setup kar sakte hain.");
      window.location.href = "index.html";
    } catch (err) {
      console.error("Delete Account Error:", err);
      showToast("Cloud se account delete nahi ho saka. Internet connection check karein.", "danger");
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-trash3-fill me-1"></i>Permanently Delete Account &amp; All Data`;
    }
  });
}

// ========================================================
// 2. SCHOOL GPS GEOFENCE SETUP
// ========================================================
function loadGeoInputs() {
  if (!db?.geofence) return;
  if ($("geoLat")) $("geoLat").value = db.geofence.lat || "";
  if ($("geoLng")) $("geoLng").value = db.geofence.lng || "";
  if ($("geoRadius")) $("geoRadius").value = db.geofence.radius || 150;
}

function initGeofence() {
  const locBtn = $("setSchoolLocationBtn");
  const saveBtn = $("saveGeoBtn");
  if (!locBtn || locBtn.dataset.bound) return;
  locBtn.dataset.bound = "1";

  locBtn.addEventListener("click", () => {
    if (!navigator.geolocation) return showToast("GPS available nahi hai.", "danger");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        $("geoLat").value = pos.coords.latitude.toFixed(6);
        $("geoLng").value = pos.coords.longitude.toFixed(6);
        showToast("Current GPS coordinates fetch ho gaye!", "success");
      },
      () => showToast("GPS location hasil nahi ho saki.", "danger"),
      { enableHighAccuracy: true }
    );
  });

  saveBtn?.addEventListener("click", async () => {
    db.geofence = {
      lat: $("geoLat").value.trim(),
      lng: $("geoLng").value.trim(),
      radius: parseInt($("geoRadius").value, 10) || 150
    };
    await saveAdminDB();
    showToast("School Geofence settings Neon Cloud mein save ho gayin!", "success");
  });
}

// ========================================================
// 3. SMART LIGHT / DARK ADAPTIVE THEME STUDIO
// ========================================================
function hexLuminance(hex) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length !== 6) return 0;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isThemeLight(t) {
  const l1 = hexLuminance(t.bodyC1);
  const l2 = t.bodyType === "gradient" ? hexLuminance(t.bodyC2) : l1;
  return (l1 + l2) / 2 > 0.52;
}

function buildBgCss(type, c1, c2, dir, imgUrl = "", overlay = 45) {
  if (type === "image" && imgUrl) {
    const alpha = Math.min(Math.max(overlay, 0), 85) / 100;
    const attach = window.innerWidth <= 768 ? "scroll" : "fixed";
    return `linear-gradient(rgba(7, 17, 24, ${alpha}), rgba(7, 17, 24, ${alpha})), url("${imgUrl}") center center / cover no-repeat ${attach}`;
  }
  if (type === "gradient") {
    if (dir === "radial") return `radial-gradient(circle at top, ${c1} 0%, ${c2} 80%)`;
    return `linear-gradient(${dir || "135deg"}, ${c1} 0%, ${c2} 100%)`;
  }
  return c1;
}

function compressBgImage(file, maxWidth = 1440, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function applyThemeToDOM(t) {
  const th = { ...DEFAULT_THEME, ...(t || {}) };
  document.body.classList.toggle("theme-light", isThemeLight(th));
  document.body.style.background = buildBgCss(th.bodyType, th.bodyC1, th.bodyC2, th.bodyDir);
  const authView = $("adminAuthView");
  if (authView) {
    authView.style.background = buildBgCss(
      th.loginType,
      th.loginC1,
      th.loginC2,
      th.loginDir,
      th.loginImg,
      th.loginOverlay
    );
  }
}

function initThemeStudio() {
  let draftTheme = { ...db.theme };

  const renderSwatches = (containerId, presets, isBody) => {
    const box = $(containerId);
    if (!box) return;
    box.innerHTML = presets
      .map(
        (p, idx) => `
      <button type="button" class="theme-swatch" data-idx="${idx}" title="${esc(p.name)}"
        style="background: ${buildBgCss(p.type, p.c1, p.c2, p.dir)};"></button>`
      )
      .join("");

    box.onclick = (e) => {
      const btn = e.target.closest(".theme-swatch");
      if (!btn) return;
      const p = presets[parseInt(btn.dataset.idx, 10)];
      if (!p) return;
      if (isBody) {
        draftTheme.bodyType = p.type;
        draftTheme.bodyC1 = p.c1;
        draftTheme.bodyC2 = p.c2;
        draftTheme.bodyDir = p.dir;
      } else {
        draftTheme.loginType = p.type;
        draftTheme.loginC1 = p.c1;
        draftTheme.loginC2 = p.c2;
        draftTheme.loginDir = p.dir;
      }
      syncStudioUI();
    };
  };

  renderSwatches("bodyPresets", BODY_PRESETS, true);
  renderSwatches("loginPresets", LOGIN_PRESETS, false);

  const syncStudioUI = () => {
    if ($("bodyBgType")) $("bodyBgType").value = draftTheme.bodyType;
    if ($("bodyColor1")) $("bodyColor1").value = draftTheme.bodyC1;
    if ($("bodyColor2")) $("bodyColor2").value = draftTheme.bodyC2;
    if ($("bodyGradDir")) $("bodyGradDir").value = draftTheme.bodyDir;

    const isBodyGrad = draftTheme.bodyType === "gradient";
    $("bodyColor2Wrap")?.classList.toggle("d-none", !isBodyGrad);
    $("bodyDirWrap")?.classList.toggle("d-none", !isBodyGrad);

    if ($("loginBgType")) $("loginBgType").value = draftTheme.loginType;
    if ($("loginColor1")) $("loginColor1").value = draftTheme.loginC1;
    if ($("loginColor2")) $("loginColor2").value = draftTheme.loginC2;
    if ($("loginGradDir")) $("loginGradDir").value = draftTheme.loginDir;
    if ($("loginOverlayRange")) $("loginOverlayRange").value = draftTheme.loginOverlay;
    if ($("overlayValText")) $("overlayValText").textContent = `${draftTheme.loginOverlay}%`;

    const isLoginImg = draftTheme.loginType === "image";
    const isLoginGrad = draftTheme.loginType === "gradient";
    $("loginImgCtrl")?.classList.toggle("d-none", !isLoginImg);
    document.querySelectorAll(".login-color-ctrl").forEach((el) => el.classList.toggle("d-none", isLoginImg));
    document.querySelectorAll(".login-grad-ctrl").forEach((el) => el.classList.toggle("d-none", !isLoginGrad));

    const preview = $("loginPreviewBox");
    if (preview) {
      preview.style.background = buildBgCss(
        draftTheme.loginType,
        draftTheme.loginC1,
        draftTheme.loginC2,
        draftTheme.loginDir,
        draftTheme.loginImg,
        draftTheme.loginOverlay
      );
    }
    applyThemeToDOM(draftTheme);
  };

  ["bodyBgType", "bodyColor1", "bodyColor2", "bodyGradDir"].forEach((id) => {
    $(id)?.addEventListener("input", () => {
      draftTheme.bodyType = $("bodyBgType").value;
      draftTheme.bodyC1 = $("bodyColor1").value;
      draftTheme.bodyC2 = $("bodyColor2").value;
      draftTheme.bodyDir = $("bodyGradDir").value;
      syncStudioUI();
    });
  });

  ["loginBgType", "loginColor1", "loginColor2", "loginGradDir", "loginOverlayRange"].forEach((id) => {
    $(id)?.addEventListener("input", () => {
      draftTheme.loginType = $("loginBgType").value;
      draftTheme.loginC1 = $("loginColor1").value;
      draftTheme.loginC2 = $("loginColor2").value;
      draftTheme.loginDir = $("loginGradDir").value;
      draftTheme.loginOverlay = parseInt($("loginOverlayRange").value, 10) || 45;
      syncStudioUI();
    });
  });

  $("loginBgFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      return showToast("Image 5MB se choti honi chahiye.", "danger");
    }
    showToast("Image optimize ho rahi hai...", "info");
    draftTheme.loginImg = await compressBgImage(file, 1440, 0.82);
    draftTheme.loginType = "image";
    syncStudioUI();
    showToast("Background picture set ho gayi! Save & Apply dabayein.", "success");
  });

  $("removeLoginImgBtn")?.addEventListener("click", () => {
    draftTheme.loginImg = "";
    draftTheme.loginType = "gradient";
    if ($("loginBgFile")) $("loginBgFile").value = "";
    syncStudioUI();
  });

  $("saveThemeBtn")?.addEventListener("click", async () => {
    db.theme = { ...draftTheme };
    await saveAdminDB();
    applyThemeToDOM(db.theme);
    showToast("Theme & Background Neon Cloud mein save ho gaya!", "success");
  });

  $("resetThemeBtn")?.addEventListener("click", async () => {
    draftTheme = { ...DEFAULT_THEME };
    db.theme = { ...DEFAULT_THEME };
    await saveAdminDB();
    syncStudioUI();
    showToast("Default theme wapas aa gaya.", "info");
  });

  syncStudioUI();
}