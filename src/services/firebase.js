import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  onAuthStateChanged
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

/**
 * Konfigurasi Firebase dari Variabel Lingkungan (.env.local)
 * Di Vite, variabel harus diawali dengan VITE_
 */
const rawApiKey = import.meta.env.VITE_FIREBASE_API_KEY;

export const isFirebaseConfigured = Boolean(
  rawApiKey &&
  typeof rawApiKey === 'string' &&
  rawApiKey.length > 10 &&
  !rawApiKey.includes('AIzaSyAxxxx') &&
  !rawApiKey.includes('xxxxxxxx')
);

const firebaseConfig = {
  apiKey: rawApiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

// Inisialisasi aman (mencegah crash browser jika kredensial .env.local belum diisi)
let appInstance = null;
let authInstance = null;
let dbInstance = null;
let googleProviderInstance = null;

if (isFirebaseConfigured) {
  try {
    appInstance = initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
    googleProviderInstance = new GoogleAuthProvider();
    googleProviderInstance.setCustomParameters({
      prompt: 'select_account'
    });
  } catch (err) {
    console.warn('Inisialisasi Firebase gagal, beralih ke mode simulasi lokal:', err);
    appInstance = null;
    authInstance = null;
    dbInstance = null;
    googleProviderInstance = null;
  }
} else {
  console.info(
    'ℹ️ ReactionLab 11: Kunci Firebase (.env.local) belum diisi. Aplikasi berjalan dalam mode autentikasi lokal aman.'
  );
}

export const app = appInstance;
export const auth = authInstance;
export const db = dbInstance;
export const isFirestoreEnabled = Boolean(dbInstance);
export const googleProvider = googleProviderInstance;

/**
 * Helper penyimpanan akun lokal saat Firebase belum dikonfigurasi
 */
function getLocalUsers() {
  try {
    return JSON.parse(localStorage.getItem('reactionlab_local_users') || '[]');
  } catch {
    return [];
  }
}

function saveLocalUser(userObj) {
  try {
    const list = getLocalUsers();
    list.push(userObj);
    localStorage.setItem('reactionlab_local_users', JSON.stringify(list));
  } catch (e) {
    console.warn('Gagal menyimpan pengguna lokal:', e);
  }
}

/**
 * Menerjemahkan kode error Firebase Auth ke dalam Bahasa Indonesia yang ramah pemula
 */
export function translateFirebaseAuthError(errorCode) {
  switch (errorCode) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi yang Anda masukkan salah. Silakan periksa kembali.';
    case 'auth/email-already-in-use':
      return 'Alamat email ini sudah terdaftar. Silakan langsung masuk ke akun Anda.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/popup-closed-by-user':
      return 'Jendela masuk Google ditutup sebelum proses selesai. Silakan coba lagi.';
    case 'auth/cancelled-popup-request':
      return 'Proses masuk Google dibatalkan karena ada permintaan baru.';
    case 'auth/popup-blocked':
      return 'Jendela popup Google diblokir oleh peramban. Izinkan popup untuk situs ini.';
    case 'auth/network-request-failed':
      return 'Gagal terhubung ke jaringan. Periksa koneksi internet Anda.';
    case 'auth/operation-not-allowed':
      return 'Metode login ini belum diaktifkan di Firebase Console. Pastikan Google / Email telah di-enable pada menu Authentication -> Sign-in method.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat sebelum mencoba lagi.';
    case 'auth/invalid-api-key':
      return 'Kunci API Firebase tidak valid. Periksa konfigurasi di berkas .env.local Anda.';
    default:
      return 'Terjadi kendala saat autentikasi. Pastikan koneksi internet stabil.';
  }
}

/**
 * Memformat objek user dari Firebase menjadi bentuk data profil ReactionLab
 */
export function formatUserProfile(firebaseUser, customClass = '') {
  if (!firebaseUser) return null;

  const savedClassKey = `reactionlab_user_class_${firebaseUser.uid}`;
  const resolvedClass =
    customClass ||
    localStorage.getItem(savedClassKey) ||
    'XI Fase F (Siswa SMA)';

  if (customClass) {
    try {
      localStorage.setItem(savedClassKey, customClass);
    } catch {}
  }

  const isGoogle = firebaseUser.providerData?.some(
    (p) => p.providerId === 'google.com'
  );

  const displayName =
    firebaseUser.displayName ||
    (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Siswa Kimia');

  return {
    uid: firebaseUser.uid,
    id: firebaseUser.uid,
    name: displayName,
    email: firebaseUser.email || '',
    className: resolvedClass,
    provider: isGoogle ? 'google' : 'email',
    photoURL: firebaseUser.photoURL || null,
    avatarInitial: displayName.charAt(0).toUpperCase(),
    loggedInAt: new Date().toISOString()
  };
}

/**
 * 1. Masuk Menggunakan Akun Google
 */
export async function signInWithGoogle() {
  if (auth && googleProvider) {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return {
        success: true,
        user: formatUserProfile(result.user)
      };
    } catch (error) {
      console.error('Firebase Google Sign-In Error:', error);
      return {
        success: false,
        error: translateFirebaseAuthError(error.code),
        code: error.code
      };
    }
  }

  // Fallback: Mode Simulasi Lokal Cepat jika Firebase belum dikonfigurasi
  const simulatedGoogleUser = {
    uid: 'google-sim-user-' + Math.floor(Math.random() * 1000),
    id: 'google-sim-user',
    name: 'Siswa Akun Google',
    email: 'siswa.kimia@gmail.com',
    className: 'XI Fase F 1 (Siswa SMA)',
    provider: 'google',
    photoURL: null,
    avatarInitial: 'S',
    loggedInAt: new Date().toISOString()
  };

  return {
    success: true,
    user: simulatedGoogleUser
  };
}

