import { neon } from 'https://esm.sh/@neondatabase/serverless@0.9.0';

// ========================================================
// DIRECT NEON POSTGRES CONNECTION
// ========================================================
const NEON_CONN_STRING = "postgresql://neondb_owner:npg_Pp7ZIAD6lOdm@ep-rapid-darkness-bekuo4wo-pooler.c-9.us-east-2.aws.neon.tech/neondb?sslmode=require";
const sql = neon(NEON_CONN_STRING);

const LINKED_EMAIL_KEY = "ggps_linked_email_v1";
const STORE_PREFIX = "ggps_sawarcup_db_v16_";

const CLASSES = [
  "ECE", "Nursery", "Prep", "Class 1", "Class 2", "Class 3",
  "Class 4", "Class 5", "Class 6", "Class 7", "Class 8",
  "Class 9", "Class 10"
];

const SECTIONS = ["A", "B", "C", "D"];

const PUNJAB_SUBJECTS = {
  early: ["English", "Urdu", "Mathematics", "Islamiyat / Nazra", "General Knowledge", "Drawing / Art"],
  primary: ["English", "Urdu", "Mathematics", "General Knowledge", "Islamiyat", "Social Studies", "General Science", "Computer Science"],
  middle: ["English", "Urdu", "Mathematics", "General Science", "Islamiyat", "History & Geography", "Computer Science", "Arabic / Drawing"],
  high: ["English", "Urdu", "Mathematics", "Islamiyat (Compulsory)", "Pakistan Studies", "Physics", "Chemistry", "Biology / Computer Science"]
};

const DEFAULT_RC_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d1b3e"/>
      <stop offset="100%" stop-color="#19346e"/>
    </linearGradient>
  </defs>
  <circle cx="100" cy="100" r="95" fill="#ffffff" stroke="#0d1b3e" stroke-width="6"/>
  <circle cx="100" cy="100" r="84" fill="none" stroke="#84bd22" stroke-width="4" stroke-dasharray="6 4"/>
  <circle cx="100" cy="100" r="74" fill="url(#g1)"/>
  <path d="M55,112 Q100,92 145,112 L145,134 Q100,114 55,134 Z" fill="#ffffff"/>
  <path d="M100,97 L100,126" stroke="#0d1b3e" stroke-width="3"/>
  <polygon points="100,44 106,60 123,60 109,70 114,86 100,76 86,86 91,70 77,60 94,60" fill="#f5b700"/>
  <text x="100" y="154" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#84bd22" text-anchor="middle">GGPS SAWARCUP</text>
</svg>
`)}`;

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

let linkedEmail = (localStorage.getItem(LINKED_EMAIL_KEY) || "").trim().toLowerCase();
let db = loadLocalDB(linkedEmail);
let session = { role: null, teacherId: null };
let currentBFormData = { url: "", name: "" };
let pendingRecoveryEmail = "";
let editingSubjectName = null;
let isResultRegisterOpen = false;

function defaultDB() {
  return {
    account: null,
    sessionYear: "2026-2027",
    students: [],
    teachers: [
      {
        id: "t_default_1",
        staffId: "T-01",
        name: "Ayesha Bibi",
        department: "Primary",
        assignedClass: "Class 1",
        assignedSection: "A",
        pin: "1234",
        phone: "0300-0000000",
        email: "",
        deviceId: ""
      }
    ],
    studentAttendance: {},
    teacherAttendance: {},
    marks: {},
    reportMeta: {},
    geofence: { lat: "", lng: "", radius: 150 },
    theme: { ...DEFAULT_THEME }
  };
}

function getStoreKey(email) {
  return STORE_PREFIX + (email || "guest");
}

function loadLocalDB(email) {
  if (!email) return defaultDB();
  try {
    const raw = localStorage.getItem(getStoreKey(email));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...defaultDB(),
        ...parsed,
        sessionYear: parsed.sessionYear || "2026-2027",
        geofence: { ...defaultDB().geofence, ...(parsed.geofence || {}) },
        theme: { ...DEFAULT_THEME, ...(parsed.theme || {}) }
      };
    }
  } catch (e) {}
  return defaultDB();
}

function setLinkedEmail(email) {
  linkedEmail = (email || "").trim().toLowerCase();
  if (linkedEmail) {
    localStorage.setItem(LINKED_EMAIL_KEY, linkedEmail);
  } else {
    localStorage.removeItem(LINKED_EMAIL_KEY);
  }
}

function getActiveSessionYear() {
  return (db?.sessionYear || "2026-2027").trim() || "2026-2027";
}

function applySessionYearUI() {
  const sy = getActiveSessionYear();
  if ($("sidebarSessionLabel")) {
    $("sidebarSessionLabel").textContent = `Session ${sy}`;
  }
  if ($("dashSessionBadge")) {
    $("dashSessionBadge").textContent = sy;
  }
  if ($("rcSchoolYearInput")) {
    $("rcSchoolYearInput").value = sy;
    $("rcSchoolYearInput").placeholder = sy;
  }
}

// ========================================================
// NEON MULTI-ACCOUNT CLOUD SYNC (PER-EMAIL ROW)
// ========================================================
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
    const parsed = typeof rows[0].data === "string" ? JSON.parse(rows[0].data) : rows[0].data;
    return parsed;
  }

  const legacy = await sql`SELECT data FROM school_store WHERE id = 'main_db' LIMIT 1`;
  if (legacy.length > 0 && legacy[0].data) {
    const parsedLegacy = typeof legacy[0].data === "string" ? JSON.parse(legacy[0].data) : legacy[0].data;
    if (parsedLegacy?.account?.email?.toLowerCase() === cleanEmail) {
      const jsonStr = JSON.stringify(parsedLegacy);
      await sql`
        INSERT INTO school_store (id, data, updated_at)
        VALUES (${cleanEmail}, ${jsonStr}::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
      `;
      return parsedLegacy;
    }
  }

  return null;
}

async function syncLinkedAccountOnStartup() {
  if (!linkedEmail) {
    applyThemeToDOM(DEFAULT_THEME);
    applySessionYearUI();
    showAuthCard("emailAuthCard");
    switchEmailTab("login");
    return;
  }

  applySessionYearUI();
  showAuthCard("pinLoginCard");
  updateLinkedEmailBadges();
  populateTeacherLoginDropdown();

  try {
    const remoteData = await fetchAccountFromNeon(linkedEmail);
    if (remoteData && remoteData.account) {
      db = {
        ...defaultDB(),
        ...remoteData,
        sessionYear: remoteData.sessionYear || "2026-2027",
        geofence: { ...defaultDB().geofence, ...(remoteData.geofence || {}) },
        theme: { ...DEFAULT_THEME, ...(remoteData.theme || {}) }
      };
      localStorage.setItem(getStoreKey(linkedEmail), JSON.stringify(db));
      applyThemeToDOM(db.theme);
      applySessionYearUI();
      populateTeacherLoginDropdown();
      refreshAllViews();
    } else if (!db.account) {
      setLinkedEmail("");
      showAuthCard("emailAuthCard");
      switchEmailTab("login");
    }
  } catch (err) {
    console.error("Neon Sync Error:", err);
    showToast("Offline mode: Local saved record active hai.", "warning");
  }
}

async function saveNeonDB() {
  if (!linkedEmail) return;
  try {
    await ensureNeonTable();
    const jsonStr = JSON.stringify(db);
    await sql`
      INSERT INTO school_store (id, data, updated_at)
      VALUES (${linkedEmail}, ${jsonStr}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
    `;
  } catch (err) {
    console.error("Neon Save Error:", err);
  }
}

function saveDB() {
  if (!linkedEmail) return;
  try {
    localStorage.setItem(getStoreKey(linkedEmail), JSON.stringify(db));
  } catch (e) {}
  saveNeonDB();
}

function updateLinkedEmailBadges() {
  if ($("linkedEmailBadge")) {
    $("linkedEmailBadge").textContent = linkedEmail || "";
  }
  if ($("headerAccountEmail")) {
    $("headerAccountEmail").textContent = linkedEmail ? `Account: ${linkedEmail}` : "Smart School Portal";
  }
}

// ========================================================
// UTILITY HELPERS
// ========================================================
const $ = (id) => document.getElementById(id);

function todayStr() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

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

