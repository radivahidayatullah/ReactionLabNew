import {
  collection,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { getStoredData, setStoredData, STORAGE_KEYS } from '../utils/storage';
import { TOTAL_LEARNING_ITEMS } from '../data/mockStudents';

/**
 * Koleksi Firestore utama untuk profil & rekaman belajar pengguna ReactionLab 11
 */
export const USERS_COLLECTION = 'users';

/**
 * Mengecek apakah UID milik akun Firebase Auth yang sah (bukan tamu / simulasi lokal)
 */
export function isCloudSyncEligible(uid) {
  if (!db || !uid || typeof uid !== 'string') return false;
  if (
    uid === 'guest' ||
    uid.startsWith('local-user-') ||
    uid.startsWith('google-sim-user')
  ) {
    return false;
  }
  // Pastikan ada sesi Firebase Auth aktif jika memakai rules terautentikasi
  return Boolean(auth && auth.currentUser && auth.currentUser.uid === uid);
}

/**
 * Menghapus field bernilai undefined secara rekursif agar aman ditulis ke Firestore
 */
function sanitizeForFirestore(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item));
  }
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) {
      clean[k] = sanitizeForFirestore(v);
    }
  }
  return clean;
}

/**
 * Menghitung ringkasan status ketuntasan siswa
 */
export function computeLearningSummary(completedModules = [], quizHistory = null) {
  const safeModules = Array.isArray(completedModules)
    ? Array.from(new Set(completedModules.filter((m) => typeof m === 'string' && m.trim())))
    : [];

  if (quizHistory?.final_eval && !safeModules.includes('quiz')) {
    safeModules.push('quiz');
  }

  const quizScore = quizHistory?.final_eval?.score ?? null;
  const correctCount = quizHistory?.final_eval?.correctCount ?? 0;
  const totalQuestions = quizHistory?.final_eval?.totalQuestions ?? 10;
  const completionPercentage = Math.min(
    100,
    Math.round((safeModules.length / TOTAL_LEARNING_ITEMS) * 100)
  );

  let statusNote = 'Sedang Belajar';
  if (quizScore !== null) {
    if (quizScore >= 85) statusNote = 'Tuntas Sangat Baik';
    else if (quizScore >= 75) statusNote = 'Tuntas';
    else statusNote = 'Perlu Remedial Kuis';
  } else if (safeModules.length > 0) {
    statusNote = `${safeModules.length} Modul Terbuka (Belum Kuis)`;
  }

  return {
    completedModules: safeModules,
    completionPercentage,
    quizScore,
    correctCount,
    totalQuestions,
    statusNote
  };
}

/**
 * Menggabungkan riwayat kuis lokal dan cloud tanpa menghilangkan percobaan (attempts)
 */
function mergeQuizHistories(localHist, remoteHist) {
  const localObj =
    localHist && typeof localHist === 'object' && !Array.isArray(localHist) ? localHist : null;
  const remoteObj =
    remoteHist && typeof remoteHist === 'object' && !Array.isArray(remoteHist) ? remoteHist : null;

  if (!localObj && !remoteObj) return null;
  if (!localObj) return remoteObj;
  if (!remoteObj) return localObj;

  const extractAttempts = (hist) => {
    if (Array.isArray(hist.attempts)) {
      return hist.attempts.filter((a) => a && typeof a === 'object');
    }
    return Object.keys(hist)
      .filter((k) => k.startsWith('attempt_'))
      .map((k) => hist[k])
      .filter((a) => a && typeof a === 'object');
  };

  const mergedMap = new Map();
  for (const item of [...extractAttempts(remoteObj), ...extractAttempts(localObj)]) {
    const key = item.attemptId || `${item.completedAt}_${item.score}`;
    mergedMap.set(key, item);
  }

  const mergedAttempts = Array.from(mergedMap.values()).sort((a, b) => {
    return new Date(a.completedAt || 0).getTime() - new Date(b.completedAt || 0).getTime();
  });

  const merged = { ...remoteObj, ...localObj };
  mergedAttempts.forEach((att, idx) => {
    const attemptId = att.attemptId || `attempt_${idx + 1}`;
    merged[attemptId] = { ...att, attemptId, attemptNumber: idx + 1 };
  });
  merged.attempts = mergedAttempts;
  merged.final_eval =
    mergedAttempts.length > 0
      ? mergedAttempts[mergedAttempts.length - 1]
      : localObj.final_eval || remoteObj.final_eval || null;

  return merged;
}

/**
 * Menyimpan atau memperbarui profil + progres belajar pengguna ke Firestore (users/{uid})
 */