/**
 * 2. Masuk Menggunakan Email & Kata Sandi
 */
export async function signInWithEmail(email, password) {
  if (auth) {
    try {
      const result = await signInWithEmailAndPassword(auth, email.trim(), password);
      return {
        success: true,
        user: formatUserProfile(result.user)
      };
    } catch (error) {
      console.error('Firebase Email Sign-In Error:', error);
      return {
        success: false,
        error: translateFirebaseAuthError(error.code),
        code: error.code
      };
    }
  }

  // Fallback: Verifikasi Pengguna Lokal
  const cleanEmail = email.trim().toLowerCase();
  const localUsers = getLocalUsers();
  const matchedUser = localUsers.find(
    (u) => u.email.toLowerCase() === cleanEmail
  );

  if (matchedUser) {
    if (matchedUser.password && matchedUser.password !== password) {
      return {
        success: false,
        error: 'Kata sandi yang Anda masukkan tidak cocok.'
      };
    }
    return {
      success: true,
      user: {
        uid: matchedUser.uid,
        id: matchedUser.uid,
        name: matchedUser.name,
        email: matchedUser.email,
        className: matchedUser.className || 'XI Fase F 1',
        provider: 'email',
        photoURL: null,
        avatarInitial: matchedUser.name.charAt(0).toUpperCase(),
        loggedInAt: new Date().toISOString()
      }
    };
  }

  // Jika akun belum terdaftar di lokal dan belum ada Firebase, buatkan profil langsung
  const namePart = email.split('@')[0];
  const autoName = namePart.charAt(0).toUpperCase() + namePart.slice(1);
  const autoUser = {
    uid: 'local-user-' + Date.now(),
    id: 'local-user-' + Date.now(),
    name: autoName,
    email: email.trim(),
    className: 'XI Fase F 1',
    provider: 'email',
    photoURL: null,
    avatarInitial: autoName.charAt(0).toUpperCase(),
    loggedInAt: new Date().toISOString()
  };

  return {
    success: true,
    user: autoUser
  };
}

/**
 * 3. Mendaftarkan Akun Siswa Baru (Email, Kata Sandi, Nama Lengkap, & Kelas)
 */
export async function registerWithEmail(email, password, name, className) {
  if (auth) {
    try {
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password);

      if (name) {
        await updateProfile(result.user, {
          displayName: name.trim()
        });
      }

      const profile = formatUserProfile(result.user, className);
      return {
        success: true,
        user: profile
      };
    } catch (error) {
      console.error('Firebase Register Error:', error);
      return {
        success: false,
        error: translateFirebaseAuthError(error.code),
        code: error.code
      };
    }
  }

  // Fallback: Simpan ke Akun Lokal
  const cleanEmail = email.trim().toLowerCase();
  const localUsers = getLocalUsers();

  if (localUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
    return {
      success: false,
      error: 'Alamat email ini sudah terdaftar. Silakan langsung masuk.'
    };
  }

  const newLocalUser = {
    uid: 'local-user-' + Date.now(),
    name: name.trim(),
    email: email.trim(),
    className: className || 'XI Fase F 1',
    password: password
  };
  saveLocalUser(newLocalUser);

  const profile = {
    uid: newLocalUser.uid,
    id: newLocalUser.uid,
    name: newLocalUser.name,
    email: newLocalUser.email,
    className: newLocalUser.className,
    provider: 'email',
    photoURL: null,
    avatarInitial: newLocalUser.name.charAt(0).toUpperCase(),
    loggedInAt: new Date().toISOString()
  };

  return {
    success: true,
    user: profile
  };
}

/**
 * 4. Mengirimkan Tautan Atur Ulang Kata Sandi
 */
export async function resetUserPassword(email) {
  if (auth) {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return {
        success: true,
        message: `Tautan pengaturan ulang kata sandi resmi telah dikirim ke ${email}. Periksa kotak masuk atau folder spam Anda.`
      };
    } catch (error) {
      console.error('Firebase Password Reset Error:', error);
      return {
        success: false,
        error: translateFirebaseAuthError(error.code),
        code: error.code
      };
    }
  }

  return {
    success: true,
    message: `Permintaan reset kata sandi untuk ${email} diterima. Anda dapat langsung masuk dengan kata sandi baru Anda.`
  };
}

/**
 * 5. Keluar dari Akun (Sign Out)
 */
export async function logOut() {
  if (auth) {
    try {
      await signOut(auth);
      return { success: true };
    } catch (error) {
      console.error('Firebase Sign Out Error:', error);
      return { success: false, error: error.message };
    }
  }
  return { success: true };
}

/**
 * 6. Listener Perubahan Status Autentikasi Pengguna
 */
export function subscribeToAuthChanges(callback) {
  if (!auth) {
    return () => {};
  }
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) {
      callback(formatUserProfile(firebaseUser));
    } else {
      callback(null);
    }
  });
}