function formatBFormDigits(val) {
  const digits = String(val || "").replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

function formatPhoneDigits(val) {
  const digits = String(val || "").replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

function calcAgeDetails(dobStr) {
  if (!dobStr) return { years: 0, text: "-" };
  const dob = new Date(dobStr);
  const now = new Date();
  if (isNaN(dob.getTime())) return { years: 0, text: "-" };
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  if (now.getDate() < dob.getDate()) months--;
  if (months < 0) {
    years--;
    months += 12;
  }
  if (years < 0) return { years: 0, text: "0 yrs" };
  return { years, text: `${years}y ${months}m` };
}

function getDeviceFingerprint() {
  let id = localStorage.getItem("ggps_device_fp");
  if (!id) {
    id = "DEV-" + Math.random().toString(36).substring(2, 8).toUpperCase() + "-" + Date.now().toString(36).toUpperCase();
    localStorage.setItem("ggps_device_fp", id);
  }
  return id;
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getActiveTeacher() {
  if (session.role !== "teacher" || !session.teacherId) return null;
  return db.teachers.find((t) => t.id === session.teacherId) || null;
}

function getAssignedTeacher(cls, section) {
  const normCls = String(cls || "").trim().toLowerCase();
  const normSec = String(section || "").trim().toLowerCase();
  if (!normCls || !normSec) return null;

  return (
    db.teachers.find((t) => {
      const tCls = String(t.assignedClass || "").trim().toLowerCase();
      const tSec = String(t.assignedSection || "").trim().toLowerCase();
      return tCls === normCls && tSec === normSec;
    }) || null
  );
}

function getAssignedTeacherName(cls, section) {
  const normCls = String(cls || "").trim().toLowerCase();
  const normSec = String(section || "").trim().toLowerCase();
  if (!normCls) return "Class Teacher";

  if (normSec) {
    const exact = db.teachers.find((t) => {
      const tCls = String(t.assignedClass || "").trim().toLowerCase();
      const tSec = String(t.assignedSection || "").trim().toLowerCase();
      return tCls === normCls && tSec === normSec;
    });
    return exact && exact.name ? exact.name.trim() : "Class Teacher";
  }

  const classOnly = db.teachers.find(
    (t) => String(t.assignedClass || "").trim().toLowerCase() === normCls
  );
  return classOnly && classOnly.name ? classOnly.name.trim() : "Class Teacher";
}

// ========================================================
// INITIALIZATION
// ========================================================
document.addEventListener("DOMContentLoaded", async () => {
  populateDropdowns();
  setDefaultDates();
  applyThemeToDOM(db.theme);
  applySessionYearUI();
  initAuthSystem();
  initTeacherQuickActions();
  initBFormAutoDash();
  initPhoneAutoDash();
  initAdmission();
  initDirectory();
  initStudentAttendance();
  initMarksAndReportCard();
  initTeacherManagement();
  initExportCSV();
  initPasswordToggles();

  window.addEventListener("resize", () => applyThemeToDOM(db.theme));

  const rcLogo = $("rcSchoolLogoImg");
  if (rcLogo) {
    rcLogo.src = DEFAULT_RC_LOGO_SVG;
  }

  await syncLinkedAccountOnStartup();
});

function populateDropdowns() {
  document.querySelectorAll(".std-class-sel").forEach((sel) => {
    sel.innerHTML = CLASSES.map((c) => `<option value="${c}">${c}</option>`).join("");
  });
  document.querySelectorAll(".std-sec-sel").forEach((sel) => {
    sel.innerHTML = SECTIONS.map((s) => `<option value="${s}">${s}</option>`).join("");
  });

  if ($("dashClass")) {
    $("dashClass").innerHTML =
      `<option value="__NONE__">-- Select Class --</option>` +
      `<option value="">All Classes</option>` +
      CLASSES.map((c) => `<option value="${c}">${c}</option>`).join("");
  }

  if ($("dirClassFilter")) {
    $("dirClassFilter").innerHTML =
      `<option value="">All Classes</option>` +
      CLASSES.map((c) => `<option value="${c}">${c}</option>`).join("");
  }

  if ($("mkClassFilter")) {
    $("mkClassFilter").innerHTML = `<option value="">All Classes</option>` + CLASSES.map((c) => `<option value="${c}">${c}</option>`).join("");
  }

  ["dashSection", "mkSectionFilter"].forEach((id) => {
    const el = $(id);
    if (el) el.innerHTML = `<option value="">All Sections</option>` + SECTIONS.map((s) => `<option value="${s}">${s}</option>`).join("");
  });

  if ($("saClass")) $("saClass").innerHTML = CLASSES.map((c) => `<option value="${c}">${c}</option>`).join("");
  if ($("saSection")) $("saSection").innerHTML = SECTIONS.map((s) => `<option value="${s}">${s}</option>`).join("");
}

function setDefaultDates() {
  const t = todayStr();
  ["dashDate", "saDate", "taDate", "exDay"].forEach((id) => {
    if ($(id)) $(id).value = t;
  });
  if ($("exMonth")) $("exMonth").value = t.slice(0, 7);
}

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

// ========================================================
// AUTHENTICATION & ROLE-BASED PIN GATE
// ========================================================
function initAuthSystem() {
  $("tabEmailLoginBtn")?.addEventListener("click", () => switchEmailTab("login"));
  $("tabEmailRegisterBtn")?.addEventListener("click", () => switchEmailTab("register"));

  $("setupForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("setupEmail").value.trim().toLowerCase();
    const password = $("setupPass").value.trim();
    const pin = $("setupPin").value.trim();
    const question = $("setupQuestion").value.trim();
    const answer = $("setupAnswer").value.trim().toLowerCase();

    if (!/^\d{4}$/.test(pin)) {
      return showToast("PIN sirf 4 digits (numbers) ka hona chahiye.", "danger");
    }

    const btn = $("setupSubmitBtn");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Checking Cloud...`;

    try {
      const existing = await fetchAccountFromNeon(email);
      if (existing && existing.account) {
        btn.disabled = false;
        btn.innerHTML = `<i class="bi bi-check-circle me-1"></i>Create & Link Device`;
        return showToast("Is Email par pehle se account bana hua hai! Login tab se login karein.", "danger");
      }

      setLinkedEmail(email);
      db = defaultDB();
      db.account = { email, password, pin, question, answer };
      saveDB();
      updateLinkedEmailBadges();
      applyThemeToDOM(db.theme);
      applySessionYearUI();
      populateTeacherLoginDropdown();

      showAuthCard("pinLoginCard");
      $("userPinInput").value = "";
      $("userPinInput").focus();
      showToast("Account ban gaya! Ab Admin ya Teacher PIN enter karein.", "success");
    } catch (err) {
      showToast("Internet ya Neon Cloud connection check karein.", "danger");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-check-circle me-1"></i>Create & Link Device`;
    }
  });

  $("emailLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("loginEmailInput").value.trim().toLowerCase();
    const pass = $("loginPassInput").value.trim();

    const btn = $("emailLoginSubmitBtn");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Verifying Account...`;

    try {
      let remoteData = await fetchAccountFromNeon(email);
      if (!remoteData || !remoteData.account) {
        const localCandidate = loadLocalDB(email);
        if (localCandidate.account) remoteData = localCandidate;
      }

      if (!remoteData || !remoteData.account) {
        return showToast("Is Email par koi account nahi mila. Pehle Create Account karein.", "danger");
      }

      if (remoteData.account.password !== pass) {
        return showToast("Master Password ghalat hai!", "danger");
      }

      setLinkedEmail(email);
      db = {
        ...defaultDB(),
        ...remoteData,
        sessionYear: remoteData.sessionYear || "2026-2027",
        geofence: { ...defaultDB().geofence, ...(remoteData.geofence || {}) },
        theme: { ...DEFAULT_THEME, ...(remoteData.theme || {}) }
      };
      localStorage.setItem(getStoreKey(linkedEmail), JSON.stringify(db));
      applyThemeToDOM(db.theme);
      applySessionYearUI();
      updateLinkedEmailBadges();
      populateTeacherLoginDropdown();

      showAuthCard("pinLoginCard");
      $("userPinInput").value = "";
      $("userPinInput").focus();
      showToast("School Email verified! Ab Admin ya Teacher tab se apna 4-Digit PIN dalein.", "success");
    } catch (err) {
      showToast("Cloud se verify nahi ho saka. Internet check karein.", "danger");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="bi bi-shield-lock me-1"></i>Login & Link This Device`;
    }
  });

  let pinMode = "admin";
  $("tabAdminBtn")?.addEventListener("click", () => {
    pinMode = "admin";
    $("tabAdminBtn").classList.add("active");
    $("tabTeacherBtn").classList.remove("active");
    $("teacherSelectWrap").classList.add("d-none");
    $("pinSubtitle").textContent = "Admin 4-digit PIN enter karein";
    $("userPinInput").value = "";
    $("userPinInput").focus();
  });

  $("tabTeacherBtn")?.addEventListener("click", () => {
    pinMode = "teacher";
    $("tabTeacherBtn").classList.add("active");
    $("tabAdminBtn").classList.remove("active");
    $("teacherSelectWrap").classList.remove("d-none");
    $("pinSubtitle").textContent = "Apna naam select karein aur 4-digit PIN likhein";
    populateTeacherLoginDropdown();
    $("userPinInput").value = "";
    $("userPinInput").focus();
  });

  $("pinSubmitForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const enteredPin = $("userPinInput").value.trim();
    if (pinMode === "admin") {
      if (db.account && enteredPin === db.account.pin) {
        $("userPinInput").value = "";
        unlockDashboard("admin", null);
      } else {
        showToast("Admin PIN ghalat hai!", "danger");
      }
    } else {
      const tid = $("loginTeacherSelect").value;
      const teacher = db.teachers.find((t) => t.id === tid);
      if (!teacher) return showToast("Koi teacher select karein.", "danger");
      if (teacher.pin === enteredPin) {
        $("userPinInput").value = "";
        unlockDashboard("teacher", teacher.id);
      } else {
        showToast("Teacher PIN ghalat hai!", "danger");
      }
    }
  });

  $("lockScreenBtn")?.addEventListener("click", () => {
    session = { role: null, teacherId: null };
    $("appView").classList.add("d-none");
    $("loginView").classList.remove("d-none");
    showAuthCard("pinLoginCard");
    updateLinkedEmailBadges();
    populateTeacherLoginDropdown();
  });

  $("switchAccountBtn")?.addEventListener("click", () => {
    if (confirm("Kya aap is device se current email unlink karke kisi aur email se login karna chahte hain?")) {
      setLinkedEmail("");
      db = defaultDB();
      applyThemeToDOM(DEFAULT_THEME);
      applySessionYearUI();
      showAuthCard("emailAuthCard");
      switchEmailTab("login");
    }
  });

  $("forgotPinBtn")?.addEventListener("click", () => openRecoveryScreen());
  $("forgotPinFromEmailBtn")?.addEventListener("click", () => openRecoveryScreen());

  document.querySelectorAll(".cancel-rec-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      showAuthCard(linkedEmail && db.account ? "pinLoginCard" : "emailAuthCard");
    });
  });

  $("verifyEmailBtn")?.addEventListener("click", async () => {
    const email = $("recoveryTargetEmail").value.trim().toLowerCase();
    if (!email) return showToast("Email likhein.", "danger");

    let targetData = db.account?.email === email ? db : await fetchAccountFromNeon(email);
    if (!targetData || !targetData.account) {
      return showToast("Yeh email registered nahi hai.", "danger");
    }

    pendingRecoveryEmail = email;
    db = {
      ...defaultDB(),
      ...targetData,
      sessionYear: targetData.sessionYear || "2026-2027",
      geofence: { ...defaultDB().geofence, ...(targetData.geofence || {}) },
      theme: { ...DEFAULT_THEME, ...(targetData.theme || {}) }
    };
    $("displayQuestion").textContent = db.account.question;
    $("recStep1").classList.add("d-none");
    $("recStep2Form").classList.remove("d-none");
  });

  $("recStep2Form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!db.account || db.account.email !== pendingRecoveryEmail) return;
    const ans = $("recoveryAnswerInput").value.trim().toLowerCase();
    const newPass = $("resetNewPass").value.trim();
    const newPin = $("resetNewPin").value.trim();

    if (ans !== db.account.answer) {
      return showToast("Security answer ghalat hai!", "danger");
    }
    if (!/^\d{4}$/.test(newPin)) {
      return showToast("PIN 4 digits ka hona chahiye.", "danger");
    }

    setLinkedEmail(pendingRecoveryEmail);
    db.account.password = newPass;
    db.account.pin = newPin;
    saveDB();
    updateLinkedEmailBadges();
    showToast("Password aur PIN reset ho gaye!", "success");
    showAuthCard("pinLoginCard");
  });
}

function switchEmailTab(tab) {
  if (tab === "login") {
    $("tabEmailLoginBtn").classList.add("active");
    $("tabEmailRegisterBtn").classList.remove("active");
    $("emailLoginForm").classList.remove("d-none");
    $("setupForm").classList.add("d-none");
    $("authCardSub").textContent = "Apni School Email se Login Karein";
  } else {
    $("tabEmailRegisterBtn").classList.add("active");
    $("tabEmailLoginBtn").classList.remove("active");
    $("setupForm").classList.remove("d-none");
    $("emailLoginForm").classList.add("d-none");
    $("authCardSub").textContent = "Naya School Account Banayein";
  }
}

function showAuthCard(cardId) {
  ["emailAuthCard", "pinLoginCard", "recoveryCard"].forEach((id) => {
    $(id)?.classList.toggle("d-none", id !== cardId);
  });
}

function openRecoveryScreen() {
  showAuthCard("recoveryCard");
  $("recStep1").classList.remove("d-none");
  $("recStep2Form").classList.add("d-none");
  $("recoveryTargetEmail").value = linkedEmail || "";
}

function populateTeacherLoginDropdown() {
  const sel = $("loginTeacherSelect");
  if (!sel) return;
  if (!db.teachers.length) {
    sel.innerHTML = `<option value="">No teachers added yet</option>`;
    return;
  }
  sel.innerHTML = db.teachers
    .map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.staffId)}) - ${esc(t.assignedClass)}</option>`)
    .join("");
}

function initTeacherQuickActions() {
  document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-jump-tab");
      const navBtn = document.querySelector(`#appSidebar [data-bs-target="${target}"]`);
      if (navBtn) {
        bootstrap.Tab.getOrCreateInstance(navBtn).show();
      }
    });
  });
}

function updateAdmissionTeacherStatus() {
  const classSel = $("admitClass");
  const secSel = $("admitSection");
  const banner = $("admitTeacherBanner");
  const bannerText = $("admitTeacherBannerText");
  const goBtn = $("admitGoTeachersBtn");
  const admitBtn = $("admitBtn");
  if (!classSel || !secSel || !banner || !bannerText) return;

  const cls = classSel.value;
  const sec = secSel.value;
  const assignedTch = getAssignedTeacher(cls, sec);

  if (assignedTch) {
    banner.className = "alert alert-success py-2 px-3 mb-3 small fw-semibold d-flex align-items-center justify-content-between flex-wrap gap-2";
    bannerText.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Assigned Class Teacher: <strong>${esc(assignedTch.name)}</strong> (${esc(assignedTch.staffId)}) — ${esc(cls)} (${esc(sec)})`;
    goBtn?.classList.add("d-none");
    if (admitBtn) admitBtn.disabled = false;
  } else {
    banner.className = "alert alert-danger py-2 px-3 mb-3 small fw-semibold d-flex align-items-center justify-content-between flex-wrap gap-2";
    bannerText.innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i>Warning: <strong>${esc(cls)} (${esc(sec)})</strong> ko abhi koi teacher assign nahi hoa! Pehle teacher assign karein.`;
    if (session.role === "admin") {
      goBtn?.classList.remove("d-none");
    } else {
      goBtn?.classList.add("d-none");
    }
    if (admitBtn) admitBtn.disabled = true;
  }
}

function applyAdmissionRoleState() {
  const teacher = getActiveTeacher();
  const classSel = $("admitClass");
  const secSel = $("admitSection");
  if (!classSel || !secSel) return;

  if (teacher) {
    classSel.value = teacher.assignedClass;
    secSel.value = teacher.assignedSection;
    classSel.disabled = true;
    secSel.disabled = true;
    $("admitRoleNote").innerHTML = `<i class="bi bi-lock-fill me-1"></i>Auto-Assigned Class: ${esc(teacher.assignedClass)} (${esc(teacher.assignedSection)})`;
  } else {
    classSel.disabled = false;
    secSel.disabled = false;
    $("admitRoleNote").textContent = "Full Admin Access";
  }
  updateAdmissionTeacherStatus();
}

function applyDirectoryRoleState() {
  const teacher = getActiveTeacher();
  const dirCls = $("dirClassFilter");
  if (!dirCls) return;
  if (teacher) {
    dirCls.value = teacher.assignedClass;
    dirCls.disabled = true;
  } else {
    dirCls.disabled = false;
  }
}

function applyMarksRoleState() {
  const teacher = getActiveTeacher();
  const cFilter = $("mkClassFilter");
  const sFilter = $("mkSectionFilter");
  const tag = $("mkRoleAccessTag");
  if (!cFilter || !sFilter) return;

  if (teacher) {
    cFilter.value = teacher.assignedClass;
    sFilter.value = teacher.assignedSection;
    cFilter.disabled = true;
    sFilter.disabled = true;
    if (tag) {
      tag.innerHTML = `<i class="bi bi-lock-fill me-1"></i>Class Locked: ${esc(teacher.assignedClass)} (${esc(teacher.assignedSection)})`;
    }
    if ($("rcTeacherNameInput")) {
      $("rcTeacherNameInput").value = teacher.name;
    }
  } else {
    cFilter.disabled = false;
    sFilter.disabled = false;
    if (tag) {
      tag.innerHTML = `<i class="bi bi-shield-check me-1"></i>Full School Access`;
    }
  }
}

function unlockDashboard(role, teacherId) {
  session = { role, teacherId };
  isResultRegisterOpen = false;
  $("loginView").classList.add("d-none");
  $("appView").classList.remove("d-none");

  const isAdmin = role === "admin";
  const teacher = getActiveTeacher();

  $("roleBadge").textContent = isAdmin
    ? "Principal / Admin"
    : `Teacher: ${teacher ? teacher.name : "Staff"}`;

  $("adminDashView")?.classList.toggle("d-none", !isAdmin);
  $("teacherHomeView")?.classList.toggle("d-none", isAdmin);

  if ($("navHomeLabel")) {
    $("navHomeLabel").textContent = isAdmin ? "Dashboard" : "My Workspace";
  }

  $("navTeacherAtt")?.classList.toggle("d-none", !isAdmin);
  $("openAdminPanelBtn")?.classList.toggle("d-none", !isAdmin);

  if ($("dashClass")) $("dashClass").value = "__NONE__";

  const homeNav = $("navHomeBtn");
  if (homeNav) bootstrap.Tab.getOrCreateInstance(homeNav).show();

  applySessionYearUI();
  updateLinkedEmailBadges();
  applyAdmissionRoleState();
  applyDirectoryRoleState();
  applyMarksRoleState();

  if (!isAdmin && teacher) {
    $("saClass").value = teacher.assignedClass;
    $("saSection").value = teacher.assignedSection;
    $("saClass").disabled = true;
    $("saSection").disabled = true;
  } else {
    if ($("saClass")) $("saClass").disabled = false;
    if ($("saSection")) $("saSection").disabled = false;
  }

  refreshAllViews();
}