export async function syncUserProfileToFirestore(user, extraFields = {}) {
  const uid = user?.uid || user?.id;
  if (!isCloudSyncEligible(uid)) {
    return { success: false, skipped: true };
  }

  try {
    const localProgress = getStoredData(STORAGE_KEYS.PROGRESS, [], uid);
    const localQuizHistory = getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, uid);
    const localLabState = getStoredData(STORAGE_KEYS.LAB_STATE, {}, uid);
    const summary = computeLearningSummary(localProgress, localQuizHistory);

    const payload = sanitizeForFirestore({
      uid,
      name: user.name || user.displayName || 'Siswa Kimia',
      email: user.email || '',
      className: user.className || 'XI Fase F (Siswa SMA)',
      role: user.className === 'Guru / Pendidik' ? 'teacher' : 'student',
      provider: user.provider || 'email',
      photoURL: user.photoURL || null,
      lastLogin: user.loggedInAt || new Date().toISOString(),
      completedModules: summary.completedModules,
      completionPercentage: summary.completionPercentage,
      quizScore: summary.quizScore,
      correctCount: summary.correctCount,
      totalQuestions: summary.totalQuestions,
      statusNote: summary.statusNote,
      quizHistory: localQuizHistory,
      labState: localLabState,
      ...extraFields,
      updatedAt: serverTimestamp()
    });

    await setDoc(doc(db, USERS_COLLECTION, uid), payload, { merge: true });
    return { success: true };
  } catch (error) {
    console.warn('[Firestore] Gagal menyinkronkan profil pengguna:', error);
    return { success: false, error: error.message, code: error.code };
  }
}

/**
 * Memulihkan data pengguna dari Firestore ke LocalStorage saat login (lintas perangkat)
 * Jika dokumen belum ada di Firestore, langsung membuat dokumen awal.
 */
export async function hydrateUserFromFirestore(user) {
  const uid = user?.uid || user?.id;
  if (!isCloudSyncEligible(uid)) {
    return user;
  }

  try {
    const userRef = doc(db, USERS_COLLECTION, uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      await syncUserProfileToFirestore(user);
      return user;
    }

    const remote = snap.data() || {};

    // 1. Sinkronkan kelas / nama tersimpan di Firestore
    const resolvedClass = remote.className || user.className;
    if (resolvedClass) {
      try {
        localStorage.setItem(`reactionlab_user_class_${uid}`, resolvedClass);
      } catch {
        // Abaikan jika localStorage terbatas
      }
    }

    // 2. Gabungkan progres modul (Firestore + Lokal)
    const localProgress = getStoredData(STORAGE_KEYS.PROGRESS, [], uid);
    const remoteProgress = Array.isArray(remote.completedModules) ? remote.completedModules : [];
    const mergedProgress = Array.from(new Set([...remoteProgress, ...localProgress]));
    if (mergedProgress.length > 0) {
      setStoredData(STORAGE_KEYS.PROGRESS, mergedProgress, uid);
    }

    // 3. Gabungkan riwayat kuis
    const localQuiz = getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, uid);
    const mergedQuiz = mergeQuizHistories(localQuiz, remote.quizHistory || null);
    if (mergedQuiz) {
      setStoredData(STORAGE_KEYS.QUIZ_HISTORY, mergedQuiz, uid);
    }

    // 4. Gabungkan state laboratorium (Bab 1 & Bab 3)
    const localLab = getStoredData(STORAGE_KEYS.LAB_STATE, {}, uid) || {};
    const remoteLab =
      remote.labState && typeof remote.labState === 'object' ? remote.labState : {};
    const mergedLab = { ...remoteLab, ...localLab };
    if (Object.keys(mergedLab).length > 0) {
      setStoredData(STORAGE_KEYS.LAB_STATE, mergedLab, uid);
      if (mergedLab.module1_calc) {
        setStoredData(STORAGE_KEYS.MODULE1_CALC, mergedLab.module1_calc);
      }
      if (mergedLab.module3_params) {
        setStoredData(STORAGE_KEYS.MODULE3_PARAMS, mergedLab.module3_params);
      }
      if (Array.isArray(mergedLab.module3_experiments)) {
        setStoredData(STORAGE_KEYS.MODULE3_LOGS, mergedLab.module3_experiments);
      }
    }

    const enrichedUser = {
      ...user,
      name: remote.name || user.name,
      className: resolvedClass || user.className
    };

    // Perbarui waktu login terakhir & hasil penggabungan kembali ke Firestore
    await syncUserProfileToFirestore(enrichedUser);
    return enrichedUser;
  } catch (error) {
    console.warn('[Firestore] Gagal memuat data pengguna dari cloud:', error);
    return user;
  }
}

/**
 * Menyinkronkan progres modul yang dikunjungi ke Firestore
 */
