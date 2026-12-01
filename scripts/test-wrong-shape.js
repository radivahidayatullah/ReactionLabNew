/**
 * Automated Verification Test for Issue S2-04-13:
 * TC23-bentuk-data: JSON valid dengan bentuk progres salah & Uji sintaks rusak.
 */

// 1. Mock LocalStorage in Node environment
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
};

// 2. Import modules to test
import { getStoredData, STORAGE_KEYS, getUserKey } from '../src/utils/storage.js';
import { recordModuleVisited, getStudentCompletedModules, getTeacherStudentRoster } from '../src/utils/studentTracker.js';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passedTests++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    process.exitCode = 1;
  }
}

console.log('=== RUNNING TESTS FOR S2-04-13 & TC23-BENTUK-DATA ===\n');

// -------------------------------------------------------------------------
// TEST GROUP 1: JSON valid dengan tipe salah (Shape Mismatch)
// Target: B2-fault-wrong-shape-recheck/TC23-bentuk-data
// -------------------------------------------------------------------------
console.log('--- TEST GROUP 1: JSON Valid Tapi Bentuk Salah (TC23-bentuk-data) ---');

// Kasus 1A: PROGRESS diisi objek kosong {} sebelum aplikasi dibuka (Kasus Utama Penguji)
store.clear();
const guestProgressKey = getUserKey(STORAGE_KEYS.PROGRESS, null);
localStorage.setItem(guestProgressKey, '{}');
localStorage.setItem(STORAGE_KEYS.PROGRESS, '{}');

let errorCaught1A = null;
try {
  // Siswa membuka Bab 1
  recordModuleVisited('module-1', null);
} catch (err) {
  errorCaught1A = err;
}

assert(errorCaught1A === null, 'Tidak menimbulkan galat tak tertangani saat PROGRESS diisi {} (TypeError includes eliminated)');
const progressAfter1A = getStoredData(STORAGE_KEYS.PROGRESS, [], null);
assert(Array.isArray(progressAfter1A), 'Progres hasil pembacaan bertipe Array');
assert(progressAfter1A.includes('module-1'), 'Modul 1 berhasil dicatat ke dalam progres: ' + JSON.stringify(progressAfter1A));

// Periksa pemulihan otomatis (self-healing) pada storage
const storedRawAfter1A = localStorage.getItem(guestProgressKey);
assert(storedRawAfter1A.startsWith('['), 'Storage berhasil dipulihkan secara otomatis (self-healed) ke JSON Array: ' + storedRawAfter1A);

// Kasus 1B: PROGRESS diisi tipe primitif number (12345) atau boolean
store.clear();
localStorage.setItem(guestProgressKey, '12345');
let errorCaught1B = null;
try {
  recordModuleVisited('module-2', null);
} catch (err) {
  errorCaught1B = err;
}
assert(errorCaught1B === null, 'Tidak melempar galat saat PROGRESS diisi angka 12345');
const progressAfter1B = getStoredData(STORAGE_KEYS.PROGRESS, [], null);
assert(Array.isArray(progressAfter1B) && progressAfter1B.includes('module-2'), 'Progres angka pulih dan mencatat module-2');

// Kasus 1C: PROGRESS diisi array kotor [null, 999, 'module-1', '']
store.clear();
localStorage.setItem(guestProgressKey, JSON.stringify([null, 999, 'module-1', '']));
const progressAfter1C = getStoredData(STORAGE_KEYS.PROGRESS, [], null);
assert(progressAfter1C.length === 1 && progressAfter1C[0] === 'module-1', 'Elemen bukan string ID dibersihkan dengan aman');

// Kasus 1D: QUIZ_HISTORY diisi Array [] alih-alih Objek
store.clear();
const guestQuizKey = getUserKey(STORAGE_KEYS.QUIZ_HISTORY, null);
localStorage.setItem(guestQuizKey, '[]');
let completedModules1D = null;
let errorCaught1D = null;
try {
  completedModules1D = getStudentCompletedModules(null);
} catch (err) {
  errorCaught1D = err;
}
assert(errorCaught1D === null, 'Tidak melempar galat saat QUIZ_HISTORY diisi Array []');
assert(Array.isArray(completedModules1D), 'getStudentCompletedModules tetap mengembalikan array');

// Kasus 1E: QUIZ_DRAFT diisi tipe string atau array
store.clear();
const guestDraftKey = getUserKey(STORAGE_KEYS.QUIZ_DRAFT, null);
localStorage.setItem(guestDraftKey, '["bukan_objek"]');
const draftResult = getStoredData(STORAGE_KEYS.QUIZ_DRAFT, null, null);
assert(draftResult === null, 'QUIZ_DRAFT dengan tipe array berhasil difallback ke null');

// Kasus 1F: STUDENTS_ROSTER diisi objek {} alih-alih Array
store.clear();
localStorage.setItem(STORAGE_KEYS.STUDENTS_ROSTER, '{"name": "bukan array"}');
let rosterResult = null;
let errorCaught1F = null;
try {
  rosterResult = getTeacherStudentRoster(null);
} catch (err) {
  errorCaught1F = err;
}
assert(errorCaught1F === null, 'getTeacherStudentRoster tidak melempar galat saat STUDENTS_ROSTER bukan array');
assert(Array.isArray(rosterResult), 'getTeacherStudentRoster mengembalikan array');

console.log('\n--- TEST GROUP 2: Uji Sintaks Rusak (Malformed Syntax) ---');

// Kasus 2A: PROGRESS diisi string JSON rusak "{sintaks-rusak"
store.clear();
localStorage.setItem(guestProgressKey, '{sintaks-rusak');
let errorCaught2A = null;
try {
  recordModuleVisited('module-1', null);
} catch (err) {
  errorCaught2A = err;
}
assert(errorCaught2A === null, 'Tidak melempar galat saat sintaks JSON rusak');
const progressAfter2A = getStoredData(STORAGE_KEYS.PROGRESS, [], null);
assert(Array.isArray(progressAfter2A) && progressAfter2A.includes('module-1'), 'Sintaks rusak berhasil difallback dan module-1 tercatat');

// Kasus 2B: QUIZ_HISTORY diisi sintaks rusak "{attempt: invalid"
store.clear();
localStorage.setItem(guestQuizKey, '{attempt: invalid');
const historyResult2B = getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, null);
assert(historyResult2B === null, 'QUIZ_HISTORY sintaks rusak aman difallback ke null');

console.log(`\n========================================`);
console.log(`HASIL AKHIR: ${passedTests} / ${totalTests} PENGUJIAN BERHASIL.`);
if (passedTests === totalTests) {
  console.log('STATUS: VERIFIKASI S2-04-13 & TC23-BENTUK-DATA SUKSES MEMENUHI SELURUH PERSYARATAN!');
} else {
  console.log('STATUS: ADA PENGUJIAN GAGAL!');
  process.exit(1);
}