function refreshAllViews() {
  applySessionYearUI();
  if (session.role === "teacher") {
    renderTeacherWorkspace();
  } else {
    renderDashboard();
  }
  updateAdmissionTeacherStatus();
  renderDirectory();
  renderStudentAttendance();
  refreshMarksStudentList();
  renderTeachersTable();
}

// ========================================================
// SMART LIGHT / DARK ADAPTIVE THEME ENGINE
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

function applyThemeToDOM(t) {
  const th = { ...DEFAULT_THEME, ...(t || {}) };
  document.body.classList.toggle("theme-light", isThemeLight(th));
  document.body.style.background = buildBgCss(th.bodyType, th.bodyC1, th.bodyC2, th.bodyDir);
  const loginView = $("loginView");
  if (loginView) {
    loginView.style.background = buildBgCss(
      th.loginType,
      th.loginC1,
      th.loginC2,
      th.loginDir,
      th.loginImg,
      th.loginOverlay
    );
  }
}

// ========================================================
// B-FORM AUTO-DASH (00000-0000000-0)
// ========================================================
function initBFormAutoDash() {
  document.addEventListener("input", (e) => {
    if (!e.target.classList.contains("bform-auto-dash")) return;
    const formatted = formatBFormDigits(e.target.value);
    e.target.value = formatted;

    if (e.target.id === "admitBFormInput") {
      const exists =
        formatted.length === 15 &&
        db.students.some((s) => s.bFormNumber === formatted);
      $("bFormDupAlert")?.classList.toggle("d-none", !exists);
    }
  });
}

// ========================================================
// PHONE AUTO-DASH (0300-0000000)
// ========================================================
function initPhoneAutoDash() {
  document.addEventListener("input", (e) => {
    if (!e.target.classList.contains("phone-auto-dash")) return;
    e.target.value = formatPhoneDigits(e.target.value);
  });
}

// ========================================================
// TEACHER WORKSPACE RENDERER
// ========================================================
function renderTeacherWorkspace() {
  const teacher = getActiveTeacher();
  if (!teacher) return;

  const date = todayStr();
  if ($("thGreetingDate")) {
    $("thGreetingDate").textContent = `Assalam-o-Alaikum • ${date}`;
  }
  if ($("thTeacherTitle")) {
    $("thTeacherTitle").textContent = teacher.name;
  }
  if ($("thAssignedBadge")) {
    $("thAssignedBadge").innerHTML = `<i class="bi bi-mortarboard-fill text-warning me-1"></i>Incharge: <strong>${esc(teacher.assignedClass)} (${esc(teacher.assignedSection)})</strong> • Staff ID: ${esc(teacher.staffId)}`;
  }

  const todayPunch = db.teacherAttendance[date]?.[teacher.id];
  const pill = $("teacherPunchPill");
  if (pill) {
    if (todayPunch && (todayPunch.status === "Present" || todayPunch.status === "Late")) {
      pill.classList.add("punched");
      if ($("thPunchHeading")) $("thPunchHeading").textContent = "Checked-In Today";
      if ($("teacherGeoStatus")) $("teacherGeoStatus").textContent = `Time: ${todayPunch.time || "Marked"}`;
      if ($("thPunchBtnText")) $("thPunchBtnText").textContent = "Done";
    } else {
      pill.classList.remove("punched");
      if ($("thPunchHeading")) $("thPunchHeading").textContent = "Daily Self Attendance";
      if ($("teacherGeoStatus")) $("teacherGeoStatus").textContent = "Tap Punch inside school";
      if ($("thPunchBtnText")) $("thPunchBtnText").textContent = "Punch";
    }
  }

  const myStudents = db.students.filter(
    (s) =>
      String(s.class).trim().toLowerCase() === String(teacher.assignedClass).trim().toLowerCase() &&
      String(s.section).trim().toLowerCase() === String(teacher.assignedSection).trim().toLowerCase()
  );

  const dayAtt = db.studentAttendance[date] || {};
  let presentCount = 0;
  const myAbsentees = [];

  myStudents.forEach((s) => {
    const st = dayAtt[s.id];
    if (st === "Present" || st === "Late") presentCount++;
    if (st === "Absent" || st === "Leave") myAbsentees.push({ ...s, status: st });
  });

  if ($("thMyTotalStd")) $("thMyTotalStd").textContent = myStudents.length;
  if ($("thMyPresent")) $("thMyPresent").textContent = presentCount;
  if ($("thMyAbsent")) $("thMyAbsent").textContent = myAbsentees.length;
  if ($("thClassLabelBadge")) {
    $("thClassLabelBadge").textContent = `${teacher.assignedClass}-${teacher.assignedSection}`;
  }

  const absBox = $("thMyAbsList");
  if (absBox) {
    if (!myAbsentees.length) {
      absBox.innerHTML = `<div class="empty py-3">Aaj aapki class mein koi student absent nahi hai.</div>`;
    } else {
      absBox.innerHTML = `
        <table class="table table-sm align-middle">
          <thead><tr><th>Roll</th><th>Student Name</th><th>Phone</th><th>Status</th></tr></thead>
          <tbody>
            ${myAbsentees
              .map(
                (a) => `
              <tr>
                <td><span class="badge bg-warning text-dark">${esc(a.rollNumber)}</span></td>
                <td class="fw-semibold">${esc(a.fullName)}</td>
                <td>${esc(a.phone)}</td>
                <td><span class="badge-s b-${esc(a.status)}">${esc(a.status)}</span></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    }
  }
}

// ========================================================
// PRINCIPAL / ADMIN DASHBOARD & QUICK FACULTY POPUP
// ========================================================
function openFacultyQuickModal() {
  const date = $("dashDate")?.value || todayStr();
  const dayRec = db.teacherAttendance[date] || {};

  if ($("fqDateLabel")) $("fqDateLabel").textContent = date;

  let presentCount = 0;
  let absentCount = 0;

  const rowsHtml = db.teachers.length
    ? db.teachers
        .map((t) => {
          const rec = dayRec[t.id] || { status: "Absent", time: "-" };
          if (rec.status === "Present" || rec.status === "Late") {
            presentCount++;
          } else {
            absentCount++;
          }
          return `
            <tr>
              <td class="fw-bold text-warning">${esc(t.staffId)}</td>
              <td class="fw-bold">${esc(t.name)}</td>
              <td>${esc(t.assignedClass)} (${esc(t.assignedSection)})</td>
              <td>${esc(t.phone || "-")}</td>
              <td><span class="badge-s b-${esc(rec.status)}">${esc(rec.status)}</span></td>
              <td>${esc(rec.time || "-")}</td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" class="empty">Koi teacher add nahi kiya gaya.</td></tr>`;

  if ($("fqTotalBadge")) $("fqTotalBadge").textContent = `Total Faculty: ${db.teachers.length}`;
  if ($("fqPresentBadge")) $("fqPresentBadge").textContent = `Present: ${presentCount}`;
  if ($("fqAbsentBadge")) $("fqAbsentBadge").textContent = `Absent / Leave: ${absentCount}`;
  if ($("fqTableBody")) $("fqTableBody").innerHTML = rowsHtml;

  const modalEl = $("facultyQuickModal");
  if (modalEl) {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

$("kpiFacultyQuickBtn")?.addEventListener("click", openFacultyQuickModal);
$("kpiStaffAttQuickBtn")?.addEventListener("click", openFacultyQuickModal);

function renderDashboard() {
  const date = $("dashDate")?.value || todayStr();
  const rawClassVal = $("dashClass")?.value ?? "__NONE__";
  const isClassSelected = rawClassVal !== "__NONE__";
  const fClass = isClassSelected ? rawClassVal : "";
  const fSec = $("dashSection")?.value || "";

  const filteredStudents = db.students.filter(
    (s) => (!fClass || s.class === fClass) && (!fSec || s.section === fSec)
  );

  $("kStudents").textContent = filteredStudents.length;
  $("kTeachers").textContent = db.teachers.length;

  const dayAtt = db.studentAttendance[date] || {};
  let counts = { Present: 0, Absent: 0, Late: 0, Leave: 0 };
  const absentees = [];

  filteredStudents.forEach((s) => {
    const st = dayAtt[s.id];
    if (st && counts[st] !== undefined) {
      counts[st]++;
      if (st === "Absent" || st === "Leave") {
        absentees.push({ ...s, status: st });
      }
    }
  });

  const markedTotal = counts.Present + counts.Absent + counts.Late + counts.Leave;
  const rate = markedTotal > 0 ? Math.round(((counts.Present + counts.Late) / markedTotal) * 100) : 0;
  $("kRate").textContent = `${rate}%`;

  const tDayAtt = db.teacherAttendance[date] || {};
  const tPresent = db.teachers.filter((t) => tDayAtt[t.id]?.status === "Present" || tDayAtt[t.id]?.status === "Late").length;
  $("kTeachAtt").textContent = `${tPresent} / ${db.teachers.length}`;

  const bar = $("attBar");
  const legend = $("attLegend");
  if (bar && legend) {
    if (markedTotal === 0) {
      bar.innerHTML = `<div class="progress-bar bg-secondary" style="width:100%">No attendance marked for ${esc(date)}</div>`;
      legend.innerHTML = `<span class="text-secondary">Attendance tab se aaj ki hazri save karein.</span>`;
    } else {
      const pPct = (counts.Present / markedTotal) * 100;
      const lPct = (counts.Late / markedTotal) * 100;
      const lvPct = (counts.Leave / markedTotal) * 100;
      const aPct = (counts.Absent / markedTotal) * 100;
      bar.innerHTML = `
        <div class="progress-bar bg-success" style="width:${pPct}%">${counts.Present}</div>
        <div class="progress-bar bg-warning text-dark" style="width:${lPct}%">${counts.Late}</div>
        <div class="progress-bar bg-primary" style="width:${lvPct}%">${counts.Leave}</div>
        <div class="progress-bar bg-danger" style="width:${aPct}%">${counts.Absent}</div>
      `;
      legend.innerHTML = `
        <span class="badge-s b-Present">Present: ${counts.Present}</span>
        <span class="badge-s b-Late">Late: ${counts.Late}</span>
        <span class="badge-s b-Leave">Leave: ${counts.Leave}</span>
        <span class="badge-s b-Absent">Absent: ${counts.Absent}</span>
      `;
    }
  }

  const absCardCol = $("absCardCol");
  const attOverviewCol = $("attOverviewCol");
  const absSelectHint = $("absSelectHint");

  if (absCardCol && attOverviewCol) {
    if (!isClassSelected) {
      absCardCol.classList.add("d-none");
      attOverviewCol.classList.remove("col-lg-5");
      attOverviewCol.classList.add("col-12");
      absSelectHint?.classList.remove("d-none");
    } else {
      absCardCol.classList.remove("d-none");
      attOverviewCol.classList.remove("col-12");
      attOverviewCol.classList.add("col-lg-5");
      absSelectHint?.classList.add("d-none");
    }
  }

  if ($("absClassTag")) {
    $("absClassTag").textContent = isClassSelected
      ? `(${fClass || "All Classes"}${fSec ? " - " + fSec : ""})`
      : "";
  }

  $("absCount").textContent = absentees.length;
  const absList = $("absList");
  if (absList && isClassSelected) {
    if (!absentees.length) {
      absList.innerHTML = `<div class="empty py-4">Is tareekh ko koi student absent nahi hai.</div>`;
    } else {
      absList.innerHTML = `
        <table class="table table-sm align-middle">
          <thead><tr><th>Roll</th><th>Name</th><th>Class</th><th>Phone</th><th>Status</th></tr></thead>
          <tbody>
            ${absentees
              .map(
                (a) => `
              <tr>
                <td>${esc(a.rollNumber)}</td>
                <td class="fw-semibold">${esc(a.fullName)}</td>
                <td>${esc(a.class)}-${esc(a.section)}</td>
                <td>${esc(a.phone)}</td>
                <td><span class="badge-s b-${esc(a.status)}">${esc(a.status)}</span></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    }
  }
}

$("dashDate")?.addEventListener("change", renderDashboard);
$("dashClass")?.addEventListener("change", renderDashboard);
$("dashSection")?.addEventListener("change", renderDashboard);
$("hideAbsBtn")?.addEventListener("click", () => {
  if ($("dashClass")) $("dashClass").value = "__NONE__";
  renderDashboard();
});
$("refreshDashBtn")?.addEventListener("click", async () => {
  if (!linkedEmail) return;
  const remoteData = await fetchAccountFromNeon(linkedEmail);
  if (remoteData && remoteData.account) {
    db = {
      ...defaultDB(),
      ...remoteData,
      sessionYear: remoteData.sessionYear || "2026-2027",
      geofence: { ...defaultDB().geofence, ...(remoteData.geofence || {}) },
      theme: { ...DEFAULT_THEME, ...(remoteData.theme || {}) }
    };
    localStorage.setItem(getStoreKey(linkedEmail), JSON.stringify(db));
    applyThemeToDOM(db.theme);
    refreshAllViews();
    showToast("Neon Cloud se latest data refresh ho gaya!", "info");
  }
});

// ========================================================
// STUDENT ADMISSION (NO MANDATORY FIELDS, TEACHER CHECK KEPT)
// ========================================================
function initAdmission() {
  $("admitClass")?.addEventListener("change", updateAdmissionTeacherStatus);
  $("admitSection")?.addEventListener("change", updateAdmissionTeacherStatus);

  $("admitGoTeachersBtn")?.addEventListener("click", () => {
    const tchNav = document.querySelector('#appSidebar [data-bs-target="#tabTAtt"]');
    if (tchNav) {
      bootstrap.Tab.getOrCreateInstance(tchNav).show();
      showToast("Teachers tab se pehle class teacher add/assign karein.", "info");
    }
  });

  $("admitDob")?.addEventListener("change", () => {
    const { years, text } = calcAgeDetails($("admitDob").value);
    $("calcAgeText").textContent = text;
    $("ageWarning")?.classList.toggle("d-none", years >= 4 || !$("admitDob").value);
  });

  $("admitForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const teacher = getActiveTeacher();
    const fd = new FormData(e.target);

    const fullName = (fd.get("fullName") || "").trim();
    const fatherName = (fd.get("fatherName") || "").trim();
    const rollNumber = (fd.get("rollNumber") || "").trim();
    const cls = teacher ? teacher.assignedClass : $("admitClass").value;
    const section = teacher ? teacher.assignedSection : $("admitSection").value;
    const rawBForm = (fd.get("bFormNumber") || "").trim();
    const bFormNumber = rawBForm ? formatBFormDigits(rawBForm) : "";
    const rawPhone = (fd.get("phone") || "").trim();
    const phone = rawPhone ? formatPhoneDigits(rawPhone) : "";
    const dob = (fd.get("dob") || "").trim();
    const address = (fd.get("address") || "").trim();

    const assignedTch = getAssignedTeacher(cls, section);
    if (!assignedTch) {
      updateAdmissionTeacherStatus();
      return showToast(`Admission Blocked: ${cls} (${section}) ko abhi koi teacher assign nahi hoa! Pehle teacher assign karein.`, "danger");
    }

    // B-Form sirf tab validate hoga jab user ne type kiya ho (mandatory nahi hai)
    if (bFormNumber) {
      if (!/^\d{5}-\d{7}-\d{1}$/.test(bFormNumber)) {
        return showToast("B-Form number 13 digits (00000-0000000-0) hona chahiye.", "danger");
      }
      if (db.students.some((s) => s.bFormNumber === bFormNumber)) {
        return showToast("Yeh B-Form number pehle se maujood hai!", "danger");
      }
    }

    // Phone sirf tab validate hoga jab user ne type kiya ho (mandatory nahi hai)
    if (phone && !/^\d{4}-\d{7}$/.test(phone)) {
      return showToast("Contact number 11 digits (0300-0000000) hona chahiye.", "danger");
    }

    let bFormDoc = "";
    let bFormDocType = "";
    const file = $("bFormFile")?.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        return showToast("B-Form file 5MB se choti honi chahiye.", "danger");
      }
      bFormDoc = await readFileAsDataURL(file);
      bFormDocType = file.type;
    }

    const student = {
      id: "std_" + Date.now(),
      fullName: fullName || "-",
      fatherName: fatherName || "-",
      rollNumber: rollNumber || "-",
      class: cls,
      section,
      bFormNumber,
      phone: phone || "-",
      dob,
      address: address || "-",
      bFormDoc,
      bFormDocType,
      createdAt: todayStr()
    };

    db.students.push(student);
    saveDB();
    e.target.reset();
    applyAdmissionRoleState();

    $("ageWarning")?.classList.add("d-none");
    $("bFormDupAlert")?.classList.add("d-none");
    showToast(`${student.fullName} (${cls}-${section}) save ho gaya!`, "success");
    refreshAllViews();
  });
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ========================================================
// STUDENT DIRECTORY, AGE CHECK BADGES, VIEW B-FORM & EDIT
// ========================================================
function updateEditTeacherStatus() {
  const cls = $("editClass")?.value;
  const sec = $("editSection")?.value;
  const banner = $("editTeacherStatusBanner");
  const submitBtn = $("editStudentSubmitBtn");
  if (!banner || !cls || !sec) return;

  const assignedTch = getAssignedTeacher(cls, sec);
  if (assignedTch) {
    banner.className = "alert alert-success py-2 px-3 mb-0 small fw-semibold";
    banner.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Assigned Class Teacher: <strong>${esc(assignedTch.name)}</strong> (${esc(cls)}-${esc(sec)})`;
    if (submitBtn) submitBtn.disabled = false;
  } else {
    banner.className = "alert alert-danger py-2 px-3 mb-0 small fw-semibold";
    banner.innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i>Warning: <strong>${esc(cls)} (${esc(sec)})</strong> ko koi teacher assign nahi hoa! Is class mein shift nahi kar sakte.`;
    if (submitBtn) submitBtn.disabled = true;
  }
}

function initDirectory() {
  $("searchBox")?.addEventListener("input", renderDirectory);
  $("dirClassFilter")?.addEventListener("change", renderDirectory);
  $("filterAge")?.addEventListener("change", renderDirectory);
  $("editClass")?.addEventListener("change", updateEditTeacherStatus);
  $("editSection")?.addEventListener("change", updateEditTeacherStatus);

  $("dirBody")?.addEventListener("click", (e) => {
    const viewBtn = e.target.closest(".btn-view-bform");
    const editBtn = e.target.closest(".btn-edit-std");
    const delBtn = e.target.closest(".btn-del-std");

    if (viewBtn) {
      const std = db.students.find((s) => s.id === viewBtn.dataset.id);
      if (std) openBFormViewer(std);
    } else if (editBtn) {
      const std = db.students.find((s) => s.id === editBtn.dataset.id);
      if (std) openEditStudentModal(std);
    } else if (delBtn) {
      const std = db.students.find((s) => s.id === delBtn.dataset.id);
      if (std && confirm(`Kya aap ${std.fullName} ka record delete karna chahte hain?`)) {
        db.students = db.students.filter((s) => s.id !== std.id);
        delete db.marks[std.id];
        saveDB();
        showToast("Student record delete ho gaya.", "info");
        refreshAllViews();
      }
    }
  });

  $("editStudentForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("editStudentId").value;
    const std = db.students.find((s) => s.id === id);
    if (!std) return;

    const teacher = getActiveTeacher();
    const targetClass = teacher ? teacher.assignedClass : $("editClass").value;
    const targetSection = teacher ? teacher.assignedSection : $("editSection").value;

    const assignedTch = getAssignedTeacher(targetClass, targetSection);
    if (!assignedTch) {
      updateEditTeacherStatus();
      return showToast(`Update Blocked: ${targetClass} (${targetSection}) ko abhi koi teacher assign nahi hoa!`, "danger");
    }

    const rawBForm = ($("editBFormNumber").value || "").trim();
    const bFormNumber = rawBForm ? formatBFormDigits(rawBForm) : "";
    if (bFormNumber) {
      if (!/^\d{5}-\d{7}-\d{1}$/.test(bFormNumber)) {
        return showToast("B-Form format 00000-0000000-0 hona chahiye.", "danger");
      }
      if (db.students.some((s) => s.id !== id && s.bFormNumber === bFormNumber)) {
        return showToast("Yeh B-Form kisi aur student ke paas registered hai!", "danger");
      }
    }

    const rawPhone = ($("editPhone").value || "").trim();
    const phone = rawPhone ? formatPhoneDigits(rawPhone) : "";
    if (phone && !/^\d{4}-\d{7}$/.test(phone)) {
      return showToast("Contact number 11 digits (0300-0000000) hona chahiye.", "danger");
    }

    std.fullName = $("editFullName").value.trim() || "-";
    std.fatherName = $("editFatherName").value.trim() || "-";
    std.rollNumber = $("editRollNumber").value.trim() || "-";
    std.class = targetClass;
    std.section = targetSection;
    std.dob = $("editDob").value;
    std.phone = phone || "-";
    std.bFormNumber = bFormNumber;

    const file = $("editBFormFile")?.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        return showToast("File 5MB se choti honi chahiye.", "danger");
      }
      std.bFormDoc = await readFileAsDataURL(file);
      std.bFormDocType = file.type;
    }

    saveDB();
    bootstrap.Modal.getInstance($("editStudentModal"))?.hide();
    showToast("Student record update ho gaya!", "success");
    refreshAllViews();
  });

  $("downloadBFormBtn")?.addEventListener("click", () => {
    if (!currentBFormData.url) return;
    const a = document.createElement("a");
    a.href = currentBFormData.url;
    a.download = currentBFormData.name || "B-Form.png";
    a.click();
  });
}