export async function syncModuleProgressToFirestore(uid, completedModules) {
  if (!isCloudSyncEligible(uid)) return { success: false, skipped: true };

  try {
    const localQuiz = getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, uid);
    const summary = computeLearningSummary(completedModules, localQuiz);

    await setDoc(
      doc(db, USERS_COLLECTION, uid),
      sanitizeForFirestore({
        completedModules: summary.completedModules,
        completionPercentage: summary.completionPercentage,
        statusNote: summary.statusNote,
        updatedAt: serverTimestamp()
      }),
      { merge: true }
    );
    return { success: true };
  } catch (error) {
    console.warn('[Firestore] Gagal menyinkronkan progres modul:', error);
    return { success: false, error: error.message, code: error.code };
  }
}

/**
 * Menyinkronkan hasil kuis terbaru & riwayat percobaan ke Firestore
 */
export async function syncQuizHistoryToFirestore(uid, quizHistory, user = null) {
  if (!isCloudSyncEligible(uid)) return { success: false, skipped: true };

  try {
    const localProgress = getStoredData(STORAGE_KEYS.PROGRESS, [], uid);
    const summary = computeLearningSummary(localProgress, quizHistory);

    const payload = sanitizeForFirestore({
      ...(user
        ? {
            uid,
            name: user.name || user.displayName || 'Siswa Kimia',
            email: user.email || '',
            className: user.className || 'XI Fase F (Siswa SMA)',
            role: user.className === 'Guru / Pendidik' ? 'teacher' : 'student'
          }
        : {}),
      quizHistory,
      completedModules: summary.completedModules,
      completionPercentage: summary.completionPercentage,
      quizScore: summary.quizScore,
      correctCount: summary.correctCount,
      totalQuestions: summary.totalQuestions,
      statusNote: summary.statusNote,
      updatedAt: serverTimestamp()
    });

    await setDoc(doc(db, USERS_COLLECTION, uid), payload, { merge: true });
    return { success: true };
  } catch (error) {
    console.warn('[Firestore] Gagal menyinkronkan riwayat kuis:', error);
    return { success: false, error: error.message, code: error.code };
  }
}

/**
 * Menyinkronkan data praktikum virtual (Bab 1 Kalkulator & Bab 3 Virtual Lab) ke Firestore
 */
export async function syncLabStateToFirestore(uid, labPatch) {
  if (!isCloudSyncEligible(uid) || !labPatch) {
    return { success: false, skipped: true };
  }

  try {
    const currentLab = getStoredData(STORAGE_KEYS.LAB_STATE, {}, uid) || {};
    const mergedLab = { ...currentLab, ...labPatch };

    await setDoc(
      doc(db, USERS_COLLECTION, uid),
      sanitizeForFirestore({
        labState: mergedLab,
        updatedAt: serverTimestamp()
      }),
      { merge: true }
    );
    return { success: true };
  } catch (error) {
    console.warn('[Firestore] Gagal menyinkronkan state laboratorium:', error);
    return { success: false, error: error.message, code: error.code };
  }
}

/**
 * Mendengarkan daftar seluruh siswa secara real-time dari koleksi `users` di Firestore
 */
export function subscribeToFirestoreRoster(onData, onError) {
  if (!db) {
    return () => {};
  }

  const usersRef = collection(db, USERS_COLLECTION);

  return onSnapshot(
    usersRef,
    (snapshot) => {
      const students = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() || {};
        // Kecualikan akun Guru / Pendidik dari daftar siswa
        if (data.role === 'teacher' || data.className === 'Guru / Pendidik') {
          return;
        }

        const summary = computeLearningSummary(
          data.completedModules || [],
          data.quizHistory || null
        );

        students.push({
          id: docSnap.id,
          uid: data.uid || docSnap.id,
          name: data.name || 'Siswa ReactionLab',
          email: data.email || '-',
          className: data.className || 'XI Fase F (Siswa SMA)',
          lastLogin: data.lastLogin || new Date().toISOString(),
          quizScore: data.quizScore ?? summary.quizScore,
          totalQuestions: data.totalQuestions ?? summary.totalQuestions,
          correctCount: data.correctCount ?? summary.correctCount,
          completionPercentage: data.completionPercentage ?? summary.completionPercentage,
          completedModules:
            Array.isArray(data.completedModules) && data.completedModules.length > 0
              ? data.completedModules
              : summary.completedModules,
          statusNote: data.statusNote || summary.statusNote,
          source: 'firestore'
        });
      });

      onData(students);
    },
    (error) => {
      console.warn('[Firestore] Subscription error pada daftar siswa:', error);
      if (onError) onError(error);
    }
  );
}
