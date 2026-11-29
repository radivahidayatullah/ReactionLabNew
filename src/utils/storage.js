/**
 * Storage utility with safe try/catch error handling and fallback defaults
 * Follows AGENT.md specification for ReactionLab 11
 *
 * Mendukung pemisahan data berbasis UID (User-Scoped Isolation):
 * Mencegah kebocoran data antar-pengguna pada perangkat bersama (shared device).
 */

const STORAGE_KEYS = {
  PROGRESS: 'reactionlab11_progress_v1',
  QUIZ_HISTORY: 'reactionlab11_quiz_history_v1',
  QUIZ_DRAFT: 'reactionlab11_quiz_draft_v1',
  LAB_STATE: 'reactionlab11_lab_state_v1',
  USER_SETTINGS: 'reactionlab11_user_settings_v1',
  AUTH_USER: 'reactionlab11_auth_user_v1',
  USERS_DB: 'reactionlab11_users_db_v1',
  STUDENTS_ROSTER: 'reactionlab11_students_roster_v1',
  MODULE1_CALC: 'reactionlab11_module1_calc_v1',
  MODULE3_LOGS: 'reactionlab11_module3_logs_v1',
  MODULE3_PARAMS: 'reactionlab11_module3_params_v1'
};

// Daftar key yang wajib dipisahkan berdasarkan UID pengguna agar tidak tertukar/bocor antar-akun
export const USER_SCOPED_KEYS = [
  STORAGE_KEYS.PROGRESS,
  STORAGE_KEYS.QUIZ_HISTORY,
  STORAGE_KEYS.QUIZ_DRAFT,
  STORAGE_KEYS.LAB_STATE
];

/**
 * Mendapatkan UID pengguna yang sedang aktif dari sesi AUTH_USER
 */
export function getActiveUserId() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.AUTH_USER);
    if (!raw || raw === 'null' || raw === 'undefined') return null;
    const user = JSON.parse(raw);
    return user?.uid || user?.id || null;
  } catch {
    return null;
  }
}

/**
 * Menghasilkan key penyimpanan berlingkup UID
 * Format: {baseKey}_{uid} atau {baseKey}_guest
 */
export function getUserKey(baseKey, uid = null) {
  let resolvedUid = uid;
  if (typeof resolvedUid === 'object' && resolvedUid !== null) {
    resolvedUid = resolvedUid.uid || resolvedUid.id || null;
  }
  if (!resolvedUid) {
    resolvedUid = getActiveUserId();
  }
  if (resolvedUid) {
    return `${baseKey}_${resolvedUid}`;
  }
  return `${baseKey}_guest`;
}

/**
 * Membaca data dari localStorage dengan penanganan aman & lingkup UID otomatis
 */
export function getStoredData(key, fallbackValue = null, uid = null) {
  try {
    let targetKey = key;
    if (USER_SCOPED_KEYS.includes(key)) {
      targetKey = getUserKey(key, uid);
    }
    const raw = localStorage.getItem(targetKey);
    if (!raw || raw === 'null' || raw === 'undefined') return fallbackValue;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[ReactionLab Storage] Failed to read key "${key}":`, err);
    return fallbackValue;
  }
}

/**
 * Menyimpan data ke localStorage dengan penanganan aman & lingkup UID otomatis
 */
export function setStoredData(key, value, uid = null) {
  try {
    let targetKey = key;
    if (USER_SCOPED_KEYS.includes(key)) {
      targetKey = getUserKey(key, uid);
    }
    if (value === null || value === undefined) {
      localStorage.removeItem(targetKey);
      return true;
    }
    localStorage.setItem(targetKey, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`[ReactionLab Storage] Failed to write key "${key}":`, err);
    return false;
  }
}

/**
 * Menghapus data dari localStorage dengan penanganan aman & lingkup UID otomatis
 */
export function clearStoredData(key, uid = null) {
  try {
    let targetKey = key;
    if (USER_SCOPED_KEYS.includes(key)) {
      targetKey = getUserKey(key, uid);
    }
    localStorage.removeItem(targetKey);
  } catch (err) {
    console.warn(`[ReactionLab Storage] Failed to clear key "${key}":`, err);
  }
}

// Helper eksplisit untuk pembacaan dan penulisan per-UID
export function getUserStoredData(key, uid, fallbackValue = null) {
  return getStoredData(key, fallbackValue, uid);
}

export function setUserStoredData(key, value, uid) {
  return setStoredData(key, value, uid);
}

export function clearUserStoredData(key, uid) {
  return clearStoredData(key, uid);
}

export { STORAGE_KEYS };