function renderDirectory() {
  const tbody = $("dirBody");
  if (!tbody) return;

  const q = ($("searchBox")?.value || "").trim().toLowerCase();
  const fClass = $("dirClassFilter")?.value || "";
  const ageFilter = $("filterAge")?.value || "all";

  let under4Count = 0;

  let list = db.students.filter((s) => {
    if (session.role === "teacher") {
      const t = getActiveTeacher();
      if (t && (s.class !== t.assignedClass || s.section !== t.assignedSection)) return false;
    } else if (fClass && s.class !== fClass) {
      return false;
    }

    const matchText =
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.fatherName.toLowerCase().includes(q) ||
      s.rollNumber.toLowerCase().includes(q) ||
      s.class.toLowerCase().includes(q) ||
      (s.bFormNumber || "").includes(q);
    if (!matchText) return false;

    const { years } = calcAgeDetails(s.dob);
    if (ageFilter === "under4") return s.dob && years < 4;
    if (ageFilter === "4to6") return years >= 4 && years <= 6;
    if (ageFilter === "7to10") return years >= 7 && years <= 10;
    if (ageFilter === "above10") return years >= 11;
    return true;
  });

  list.forEach((s) => {
    if (s.dob && calcAgeDetails(s.dob).years < 4) under4Count++;
  });

  if ($("dirTotalCountBadge")) {
    $("dirTotalCountBadge").textContent = `Showing: ${list.length} Student${list.length === 1 ? "" : "s"}`;
  }
  if ($("dirUnder4Badge")) {
    if (under4Count > 0) {
      $("dirUnder4Badge").classList.remove("d-none");
      $("dirUnder4Badge").innerHTML = `<i class="bi bi-exclamation-triangle-fill me-1"></i>Under 4 yrs: ${under4Count}`;
    } else {
      $("dirUnder4Badge").classList.add("d-none");
    }
  }

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">Koi student record nahi mila.</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map((s) => {
      const age = calcAgeDetails(s.dob);
      const isUnder4 = s.dob && age.years < 4;
      const ageCheckBadge = !s.dob
        ? ""
        : isUnder4
          ? `<span class="badge bg-danger ms-1" title="Age 4 saal se kam hai"><i class="bi bi-exclamation-circle-fill"></i> &lt;4 yrs</span>`
          : `<span class="badge bg-success bg-opacity-75 ms-1" title="Eligible Age (4+ yrs)"><i class="bi bi-check-lg"></i></span>`;

      const docBtn = s.bFormDoc
        ? `<button class="btn btn-sm btn-outline-info btn-view-bform" data-id="${esc(s.id)}" title="View B-Form"><i class="bi bi-file-earmark-image"></i> View</button>`
        : `<span class="badge bg-secondary bg-opacity-50">No File</span>`;
      return `
      <tr>
        <td class="fw-bold">${esc(s.fullName)}</td>
        <td>${esc(s.fatherName)}</td>
        <td><span class="badge bg-warning text-dark">${esc(s.rollNumber)}</span></td>
        <td>
          <div class="d-flex align-items-center">
            <span class="${isUnder4 ? "text-warning fw-bold" : ""}">${esc(age.text)}</span>
            ${ageCheckBadge}
          </div>
          <small class="text-secondary">${esc(s.dob || "-")}</small>
        </td>
        <td>${esc(s.class)} (${esc(s.section)})</td>
        <td>${esc(s.phone)}</td>
        <td><div class="small fw-semibold">${esc(s.bFormNumber || "-")}</div>${docBtn}</td>
        <td class="text-nowrap">
          <button class="btn btn-sm btn-outline-warning btn-edit-std me-1" data-id="${esc(s.id)}" title="Edit"><i class="bi bi-pencil-square"></i></button>
          <button class="btn btn-sm btn-outline-danger btn-del-std" data-id="${esc(s.id)}" title="Delete"><i class="bi bi-trash"></i></button>
        </td>
      </tr>`;
    })
    .join("");
}

function openBFormViewer(std) {
  $("viewBFormTitle").textContent = `B-Form: ${std.fullName} (${std.bFormNumber || "-"})`;
  const body = $("viewBFormBody");
  currentBFormData = { url: std.bFormDoc, name: `${std.fullName}_BForm` };

  if (std.bFormDocType === "application/pdf") {
    body.innerHTML = `<iframe src="${std.bFormDoc}" style="width:100%;height:500px;border:none;border-radius:8px;"></iframe>`;
  } else {
    body.innerHTML = `<img src="${std.bFormDoc}" alt="B-Form" style="max-width:100%;max-height:520px;border-radius:10px;">`;
  }
  new bootstrap.Modal($("viewBFormModal")).show();
}

function openEditStudentModal(std) {
  const teacher = getActiveTeacher();
  $("editStudentId").value = std.id;
  $("editFullName").value = std.fullName === "-" ? "" : std.fullName;
  $("editFatherName").value = std.fatherName === "-" ? "" : std.fatherName;
  $("editRollNumber").value = std.rollNumber === "-" ? "" : std.rollNumber;
  $("editClass").value = std.class;
  $("editSection").value = std.section;
  $("editClass").disabled = !!teacher;
  $("editSection").disabled = !!teacher;
  $("editDob").value = std.dob || "";
  $("editPhone").value = std.phone === "-" ? "" : formatPhoneDigits(std.phone);
  $("editBFormNumber").value = std.bFormNumber || "";
  $("editBFormFile").value = "";
  $("currentBFormStatus").textContent = std.bFormDoc
    ? "B-Form file pehle se uploaded hai (nayi file select karne par replace hogi)."
    : "Abhi koi B-Form image/PDF upload nahi hai.";
  updateEditTeacherStatus();
  new bootstrap.Modal($("editStudentModal")).show();
}

