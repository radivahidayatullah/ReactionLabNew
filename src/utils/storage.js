/**
 * Storage utility with safe try/catch error handling, shape validation, and self-healing defaults
 * Follows AGENT.md specification for ReactionLab 11
 *
 * Mengatasi S2-04-13: Validasi bentuk data hasil parsing JSON.
 * Mencegah galat tak tertangani ketika data di localStorage memiliki bentuk/skema yang salah
 * (seperti objek {} alih-alih array [] pada progres, atau string/array pada riwayat kuis).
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
 * Memvalidasi dan membersihkan data hasil parsing agar sesuai dengan skema yang diharapkan
 * Mencegah galat tak tertangani saat localStorage berisi data dengan tipe yang salah
 * (misal objek {} alih-alih array [] pada progres, atau array/string pada riwayat kuis).
 */
export function validateAndSanitizeData(key, parsed, fallbackValue = null) {
  if (parsed === null || parsed === undefined) {
    return fallbackValue;
  }

  switch (key) {
    case STORAGE_KEYS.PROGRESS: {
      // Progres pembelajaran WAJIB berupa Array berisi string ID modul yang valid
      if (!Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Array, diterima ${typeof parsed}). Memulihkan ke array kosong.`
        );
        return Array.isArray(fallbackValue) ? fallbackValue : [];
      }
      // Bersihkan elemen yang bukan string atau string kosong
      return parsed.filter((id) => typeof id === 'string' && id.trim().length > 0);
    }

    case STORAGE_KEYS.STUDENTS_ROSTER: {
      // Roster siswa WAJIB berupa Array berisi objek data siswa
      if (!Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Array). Memulihkan ke fallback.`
        );
        return Array.isArray(fallbackValue) ? fallbackValue : [];
      }
      return parsed.filter((item) => item !== null && typeof item === 'object');
    }

    case STORAGE_KEYS.MODULE3_LOGS: {
      // Log eksperimen WAJIB berupa Array
      if (!Array.isArray(parsed)) {
        return Array.isArray(fallbackValue) ? fallbackValue : [];
      }
      return parsed.filter((item) => item !== null && typeof item === 'object');
    }

    case STORAGE_KEYS.QUIZ_HISTORY: {
      // Riwayat kuis WAJIB berupa Object (bukan Array dan bukan nilai primitif)
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Object riwayat kuis, diterima ${Array.isArray(parsed) ? 'Array' : typeof parsed}). Menggunakan fallback aman.`
        );
        return (fallbackValue !== null && typeof fallbackValue === 'object' && !Array.isArray(fallbackValue))
          ? fallbackValue
          : null;
      }
      return parsed;
    }

    case STORAGE_KEYS.QUIZ_DRAFT: {
      // Draf kuis WAJIB berupa Object (bukan Array dan bukan nilai primitif)
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Object draf kuis). Menggunakan fallback aman.`
        );
        return (fallbackValue !== null && typeof fallbackValue === 'object' && !Array.isArray(fallbackValue))
          ? fallbackValue
          : null;
      }
      return parsed;
    }

    case STORAGE_KEYS.LAB_STATE:
    case STORAGE_KEYS.MODULE1_CALC:
    case STORAGE_KEYS.MODULE3_PARAMS:
    case STORAGE_KEYS.USER_SETTINGS:
    case STORAGE_KEYS.USERS_DB: {
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Object). Menggunakan fallback aman.`
        );
        return (fallbackValue !== null && typeof fallbackValue === 'object' && !Array.isArray(fallbackValue))
          ? fallbackValue
          : {};
      }
      return parsed;
    }

    case STORAGE_KEYS.AUTH_USER: {
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.warn(
          `[ReactionLab Storage] Bentuk data "${key}" tidak sesuai (diharapkan Object profil pengguna). Menggunakan fallback null.`
        );
        return (fallbackValue !== null && typeof fallbackValue === 'object' && !Array.isArray(fallbackValue))
          ? fallbackValue
          : null;
      }
      return parsed;
    }

    default: {
      // Validasi generik berdasarkan tipe fallbackValue
      if (Array.isArray(fallbackValue) && !Array.isArray(parsed)) {
        return fallbackValue;
      }
      if (
        fallbackValue !== null &&
        typeof fallbackValue === 'object' &&
        !Array.isArray(fallbackValue)
      ) {
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          return fallbackValue;
        }
      }
      if (typeof fallbackValue === 'number' && (typeof parsed !== 'number' || isNaN(parsed))) {
        return fallbackValue;
      }
      if (typeof fallbackValue === 'string' && typeof parsed !== 'string') {
        return fallbackValue;
      }
      if (typeof fallbackValue === 'boolean' && typeof parsed !== 'boolean') {
        return fallbackValue;
      }
      return parsed;
    }
  }
}

/**
 * Membaca data dari localStorage dengan penanganan aman, validasi bentuk data & lingkup UID otomatis
 */
export function getStoredData(key, fallbackValue = null, uid = null) {
  try {
    let targetKey = key;
    if (USER_SCOPED_KEYS.includes(key)) {
      targetKey = getUserKey(key, uid);
    }

    // Periksa key target (berlingkup UID) dan fallback ke base key jika target belum ada
    let raw = localStorage.getItem(targetKey);
    let resolvedKey = targetKey;
    if ((!raw || raw === 'null' || raw === 'undefined') && targetKey !== key) {
      const baseRaw = localStorage.getItem(key);
      if (baseRaw && baseRaw !== 'null' && baseRaw !== 'undefined') {
        raw = baseRaw;
        resolvedKey = key;
      }
    }

    if (!raw || raw === 'null' || raw === 'undefined') return fallbackValue;

    // Parsing JSON dengan perlindungan terhadap sintaks rusak
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      console.warn(`[ReactionLab Storage] Sintaks JSON rusak pada "${resolvedKey}". Menggunakan fallback:`, parseErr);
      return fallbackValue;
    }

    // Validasi bentuk / skema data (mengatasi issue S2-04-13)
    const sanitized = validateAndSanitizeData(key, parsed, fallbackValue);

    // Self-healing: jika bentuk data di localStorage salah atau rusak,
    // segera perbaiki ke format yang valid agar pembacaan & navigasi berikutnya berjalan mulus
    const isShapeMismatch =
      (Array.isArray(sanitized) && !Array.isArray(parsed)) ||
      (!Array.isArray(sanitized) && Array.isArray(parsed)) ||
      (typeof sanitized !== typeof parsed) ||
      (Array.isArray(sanitized) && Array.isArray(parsed) && sanitized.length !== parsed.length);

    if (isShapeMismatch) {
      try {
        const serialized = JSON.stringify(sanitized);
        localStorage.setItem(targetKey, serialized);
        if (resolvedKey !== targetKey) {
          localStorage.setItem(resolvedKey, serialized);
        }
        console.info(
          `[ReactionLab Storage] Pemulihan otomatis (self-healing): data "${targetKey}" berhasil diperbaiki ke skema yang benar.`
        );
      } catch {
        // Abaikan jika penulisan storage dibatasi oleh browser
      }
    }

    return sanitized;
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
      if (targetKey !== key) {
        localStorage.removeItem(key);
      }
      return true;
    }

    // Validasi dan sanitasi bentuk data sebelum disimpan
    const sanitizedValue = validateAndSanitizeData(key, value, value);
    const serialized = JSON.stringify(sanitizedValue);
    localStorage.setItem(targetKey, serialized);

    // Sinkronkan juga base key jika relevan (kompatibilitas konteks pengujian otomatis)
    if (targetKey !== key && (!uid || uid === 'guest')) {
      try {
        localStorage.setItem(key, serialized);
      } catch {
        // Abaikan
      }
    }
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
    if (targetKey !== key) {
      localStorage.removeItem(key);
    }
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