// ========================================================
// STUDENT ATTENDANCE
// ========================================================
function initStudentAttendance() {
  $("saDate")?.addEventListener("change", renderStudentAttendance);
  $("saClass")?.addEventListener("change", renderStudentAttendance);
  $("saSection")?.addEventListener("change", renderStudentAttendance);

  $("saAllBtn")?.addEventListener("click", () => {
    document.querySelectorAll('#saBody input[value="Present"]').forEach((r) => (r.checked = true));
    showToast("Sab students ko Present mark kar diya gaya. Ab Save dabayein.", "info");
  });

  $("saSaveBtn")?.addEventListener("click", () => {
    const date = $("saDate").value || todayStr();
    if (!db.studentAttendance[date]) db.studentAttendance[date] = {};

    const rows = $("saBody").querySelectorAll("tr[data-sid]");
    if (!rows.length) return showToast("Is class mein koi student nahi hai.", "danger");

    rows.forEach((tr) => {
      const sid = tr.dataset.sid;
      const checked = tr.querySelector("input[type=radio]:checked");
      if (checked) db.studentAttendance[date][sid] = checked.value;
    });

    saveDB();
    if (session.role === "teacher") {
      renderTeacherWorkspace();
    } else {
      renderDashboard();
    }
    showToast(`Attendance (${date}) save ho gayi!`, "success");
  });
}

function renderStudentAttendance() {
  const tbody = $("saBody");
  if (!tbody) return;

  const date = $("saDate")?.value || todayStr();
  const cls = $("saClass")?.value || "Class 1";
  const sec = $("saSection")?.value || "A";
  const savedDay = db.studentAttendance[date] || {};

  const students = db.students.filter((s) => s.class === cls && s.section === sec);
  if (!students.length) {
    tbody.innerHTML = `<tr><td colspan="3" class="empty">Is class aur section mein koi student dakhil nahi hai.</td></tr>`;
    return;
  }

  tbody.innerHTML = students
    .map((s) => {
      const cur = savedDay[s.id] || "Present";
      const statuses = ["Present", "Absent", "Late", "Leave"];
      return `
      <tr data-sid="${esc(s.id)}">
        <td><span class="badge bg-warning text-dark">${esc(s.rollNumber)}</span></td>
        <td class="fw-bold">${esc(s.fullName)} <small class="text-secondary d-block">${esc(s.fatherName)}</small></td>
        <td>
          <div class="att-radio">
            ${statuses
              .map(
                (st) => `
              <input type="radio" name="att_${esc(s.id)}" id="att_${esc(s.id)}_${st}" value="${st}" ${cur === st ? "checked" : ""}>
              <label for="att_${esc(s.id)}_${st}">${st}</label>`
              )
              .join("")}
          </div>
        </td>
      </tr>`;
    })
    .join("");
}

// ========================================================
// TERM / ANNUAL RESULTS, PENDING TRACKER & REPORT CARDS
// ========================================================
function getSelectedExamTerm() {
  return $("mkExamTermSelect")?.value || "Annual Exam";
}

function getStudentTermMarks(sid, term) {
  if (!sid) return [];
  const raw = db.marks[sid];
  if (!raw) return [];
  if (Array.isArray(raw)) {
    db.marks[sid] = { "Annual Exam": raw };
    return db.marks[sid][term] || [];
  }
  return raw[term] || [];
}

function setStudentTermMarks(sid, term, list) {
  if (!db.marks[sid] || Array.isArray(db.marks[sid])) {
    const oldArr = Array.isArray(db.marks[sid]) ? db.marks[sid] : [];
    db.marks[sid] = oldArr.length ? { "Annual Exam": oldArr } : {};
  }
  db.marks[sid][term] = list;
}

function getStudentTermMeta(sid, term) {
  const raw = db.reportMeta[sid];
  if (!raw) return {};
  if (raw.year || raw.teacherName || raw.feedback) {
    db.reportMeta[sid] = { "Annual Exam": { ...raw } };
  }
  return db.reportMeta[sid][term] || {};
}

function setStudentTermMeta(sid, term, metaObj) {
  if (!db.reportMeta[sid] || db.reportMeta[sid].year) {
    const oldObj = db.reportMeta[sid]?.year ? { ...db.reportMeta[sid] } : null;
    db.reportMeta[sid] = oldObj ? { "Annual Exam": oldObj } : {};
  }
  db.reportMeta[sid][term] = metaObj;
}

function calculateGrade(pct) {
  const p = parseFloat(pct);
  if (isNaN(p)) return { grade: "-", badge: "bg-secondary" };
  if (p >= 80) return { grade: "A+", badge: "bg-success" };
  if (p >= 70) return { grade: "A", badge: "bg-success" };
  if (p >= 60) return { grade: "B", badge: "bg-info text-dark" };
  if (p >= 50) return { grade: "C", badge: "bg-warning text-dark" };
  if (p >= 33) return { grade: "D", badge: "bg-primary" };
  return { grade: "Fail", badge: "bg-danger" };
}

function setResultRegisterVisibility(open) {
  isResultRegisterOpen = !!open;
  const wrap = $("classResultBodyWrap");
  const btn = $("toggleResultRegisterBtn");
  const count = $("classResultCountBadge")?.textContent || "0";

  if (wrap) {
    wrap.classList.toggle("d-none", !isResultRegisterOpen);
  }
  if (btn) {
    btn.innerHTML = isResultRegisterOpen
      ? `<i class="bi bi-eye-slash-fill me-1"></i>Hide Register (<span id="classResultCountBadge">${count}</span>)`
      : `<i class="bi bi-eye-fill me-1"></i>Show Register (<span id="classResultCountBadge">${count}</span>)`;
  }
}

function initMarksAndReportCard() {
  $("mkExamTermSelect")?.addEventListener("change", () => {
    resetMarkEditMode();
    refreshMarksStudentList();
  });

  $("mkClassFilter")?.addEventListener("change", () => {
    if ($("mkClassFilter").value) setResultRegisterVisibility(true);
    refreshMarksStudentList();
  });

  $("mkSectionFilter")?.addEventListener("change", () => {
    if ($("mkSectionFilter").value) setResultRegisterVisibility(true);
    refreshMarksStudentList();
  });

  $("mkStatusFilter")?.addEventListener("change", () => {
    if ($("mkStatusFilter").value !== "all") setResultRegisterVisibility(true);
    refreshMarksStudentList();
  });

  $("mkSearchInput")?.addEventListener("input", () => {
    if ($("mkSearchInput").value.trim()) setResultRegisterVisibility(true);
    refreshMarksStudentList();
  });

  $("toggleResultRegisterBtn")?.addEventListener("click", () => {
    setResultRegisterVisibility(!isResultRegisterOpen);
  });

  $("mkNextPendingBtn")?.addEventListener("click", () => {
    const term = getSelectedExamTerm();
    const baseStudents = getBaseFilteredStudentsForMarks();
    const pendingStudents = baseStudents.filter((s) => getStudentTermMarks(s.id, term).length === 0);

    if (!pendingStudents.length) {
      return showToast(`Shabash! Is class/filter mein tamam students ka ${term} result complete hai.`, "success");
    }

    const currentSid = $("mkStudentSelect")?.value;
    const curIdx = pendingStudents.findIndex((s) => s.id === currentSid);
    const nextStd = pendingStudents[(curIdx + 1) % pendingStudents.length];

    if ($("mkStatusFilter") && $("mkStatusFilter").value === "completed") {
      $("mkStatusFilter").value = "pending";
      refreshMarksStudentList();
    }

    if ($("mkStudentSelect")) {
      $("mkStudentSelect").value = nextStd.id;
      resetMarkEditMode();
      renderSelectedStudentMarks();
      $("mkObtainInput")?.focus();
      showToast(`Pending Student: ${nextStd.fullName} (Roll #${nextStd.rollNumber}) load ho gaya!`, "warning");
    }
  });

  $("mkStudentSelect")?.addEventListener("change", () => {
    resetMarkEditMode();
    renderSelectedStudentMarks();
  });

  $("mkSubjectSelect")?.addEventListener("change", () => {
    const isCustom = $("mkSubjectSelect").value === "__CUSTOM__";
    $("mkCustomSubjectWrap")?.classList.toggle("d-none", !isCustom);
    if (isCustom) $("mkCustomSubjectInput").focus();
  });

  $("cancelEditMarkBtn")?.addEventListener("click", () => {
    resetMarkEditMode();
    renderSelectedStudentMarks();
  });

  $("addMarkForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const sid = $("mkStudentSelect").value;
    const term = getSelectedExamTerm();
    if (!sid) return showToast("Pehle student select karein.", "danger");

    const std = db.students.find((s) => s.id === sid);
    if (!std) return showToast("Student record nahi mila.", "danger");

    // Ensure teacher sirf apni class ke student ke marks save kare
    const activeTeacher = getActiveTeacher();
    if (activeTeacher) {
      const sameClass = String(std.class).trim().toLowerCase() === String(activeTeacher.assignedClass).trim().toLowerCase();
      const sameSec = String(std.section).trim().toLowerCase() === String(activeTeacher.assignedSection).trim().toLowerCase();
      if (!sameClass || !sameSec) {
        return showToast("Access Denied: Aap sirf apni assigned class ke marks add kar sakte hain.", "danger");
      }
    }

    let subject = $("mkSubjectSelect").value;
    if (subject === "__CUSTOM__") {
      subject = $("mkCustomSubjectInput").value.trim();
    }
    if (!subject) return showToast("Subject ka naam likhein.", "danger");

    const obtain = parseFloat($("mkObtainInput").value);
    const total = parseFloat($("mkTotalInput").value);

    if (isNaN(obtain) || isNaN(total) || total <= 0 || obtain < 0 || obtain > total) {
      return showToast("Sahi Obtain aur Total marks enter karein.", "danger");
    }

    const entries = [...getStudentTermMarks(sid, term)];
    const targetName = (editingSubjectName || subject).toLowerCase();
    const existingIdx = entries.findIndex((m) => m.subject.toLowerCase() === targetName);

    if (existingIdx >= 0) {
      entries[existingIdx] = { subject, obtain, total };
    } else {
      entries.push({ subject, obtain, total });
    }

    setStudentTermMarks(sid, term, entries);
    saveDB();

    const wasEdit = !!editingSubjectName;
    resetMarkEditMode();
    showToast(
      wasEdit ? `${subject} (${term}) ke marks update ho gaye!` : `${subject} (${term}) ke marks save ho gaye!`,
      "success"
    );
    refreshMarksStudentList();
  });

  $("mkMarksBody")?.addEventListener("click", (e) => {
    const editBtn = e.target.closest(".btn-edit-mark");
    const delBtn = e.target.closest(".btn-del-mark");
    const sid = $("mkStudentSelect").value;
    const term = getSelectedExamTerm();
    if (!sid) return;

    if (editBtn) {
      const idx = parseInt(editBtn.dataset.idx, 10);
      const entries = getStudentTermMarks(sid, term);
      const item = entries[idx];
      if (!item) return;

      editingSubjectName = item.subject;
      renderSelectedStudentMarks();

      const subSel = $("mkSubjectSelect");
      const hasOption = Array.from(subSel.options).some((o) => o.value === item.subject);
      if (hasOption) {
        subSel.value = item.subject;
        $("mkCustomSubjectWrap")?.classList.add("d-none");
      } else {
        subSel.value = "__CUSTOM__";
        $("mkCustomSubjectWrap")?.classList.remove("d-none");
        $("mkCustomSubjectInput").value = item.subject;
      }

      $("mkObtainInput").value = item.obtain;
      $("mkTotalInput").value = item.total;
      $("mkFormHeading").innerHTML = `<i class="bi bi-pencil-square text-info me-2"></i>Update Marks: ${esc(item.subject)}`;
      $("saveMarkBtn").innerHTML = `<i class="bi bi-check2-circle me-1"></i>Update Subject Marks`;
      $("cancelEditMarkBtn")?.classList.remove("d-none");
      $("mkObtainInput").focus();
    } else if (delBtn) {
      const idx = parseInt(delBtn.dataset.idx, 10);
      const entries = [...getStudentTermMarks(sid, term)];
      entries.splice(idx, 1);
      setStudentTermMarks(sid, term, entries);
      saveDB();
      resetMarkEditMode();
      refreshMarksStudentList();
    }
  });

  $("clearStudentMarksBtn")?.addEventListener("click", () => {
    const sid = $("mkStudentSelect").value;
    const term = getSelectedExamTerm();
    if (!sid) return;
    if (confirm(`Kya aap is student ke ${term} ke saare marks clear karna chahte hain?`)) {
      setStudentTermMarks(sid, term, []);
      saveDB();
      resetMarkEditMode();
      refreshMarksStudentList();
    }
  });

  $("classResultBody")?.addEventListener("click", (e) => {
    const editStdBtn = e.target.closest(".btn-res-edit");
    const viewRcBtn = e.target.closest(".btn-res-view");
    const pngRcBtn = e.target.closest(".btn-res-png");

    if (editStdBtn) {
      const sid = editStdBtn.dataset.sid;
      if ($("mkStudentSelect")) {
        $("mkStudentSelect").value = sid;
        resetMarkEditMode();
        renderSelectedStudentMarks();
        $("mkStudentSelect").scrollIntoView({ behavior: "smooth", block: "center" });
        showToast("Student selected — ab aap neeche marks add ya update kar sakte hain.", "info");
      }
    } else if (viewRcBtn) {
      const sid = viewRcBtn.dataset.sid;
      if ($("mkStudentSelect")) $("mkStudentSelect").value = sid;
      renderSelectedStudentMarks();
      openReportCardPreview(sid);
    } else if (pngRcBtn) {
      const sid = pngRcBtn.dataset.sid;
      if ($("mkStudentSelect")) $("mkStudentSelect").value = sid;
      renderSelectedStudentMarks();
      exportReportCardAsPNG(sid);
    }
  });

  $("generateReportCardBtn")?.addEventListener("click", () => {
    openReportCardPreview($("mkStudentSelect")?.value);
  });

  $("printReportCardBtn")?.addEventListener("click", () => {
    document.body.classList.remove("bulk-printing");
    window.print();
  });

  $("downloadReportCardPngBtn")?.addEventListener("click", () => {
    exportReportCardAsPNG($("mkStudentSelect")?.value);
  });

  $("bulkDownloadPdfBtn")?.addEventListener("click", () => {
    exportBulkReportCardsPDF();
  });
}

function resetMarkEditMode() {
  editingSubjectName = null;
  if ($("mkObtainInput")) $("mkObtainInput").value = "";
  if ($("mkCustomSubjectInput")) $("mkCustomSubjectInput").value = "";
  if ($("mkFormHeading")) {
    $("mkFormHeading").innerHTML = `<i class="bi bi-journal-plus text-warning me-2"></i>2. Add / Update Marks`;
  }
  if ($("saveMarkBtn")) {
    $("saveMarkBtn").innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Save Subject Marks`;
  }
  $("cancelEditMarkBtn")?.classList.add("d-none");
}

function getBaseFilteredStudentsForMarks() {
  const teacher = getActiveTeacher();
  const fClass = teacher ? teacher.assignedClass : ($("mkClassFilter")?.value || "");
  const fSec = teacher ? teacher.assignedSection : ($("mkSectionFilter")?.value || "");
  const q = ($("mkSearchInput")?.value || "").trim().toLowerCase();

  return db.students.filter((s) => {
    if (fClass && String(s.class).trim().toLowerCase() !== String(fClass).trim().toLowerCase()) return false;
    if (fSec && String(s.section).trim().toLowerCase() !== String(fSec).trim().toLowerCase()) return false;
    if (q && !s.fullName.toLowerCase().includes(q) && !s.rollNumber.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

function getFilteredStudentsForMarks() {
  const term = getSelectedExamTerm();
  const statusFilter = $("mkStatusFilter")?.value || "all";
  const base = getBaseFilteredStudentsForMarks();

  return base.filter((s) => {
    const hasMarks = getStudentTermMarks(s.id, term).length > 0;
    if (statusFilter === "pending") return !hasMarks;
    if (statusFilter === "completed") return hasMarks;
    return true;
  });
}

function refreshMarksStudentList() {
  const sel = $("mkStudentSelect");
  if (!sel) return;

  const term = getSelectedExamTerm();
  const prevSid = sel.value;
  const baseList = getBaseFilteredStudentsForMarks();
  const list = getFilteredStudentsForMarks();

  const pendingTotal = baseList.filter((s) => getStudentTermMarks(s.id, term).length === 0).length;
  const completedTotal = baseList.length - pendingTotal;

  if ($("mkPendingBtnCount")) $("mkPendingBtnCount").textContent = pendingTotal;
  if ($("mkGlobalPendingBadge")) {
    if (pendingTotal > 0) {
      $("mkGlobalPendingBadge").classList.remove("d-none");
      $("mkGlobalPendingBadge").innerHTML = `<i class="bi bi-hourglass-split me-1"></i>Pending: ${pendingTotal}`;
    } else {
      $("mkGlobalPendingBadge").classList.add("d-none");
    }
  }
  if ($("classResultPendingBadge")) $("classResultPendingBadge").textContent = `Pending: ${pendingTotal}`;
  if ($("classResultDoneBadge")) $("classResultDoneBadge").textContent = `Completed: ${completedTotal}`;
  if ($("bulkDownloadPdfBtn")) {
    $("bulkDownloadPdfBtn").classList.toggle("d-none", completedTotal === 0);
  }

  if (!list.length) {
    sel.innerHTML = `<option value="">No students found in this filter</option>`;
  } else {
    sel.innerHTML = list
      .map((s) => {
        const isDone = getStudentTermMarks(s.id, term).length > 0;
        const statusTag = isDone ? "✅" : "⏳";
        return `<option value="${esc(s.id)}">${statusTag} ${esc(s.fullName)} (Roll: ${esc(s.rollNumber)} | ${esc(s.class)}-${esc(s.section)})</option>`;
      })
      .join("");
    if (list.some((s) => s.id === prevSid)) {
      sel.value = prevSid;
    }
  }
  renderSelectedStudentMarks();
  renderClassResultRegister();
}

function getSubjectsForClass(cls) {
  if (["ECE", "Nursery", "Prep"].includes(cls)) return PUNJAB_SUBJECTS.early;
  if (["Class 1", "Class 2", "Class 3", "Class 4", "Class 5"].includes(cls)) return PUNJAB_SUBJECTS.primary;
  if (["Class 6", "Class 7", "Class 8"].includes(cls)) return PUNJAB_SUBJECTS.middle;
  return PUNJAB_SUBJECTS.high;
}

function renderSelectedStudentMarks() {
  const sid = $("mkStudentSelect")?.value;
  const term = getSelectedExamTerm();
  const std = db.students.find((s) => s.id === sid);
  const tbody = $("mkMarksBody");
  const tfoot = $("mkMarksFoot");
  const subSel = $("mkSubjectSelect");
  const statusHint = $("mkStudentStatusHint");

  if (!std) {
    $("mkSelectedStudentInfo").textContent = "Student select karein";
    if (statusHint) statusHint.textContent = "";
    tbody.innerHTML = `<tr><td colspan="5" class="empty">Pehle student select karein.</td></tr>`;
    tfoot?.classList.add("d-none");
    $("clearStudentMarksBtn")?.classList.add("d-none");

    const fClass = $("mkClassFilter")?.value || "";
    const fSec = $("mkSectionFilter")?.value || "";
    if ($("rcTeacherNameInput")) {
      $("rcTeacherNameInput").value = fClass ? getAssignedTeacherName(fClass, fSec) : "";
    }
    if ($("rcSchoolYearInput")) {
      $("rcSchoolYearInput").value = getActiveSessionYear();
    }
    return;
  }

  // SECURITY CHECK: Agar Teacher login hai to sirf apni class ka student load ho
  const activeTeacher = getActiveTeacher();
  if (activeTeacher) {
    const sameClass = String(std.class).trim().toLowerCase() === String(activeTeacher.assignedClass).trim().toLowerCase();
    const sameSec = String(std.section).trim().toLowerCase() === String(activeTeacher.assignedSection).trim().toLowerCase();
    if (!sameClass || !sameSec) {
      $("mkSelectedStudentInfo").textContent = "Access Denied: Yeh student aapki class ka nahi hai.";
      tbody.innerHTML = `<tr><td colspan="5" class="empty">Sirf apni class (${esc(activeTeacher.assignedClass)}-${esc(activeTeacher.assignedSection)}) ke students ke marks enter karein.</td></tr>`;
      tfoot?.classList.add("d-none");
      return;
    }
  }

  const autoTeacher = getAssignedTeacherName(std.class, std.section);
  const entries = getStudentTermMarks(sid, term);

  if (statusHint) {
    if (entries.length === 0) {
      statusHint.className = "d-block mt-1 fw-semibold text-warning small";
      statusHint.innerHTML = `<i class="bi bi-hourglass-split me-1"></i>Status: Pending — Is student ke ${esc(term)} ke marks abhi enter nahi hoye.`;
    } else {
      statusHint.className = "d-block mt-1 fw-semibold text-success small";
      statusHint.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Status: Completed (${entries.length} Subjects Entered)`;
    }
  }

  $("mkSelectedStudentInfo").textContent = `${std.fullName} — ${std.class} (${std.section}) | Teacher: ${autoTeacher} | ${term}`;

  const enteredNames = entries
    .filter((m) => !editingSubjectName || m.subject.toLowerCase() !== editingSubjectName.toLowerCase())
    .map((m) => m.subject.toLowerCase());

  const targetClassForSubjects = activeTeacher ? activeTeacher.assignedClass : std.class;
  const boardSubs = getSubjectsForClass(targetClassForSubjects);
  const remaining = boardSubs.filter((sub) => !enteredNames.includes(sub.toLowerCase()));

  subSel.innerHTML =
    remaining.map((sub) => `<option value="${esc(sub)}">${esc(sub)}</option>`).join("") +
    `<option value="__CUSTOM__">+ Custom Subject...</option>`;

  $("mkSubjectHint").textContent = `${remaining.length} subjects baqi hain (${targetClassForSubjects} — ${term}).`;
  $("mkCustomSubjectWrap")?.classList.toggle("d-none", subSel.value !== "__CUSTOM__");

  const meta = getStudentTermMeta(sid, term);
  $("rcSchoolYearInput").value = getActiveSessionYear();
  $("rcTeacherNameInput").value =
    autoTeacher !== "Class Teacher" ? autoTeacher : (meta.teacherName || autoTeacher);
  $("rcFeedbackInput").value = meta.feedback || "";

  if (!entries.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty">${esc(term)} ke liye abhi koi marks add nahi kiye gaye.</td></tr>`;
    tfoot?.classList.add("d-none");
    $("clearStudentMarksBtn")?.classList.add("d-none");
    return;
  }

  $("clearStudentMarksBtn")?.classList.remove("d-none");
  let sumObt = 0;
  let sumTot = 0;

  tbody.innerHTML = entries
    .map((m, i) => {
      sumObt += Number(m.obtain);
      sumTot += Number(m.total);
      return `
      <tr>
        <td>${i + 1}</td>
        <td class="fw-bold">${esc(m.subject)}</td>
        <td>${esc(m.obtain)}</td>
        <td>${esc(m.total)}</td>
        <td class="text-nowrap">
          <button type="button" class="btn btn-sm btn-outline-warning btn-edit-mark me-1" data-idx="${i}" title="Edit Marks">
            <i class="bi bi-pencil-square"></i>
          </button>
          <button type="button" class="btn btn-sm btn-outline-danger btn-del-mark" data-idx="${i}" title="Remove">
            <i class="bi bi-x-lg"></i>
          </button>
        </td>
      </tr>`;
    })
    .join("");

  const pct = sumTot > 0 ? ((sumObt / sumTot) * 100).toFixed(1) : "0";
  $("mkFootObt").textContent = sumObt;
  $("mkFootTot").textContent = sumTot;
  $("mkFootPct").textContent = `${pct}%`;
  tfoot?.classList.remove("d-none");
}

function renderClassResultRegister() {
  const tbody = $("classResultBody");
  if (!tbody) return;

  const term = getSelectedExamTerm();
  if ($("classResultTermLabel")) $("classResultTermLabel").textContent = term;

  const students = getFilteredStudentsForMarks();
  if ($("classResultCountBadge")) {
    $("classResultCountBadge").textContent = `${students.length}`;
  }

  if (!students.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">Is filter mein koi student nahi mila.</td></tr>`;
    return;
  }

  tbody.innerHTML = students
    .map((s) => {
      const entries = getStudentTermMarks(s.id, term);
      const subCount = entries.length;
      const teacherName = getAssignedTeacherName(s.class, s.section);
      let sumObt = 0;
      let sumTot = 0;
      entries.forEach((m) => {
        sumObt += Number(m.obtain);
        sumTot += Number(m.total);
      });
      const pct = sumTot > 0 ? ((sumObt / sumTot) * 100).toFixed(1) : "-";
      const gInfo = subCount > 0 ? calculateGrade(pct) : { grade: "⏳ Pending", badge: "bg-warning text-dark" };

      return `
      <tr>
        <td><span class="badge bg-warning text-dark">${esc(s.rollNumber)}</span></td>
        <td class="fw-bold">${esc(s.fullName)}</td>
        <td>${esc(s.class)}-${esc(s.section)}</td>
        <td><span class="text-info fw-semibold">${esc(teacherName)}</span></td>
        <td>${subCount > 0 ? `${subCount} Subjects` : `<span class="text-secondary">0 Subjects</span>`}</td>
        <td>${subCount > 0 ? `<strong>${sumObt}</strong> / ${sumTot}` : "-"}</td>
        <td class="fw-bold">${subCount > 0 ? `${pct}%` : "-"}</td>
        <td><span class="badge ${gInfo.badge}">${esc(gInfo.grade)}</span></td>
        <td class="text-nowrap">
          <button type="button" class="btn btn-sm ${subCount === 0 ? "btn-warning text-dark fw-bold" : "btn-outline-warning"} btn-res-edit me-1" data-sid="${esc(s.id)}" title="Add / Update Result">
            <i class="bi bi-pencil-square"></i> ${subCount === 0 ? "Add Marks" : "Update"}
          </button>
          <button type="button" class="btn btn-sm btn-outline-primary btn-res-view me-1" data-sid="${esc(s.id)}" title="View / Print PDF Report Card" ${subCount === 0 ? "disabled" : ""}>
            <i class="bi bi-file-earmark-pdf-fill"></i> PDF
          </button>
          <button type="button" class="btn btn-sm btn-outline-info btn-res-png" data-sid="${esc(s.id)}" title="Download PNG Image" ${subCount === 0 ? "disabled" : ""}>
            <i class="bi bi-image"></i> PNG
          </button>
        </td>
      </tr>`;
    })
    .join("");
}

function openReportCardPreview(targetSid) {
  const sid = targetSid || $("mkStudentSelect")?.value;
  const term = getSelectedExamTerm();
  const std = db.students.find((s) => s.id === sid);
  if (!std) return showToast("Pehle student select karein.", "danger");

  const entries = getStudentTermMarks(sid, term);
  if (!entries.length) {
    return showToast(`${std.fullName} ke ${term} ke marks pehle enter karein.`, "danger");
  }

  const autoTeacher = getAssignedTeacherName(std.class, std.section);
  const year = $("rcSchoolYearInput").value.trim() || getActiveSessionYear();
  const teacherName = autoTeacher !== "Class Teacher" ? autoTeacher : ($("rcTeacherNameInput").value.trim() || autoTeacher);
  const feedback = $("rcFeedbackInput").value.trim() || "Keep up the good work and continue striving for excellence!";

  setStudentTermMeta(sid, term, { year, teacherName, feedback });
  saveDB();

  if ($("rcOutTermBadge")) $("rcOutTermBadge").textContent = term.toUpperCase();
  $("rcOutName").textContent = std.fullName;
  $("rcOutClass").textContent = `${std.class} - ${std.section} (Roll #${std.rollNumber})`;
  $("rcOutYear").textContent = year;
  $("rcOutTeacher").textContent = teacherName;
  $("rcOutFeedback").textContent = feedback;

  let sumObt = 0;
  let sumTot = 0;
  $("rcOutTableBody").innerHTML = entries
    .map((m, idx) => {
      sumObt += Number(m.obtain);
      sumTot += Number(m.total);
      return `
      <tr>
        <td>${idx + 1}</td>
        <td>${esc(m.subject)}</td>
        <td>${esc(m.obtain)}</td>
        <td>${esc(m.total)}</td>
      </tr>`;
    })
    .join("");

  const pct = sumTot > 0 ? ((sumObt / sumTot) * 100).toFixed(1) : "0";
  $("rcOutTotalObt").textContent = sumObt;
  $("rcOutTotalMax").textContent = sumTot;
  $("rcOutPct").textContent = `${pct}%`;

  document.body.classList.remove("bulk-printing");
  new bootstrap.Modal($("reportCardModal")).show();
}

function buildReportCardSheetHTML(std, term, entries) {
  const meta = getStudentTermMeta(std.id, term);
  const year = $("rcSchoolYearInput")?.value.trim() || getActiveSessionYear();
  const autoTeacher = getAssignedTeacherName(std.class, std.section);
  const teacherName = autoTeacher !== "Class Teacher" ? autoTeacher : (meta.teacherName || autoTeacher);
  const feedback = meta.feedback || $("rcFeedbackInput")?.value.trim() || "Keep up the good work and continue striving for excellence!";

  let sumObt = 0;
  let sumTot = 0;
  const rowsHtml = entries
    .map((m, idx) => {
      sumObt += Number(m.obtain);
      sumTot += Number(m.total);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${esc(m.subject)}</td>
          <td>${esc(m.obtain)}</td>
          <td>${esc(m.total)}</td>
        </tr>`;
    })
    .join("");

  const pct = sumTot > 0 ? `${((sumObt / sumTot) * 100).toFixed(1)}%` : "0%";

  return `
    <div class="rc-sheet mx-auto">
      <svg class="rc-wave-tr" viewBox="0 0 220 260" preserveAspectRatio="none">
        <path d="M40,0 L115,0 C135,75 185,130 220,175 L220,220 C165,165 95,95 40,0 Z" fill="#84bd22"/>
        <path d="M85,55 C135,115 185,165 220,210 L220,260 C175,195 125,130 85,55 Z" fill="#0d1b3e"/>
      </svg>
      <svg class="rc-wave-bl" viewBox="0 0 240 280" preserveAspectRatio="none">
        <path d="M0,45 C45,120 110,195 175,280 L115,280 C70,210 25,145 0,95 Z" fill="#0d1b3e"/>
        <path d="M0,115 C45,180 95,235 140,280 L65,280 C35,240 15,205 0,175 Z" fill="#84bd22"/>
      </svg>
      <div class="rc-inner-frame">
        <div class="rc-corner-tl">❦</div>
        <div class="rc-corner-br">❦</div>
        <div class="rc-pencil" aria-hidden="true">
          <div class="rc-pencil-eraser"></div>
          <div class="rc-pencil-band"></div>
          <div class="rc-pencil-body"></div>
          <div class="rc-pencil-tip"></div>
        </div>
        <div class="rc-header">
          <img src="${DEFAULT_RC_LOGO_SVG}" alt="Logo" class="rc-logo">
          <div class="rc-title-wrap">
            <div class="rc-main-title">REPORT CARD</div>
            <div class="rc-school-name">GGPS SAWARCUP</div>
            <div class="badge bg-dark text-warning mt-1 px-3 py-1" style="font-size: 13px; letter-spacing: 0.5px;">${esc(term.toUpperCase())}</div>
          </div>
        </div>
        <div class="rc-info-grid">
          <div class="rc-info-item rc-info-full">
            <span class="rc-lbl">Student Name:</span>
            <span class="rc-val">${esc(std.fullName)}</span>
          </div>
          <div class="rc-info-item">
            <span class="rc-lbl">Class/Section:</span>
            <span class="rc-val">${esc(std.class)} - ${esc(std.section)} (Roll #${esc(std.rollNumber)})</span>
          </div>
          <div class="rc-info-item">
            <span class="rc-lbl">School Year:</span>
            <span class="rc-val">${esc(year)}</span>
          </div>
          <div class="rc-info-item rc-info-full">
            <span class="rc-lbl">Teacher Name:</span>
            <span class="rc-val">${esc(teacherName)}</span>
          </div>
        </div>
        <table class="rc-table">
          <thead>
            <tr>
              <th style="width: 13%;">Sr. No.</th>
              <th style="width: 47%;">Subject Name</th>
              <th style="width: 20%;">Obtain Marks</th>
              <th style="width: 20%;">Total Marks</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="rc-summary-row">
          <div class="rc-box rc-box-marks">
            <div class="rc-box-hdr">Overall Marks</div>
            <div class="rc-box-subhdr">
              <div>Obtained Marks</div>
              <div>Total Marks</div>
            </div>
            <div class="rc-box-vals">
              <div>${sumObt}</div>
              <div>${sumTot}</div>
            </div>
          </div>
          <div class="rc-box rc-box-pct">
            <div class="rc-box-hdr">Percentage</div>
            <div class="rc-pct-val">${pct}</div>
          </div>
        </div>
        <div class="rc-feedback-box">
          <div class="rc-box-hdr">Teacher’s Feedback</div>
          <div class="rc-feedback-text">${esc(feedback)}</div>
        </div>
        <div class="rc-sign-row">
          <div class="rc-sign-col">
            <div class="rc-sign-line"></div>
            <div class="rc-sign-lbl">Teacher Sign</div>
          </div>
          <div class="rc-sign-col">
            <div class="rc-sign-line"></div>
            <div class="rc-sign-lbl">Headmaster Sign</div>
          </div>
        </div>
      </div>
    </div>`;
}

function exportBulkReportCardsPDF() {
  const term = getSelectedExamTerm();
  const students = getBaseFilteredStudentsForMarks();
  const readyCards = students
    .map((s) => ({ std: s, entries: getStudentTermMarks(s.id, term) }))
    .filter((item) => item.entries.length > 0);

  if (!readyCards.length) {
    return showToast(`Selected filter mein kisi student ke ${term} ke marks save nahi hain.`, "danger");
  }

  const container = $("bulkPrintContainer");
  if (!container) return;

  container.innerHTML = readyCards
    .map((item) => buildReportCardSheetHTML(item.std, term, item.entries))
    .join("");

  container.classList.remove("d-none");
  document.body.classList.add("bulk-printing");

  showToast(`${readyCards.length} Report Cards PDF ke liye tayyar hain — "Save as PDF" select karein.`, "info");

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove("bulk-printing");
      container.classList.add("d-none");
      container.innerHTML = "";
    }, 500);
  }, 250);
}

function exportReportCardAsPNG(targetSid) {
  const sid = targetSid || $("mkStudentSelect")?.value;
  const term = getSelectedExamTerm();
  const std = db.students.find((s) => s.id === sid);
  if (!std) return;
  const entries = getStudentTermMarks(sid, term);
  if (!entries.length) {
    return showToast(`${std.fullName} ke ${term} ke marks maujood nahi hain.`, "danger");
  }

  const meta = getStudentTermMeta(sid, term);
  const autoTeacher = getAssignedTeacherName(std.class, std.section);
  const year = $("rcSchoolYearInput")?.value.trim() || getActiveSessionYear();
  const teacherName = autoTeacher !== "Class Teacher" ? autoTeacher : ($("rcTeacherNameInput")?.value.trim() || meta.teacherName || autoTeacher);
  const feedback = $("rcFeedbackInput")?.value.trim() || meta.feedback || "Keep up the good work and continue striving for excellence!";

  let sumObt = 0;
  let sumTot = 0;
  entries.forEach((m) => {
    sumObt += Number(m.obtain);
    sumTot += Number(m.total);
  });
  const pct = sumTot > 0 ? `${((sumObt / sumTot) * 100).toFixed(1)}%` : "0%";

  const canvas = document.createElement("canvas");
  const W = 1240;
  const H = 1754;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#84bd22";
  ctx.beginPath();
  ctx.moveTo(W - 320, 0);
  ctx.lineTo(W - 180, 0);
  ctx.quadraticCurveTo(W - 110, 140, W, 260);
  ctx.lineTo(W, 340);
  ctx.quadraticCurveTo(W - 160, 210, W - 320, 0);
  ctx.fill();

  ctx.fillStyle = "#0d1b3e";
  ctx.beginPath();
  ctx.moveTo(W - 230, 80);
  ctx.quadraticCurveTo(W - 110, 210, W, 320);
  ctx.lineTo(W, 420);
  ctx.quadraticCurveTo(W - 140, 260, W - 230, 80);
  ctx.fill();

  ctx.fillStyle = "#0d1b3e";
  ctx.beginPath();
  ctx.moveTo(0, H - 410);
  ctx.quadraticCurveTo(130, H - 230, 290, H);
  ctx.lineTo(190, H);
  ctx.quadraticCurveTo(80, H - 160, 0, H - 310);
  ctx.fill();

  ctx.fillStyle = "#84bd22";
  ctx.beginPath();
  ctx.moveTo(0, H - 280);
  ctx.quadraticCurveTo(100, H - 140, 220, H);
  ctx.lineTo(105, H);
  ctx.quadraticCurveTo(45, H - 80, 0, H - 170);
  ctx.fill();

  const pad = 54;
  ctx.strokeStyle = "#0d1b3e";
  ctx.lineWidth = 4;
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  const titleX = 485;
  ctx.fillStyle = "#0d1b3e";
  ctx.textAlign = "left";
  ctx.font = "bold 62px Arial, sans-serif";
  ctx.fillText("REPORT CARD", titleX, 152);
  ctx.font = "bold 34px Arial, sans-serif";
  ctx.fillText("GGPS SAWARCUP", titleX, 198);
  ctx.fillStyle = "#84bd22";
  ctx.font = "bold 24px Arial, sans-serif";
  ctx.fillText(term.toUpperCase(), titleX, 234);

  ctx.textAlign = "left";
  ctx.font = "bold 26px Arial, sans-serif";
  const leftX = 110;
  const rightX = W - 110;

  const drawField = (label, val, x1, x2, y) => {
    ctx.fillStyle = "#0d1b3e";
    ctx.fillText(label, x1, y);
    const lw = ctx.measureText(label).width + 14;
    ctx.fillStyle = "#111827";
    ctx.fillText(val, x1 + lw, y);
    ctx.strokeStyle = "#0d1b3e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1 + lw, y + 8);
    ctx.lineTo(x2, y + 8);
    ctx.stroke();
  };

  drawField("Student Name:", std.fullName, leftX, rightX, 300);
  drawField("Class/Section:", `${std.class} - ${std.section} (Roll #${std.rollNumber})`, leftX, 640, 355);
  drawField("School Year:", year, 670, rightX, 355);
  drawField("Teacher Name:", teacherName, leftX, rightX, 410);

  let ty = 465;
  const rowH = 54;
  const colW = [130, 510, 190, 190];
  const headers = ["Sr. No.", "Subject Name", "Obtain Marks", "Total Marks"];

  ctx.fillStyle = "#0d1b3e";
  ctx.fillRect(leftX, ty, rightX - leftX, rowH);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px Arial, sans-serif";

  let cx = leftX;
  headers.forEach((h, i) => {
    ctx.textAlign = i === 1 ? "left" : "center";
    ctx.fillText(h, i === 1 ? cx + 20 : cx + colW[i] / 2, ty + 35);
    cx += colW[i];
  });

  ty += rowH;
  entries.forEach((m, idx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(leftX, ty, rightX - leftX, rowH);
    ctx.strokeStyle = "#0d1b3e";
    ctx.lineWidth = 2;
    ctx.strokeRect(leftX, ty, rightX - leftX, rowH);

    ctx.fillStyle = "#0d1b3e";
    ctx.font = "600 24px Arial, sans-serif";
    const vals = [String(idx + 1), m.subject, String(m.obtain), String(m.total)];
    let rx = leftX;
    vals.forEach((v, i) => {
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(rx, ty);
        ctx.lineTo(rx, ty + rowH);
        ctx.stroke();
      }
      ctx.textAlign = i === 1 ? "left" : "center";
      ctx.fillText(v, i === 1 ? rx + 20 : rx + colW[i] / 2, ty + 35);
      rx += colW[i];
    });
    ty += rowH;
  });

  ty += 35;
  const box1W = 580;
  const box2W = 400;
  const boxH = 165;

  ctx.strokeStyle = "#0d1b3e";
  ctx.lineWidth = 3;
  ctx.strokeRect(leftX, ty, box1W, boxH);
  ctx.fillStyle = "#0d1b3e";
  ctx.fillRect(leftX, ty, box1W, 48);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = "bold 26px Arial, sans-serif";
  ctx.fillText("Overall Marks", leftX + box1W / 2, ty + 33);

  ctx.fillStyle = "#0d1b3e";
  ctx.font = "bold 22px Arial, sans-serif";
  ctx.fillText("Obtained Marks", leftX + box1W * 0.25, ty + 82);
  ctx.fillText("Total Marks", leftX + box1W * 0.75, ty + 82);
  ctx.beginPath();
  ctx.moveTo(leftX, ty + 96);
  ctx.lineTo(leftX + box1W, ty + 96);
  ctx.moveTo(leftX + box1W / 2, ty + 48);
  ctx.lineTo(leftX + box1W / 2, ty + boxH);
  ctx.stroke();

  ctx.font = "bold 34px Arial, sans-serif";
  ctx.fillText(String(sumObt), leftX + box1W * 0.25, ty + 142);
  ctx.fillText(String(sumTot), leftX + box1W * 0.75, ty + 142);

  const b2X = rightX - box2W;
  ctx.strokeRect(b2X, ty, box2W, boxH);
  ctx.fillStyle = "#0d1b3e";
  ctx.fillRect(b2X, ty, box2W, 48);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px Arial, sans-serif";
  ctx.fillText("Percentage", b2X + box2W / 2, ty + 33);
  ctx.fillStyle = "#0d1b3e";
  ctx.font = "bold 46px Arial, sans-serif";
  ctx.fillText(pct, b2X + box2W / 2, ty + 122);

  ty += boxH + 35;
  const fbH = 155;
  ctx.strokeRect(leftX, ty, rightX - leftX, fbH);
  ctx.fillStyle = "#0d1b3e";
  ctx.fillRect(leftX, ty, rightX - leftX, 48);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px Arial, sans-serif";
  ctx.fillText("Teacher's Feedback", W / 2, ty + 33);

  ctx.fillStyle = "#111827";
  ctx.textAlign = "left";
  ctx.font = "600 23px Arial, sans-serif";
  ctx.fillText(feedback.slice(0, 82), leftX + 24, ty + 92);
  if (feedback.length > 82) {
    ctx.fillText(feedback.slice(82, 164), leftX + 24, ty + 126);
  }

  const sigY = H - 135;
  ctx.strokeStyle = "#0d1b3e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(220, sigY);
  ctx.lineTo(520, sigY);
  ctx.moveTo(W - 520, sigY);
  ctx.lineTo(W - 220, sigY);
  ctx.stroke();

  ctx.fillStyle = "#0d1b3e";
  ctx.textAlign = "center";
  ctx.font = "bold 24px Arial, sans-serif";
  ctx.fillText("Teacher Sign", 370, sigY + 34);
  ctx.fillText("Headmaster Sign", W - 370, sigY + 34);

  const logoImg = new Image();
  logoImg.onload = () => {
    ctx.drawImage(logoImg, 315, 92, 145, 145);
    triggerCanvasDownload(canvas, `${std.fullName}_${term.replace(/\s+/g, "_")}_Report_Card.png`);
  };
  logoImg.onerror = () => {
    triggerCanvasDownload(canvas, `${std.fullName}_${term.replace(/\s+/g, "_")}_Report_Card.png`);
  };
  logoImg.src = DEFAULT_RC_LOGO_SVG;
}

function triggerCanvasDownload(canvas, filename) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  link.click();
  showToast("Report Card PNG download ho gaya!", "success");
}

// ========================================================
// TEACHER MANAGEMENT & GPS ATTENDANCE
// ========================================================
function initTeacherManagement() {
  $("taDate")?.addEventListener("change", renderTeachersTable);

  $("teacherForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const pin = fd.get("pin").trim();
    if (!/^\d{4}$/.test(pin)) {
      return showToast("PIN sirf 4 digits ka hona chahiye.", "danger");
    }

    const rawPhone = (fd.get("phone") || "").trim();
    const phone = rawPhone ? formatPhoneDigits(rawPhone) : "";
    if (phone && !/^\d{4}-\d{7}$/.test(phone)) {
      return showToast("Phone number 11 digits (0300-0000000) hona chahiye.", "danger");
    }

    db.teachers.push({
      id: "tch_" + Date.now(),
      name: fd.get("name").trim(),
      staffId: fd.get("staffId").trim(),
      department: fd.get("department").trim(),
      assignedClass: fd.get("assignedClass"),
      assignedSection: fd.get("assignedSection"),
      pin,
      phone,
      email: fd.get("email").trim(),
      deviceId: ""
    });

    saveDB();
    e.target.reset();
    bootstrap.Modal.getInstance($("teacherModal"))?.hide();
    showToast("Naya teacher add ho gaya! Ab is class mein students admit ho sakte hain.", "success");
    refreshAllViews();
  });

  $("taBody")?.addEventListener("click", (e) => {
    const editBtn = e.target.closest(".btn-edit-tch");
    const delBtn = e.target.closest(".btn-del-tch");
    const resetDevBtn = e.target.closest(".btn-reset-dev");

    if (editBtn) {
      const t = db.teachers.find((x) => x.id === editBtn.dataset.id);
      if (t) openEditTeacherModal(t);
    } else if (resetDevBtn) {
      const t = db.teachers.find((x) => x.id === resetDevBtn.dataset.id);
      if (t) {
        t.deviceId = "";
        saveDB();
        renderTeachersTable();
        showToast(`${t.name} ka device lock reset ho gaya.`, "info");
      }
    } else if (delBtn) {
      const t = db.teachers.find((x) => x.id === delBtn.dataset.id);
      if (!t) return;

      const classStds = db.students.filter(
        (s) => s.class === t.assignedClass && s.section === t.assignedSection
      );
      const otherTch = db.teachers.some(
        (x) => x.id !== t.id && x.assignedClass === t.assignedClass && x.assignedSection === t.assignedSection
      );

      let warnMsg = `Kya aap ${t.name} ko remove karna chahte hain?`;
      if (classStds.length > 0 && !otherTch) {
        warnMsg = `Warning: ${t.assignedClass} (${t.assignedSection}) mein ${classStds.length} students pehle se dakhil hain aur unka koi aur teacher nahi hai! Kya aap phir bhi ${t.name} ko remove karna chahte hain?`;
      }

      if (confirm(warnMsg)) {
        db.teachers = db.teachers.filter((x) => x.id !== t.id);
        saveDB();
        refreshAllViews();
      }
    }
  });

  $("editTeacherForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("editTeacherId").value;
    const t = db.teachers.find((x) => x.id === id);
    if (!t) return;

    const pin = $("editTPin").value.trim();
    if (!/^\d{4}$/.test(pin)) return showToast("PIN 4 digits ka hona chahiye.", "danger");

    const rawPhone = ($("editTPhone").value || "").trim();
    const phone = rawPhone ? formatPhoneDigits(rawPhone) : "";
    if (phone && !/^\d{4}-\d{7}$/.test(phone)) {
      return showToast("Phone number 11 digits (0300-0000000) hona chahiye.", "danger");
    }

    const newCls = $("editTClass").value;
    const newSec = $("editTSection").value;

    if (t.assignedClass !== newCls || t.assignedSection !== newSec) {
      const oldStds = db.students.filter(
        (s) => s.class === t.assignedClass && s.section === t.assignedSection
      );
      const hasBackupTch = db.teachers.some(
        (x) => x.id !== t.id && x.assignedClass === t.assignedClass && x.assignedSection === t.assignedSection
      );
      if (oldStds.length > 0 && !hasBackupTch) {
        if (!confirm(`Warning: ${t.assignedClass} (${t.assignedSection}) mein ${oldStds.length} students hain jo bina teacher ke reh jayenge. Kya aap phir bhi class change karna chahte hain?`)) {
          return;
        }
      }
    }

    t.name = $("editTName").value.trim();
    t.staffId = $("editTStaffId").value.trim();
    t.department = $("editTDept").value.trim();
    t.assignedClass = newCls;
    t.assignedSection = newSec;
    t.pin = pin;
    t.phone = phone;
    t.email = $("editTEmail").value.trim();

    saveDB();
    bootstrap.Modal.getInstance($("editTeacherModal"))?.hide();
    showToast("Teacher record update ho gaya!", "success");
    refreshAllViews();
  });

  $("taSaveBtn")?.addEventListener("click", () => {
    const date = $("taDate").value || todayStr();
    if (!db.teacherAttendance[date]) db.teacherAttendance[date] = {};

    $("taBody")
      .querySelectorAll("tr[data-tid]")
      .forEach((tr) => {
        const tid = tr.dataset.tid;
        const st = tr.querySelector("select.tch-att-sel").value;
        const prev = db.teacherAttendance[date][tid] || {};
        db.teacherAttendance[date][tid] = {
          status: st,
          time: st === "Absent"
            ? "-"
            : (prev.time && prev.time !== "-" ? prev.time : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))
        };
      });

    saveDB();
    renderDashboard();
    renderTeachersTable();
    showToast("Teachers attendance save ho gayi!", "success");
  });

  $("punchAttendanceBtn")?.addEventListener("click", () => {
    if (session.role !== "teacher" || !session.teacherId) return;
    const teacher = getActiveTeacher();
    if (!teacher) return;

    const fp = getDeviceFingerprint();
    if (teacher.deviceId && teacher.deviceId !== fp) {
      return showToast("Yeh account kisi aur mobile device se locked hai! Admin se device reset karwayein.", "danger");
    }

    if (!navigator.geolocation) {
      return showToast("Aapke browser mein GPS support nahi hai.", "danger");
    }

    $("teacherGeoStatus").textContent = "Checking GPS...";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const gLat = parseFloat(db.geofence.lat);
        const gLng = parseFloat(db.geofence.lng);
        const radius = parseFloat(db.geofence.radius) || 150;

        if (!isNaN(gLat) && !isNaN(gLng)) {
          const dist = Math.round(distanceMeters(latitude, longitude, gLat, gLng));
          if (dist > radius) {
            $("teacherGeoStatus").textContent = `Out of range (${dist}m)`;
            return showToast(`School boundary se bahar hain (${dist}m).`, "danger");
          }
        }

        if (!teacher.deviceId) teacher.deviceId = fp;
        const date = todayStr();
        const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        if (!db.teacherAttendance[date]) db.teacherAttendance[date] = {};
        db.teacherAttendance[date][teacher.id] = { status: "Present", time: nowTime };
        saveDB();

        showToast("Aapki aaj ki hazri kamyabi se lag gayi!", "success");
        renderTeacherWorkspace();
      },
      () => {
        $("teacherGeoStatus").textContent = "Enable GPS location";
        showToast("Location access allow karein.", "danger");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function renderTeachersTable() {
  const tbody = $("taBody");
  if (!tbody) return;
  const date = $("taDate")?.value || todayStr();
  const dayRec = db.teacherAttendance[date] || {};

  if (!db.teachers.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">Koi teacher add nahi kiya gaya.</td></tr>`;
    return;
  }

  tbody.innerHTML = db.teachers
    .map((t) => {
      const rec = dayRec[t.id] || { status: "Absent", time: "-" };
      const devBadge = t.deviceId
        ? `<span class="badge bg-info text-dark me-1">Locked</span><button class="btn btn-xs btn-outline-warning py-0 px-1 btn-reset-dev" data-id="${esc(t.id)}" title="Reset Device"><i class="bi bi-arrow-counterclockwise"></i></button>`
        : `<span class="badge bg-secondary">Unlocked</span>`;
      return `
      <tr data-tid="${esc(t.id)}">
        <td class="fw-bold text-warning">${esc(t.staffId)}</td>
        <td class="fw-bold">${esc(t.name)}</td>
        <td>${esc(t.assignedClass)} (${esc(t.assignedSection)})</td>
        <td><code>${esc(t.pin)}</code></td>
        <td>${devBadge}</td>
        <td>
          <select class="form-select form-select-sm tch-att-sel" style="min-width:110px;">
            ${["Absent", "Present", "Late", "Leave"]
              .map((st) => `<option value="${st}" ${rec.status === st ? "selected" : ""}>${st}</option>`)
              .join("")}
          </select>
        </td>
        <td>${esc(rec.time || "-")}</td>
        <td class="text-nowrap">
          <button class="btn btn-sm btn-outline-warning btn-edit-tch me-1" data-id="${esc(t.id)}"><i class="bi bi-pencil-square"></i></button>
          <button class="btn btn-sm btn-outline-danger btn-del-tch" data-id="${esc(t.id)}"><i class="bi bi-trash"></i></button>
        </td>
      </tr>`;
    })
    .join("");
}

function openEditTeacherModal(t) {
  $("editTeacherId").value = t.id;
  $("editTName").value = t.name;
  $("editTStaffId").value = t.staffId;
  $("editTDept").value = t.department || "";
  $("editTClass").value = t.assignedClass;
  $("editTSection").value = t.assignedSection;
  $("editTPin").value = t.pin;
  $("editTPhone").value = formatPhoneDigits(t.phone || "");
  $("editTEmail").value = t.email || "";
  new bootstrap.Modal($("editTeacherModal")).show();
}

// ========================================================
// EXPORT CSV (EXCEL)
// ========================================================
function initExportCSV() {
  $("exMode")?.addEventListener("change", () => {
    const isMonthly = $("exMode").value === "monthly";
    $("exDay")?.classList.toggle("d-none", isMonthly);
    $("exMonth")?.classList.toggle("d-none", !isMonthly);
  });

  $("exBtn")?.addEventListener("click", () => {
    const type = $("exType").value;
    const mode = $("exMode").value;
    const target = mode === "daily" ? $("exDay").value : $("exMonth").value;
    if (!target) return showToast("Date ya Month select karein.", "danger");

    const rows = [];
    if (type === "student") {
      rows.push(["Date", "Roll Number", "Student Name", "Father Name", "Class", "Section", "Status"]);
      Object.keys(db.studentAttendance)
        .filter((d) => (mode === "daily" ? d === target : d.startsWith(target)))
        .sort()
        .forEach((d) => {
          const dayMap = db.studentAttendance[d] || {};
          db.students.forEach((s) => {
            if (dayMap[s.id]) {
              rows.push([d, s.rollNumber, s.fullName, s.fatherName, s.class, s.section, dayMap[s.id]]);
            }
          });
        });
    } else {
      rows.push(["Date", "Staff ID", "Teacher Name", "Assigned Class", "Status", "Check-in Time"]);
      const matchingDates = Object.keys(db.teacherAttendance)
        .filter((d) => (mode === "daily" ? d === target : d.startsWith(target)))
        .sort();

      if (mode === "daily" && matchingDates.length === 0 && db.teachers.length > 0) {
        matchingDates.push(target);
      }

      matchingDates.forEach((d) => {
        const dayMap = db.teacherAttendance[d] || {};
        db.teachers.forEach((t) => {
          const rec = dayMap[t.id] || { status: "Absent", time: "-" };
          rows.push([d, t.staffId, t.name, `${t.assignedClass}-${t.assignedSection}`, rec.status, rec.time || "-"]);
        });
      });
    }

    if (rows.length <= 1) {
      return showToast("Is tareekh/mahine ka koi record nahi mila.", "danger");
    }

    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `GGPS_${type}_attendance_${target}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("CSV file download ho gayi!", "success");
  });
}
