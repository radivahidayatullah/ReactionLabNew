import React, { useState, useEffect } from 'react';
import Header from './components/layout/Header';
import Sidebar from './components/layout/Sidebar';
import HeroShowcaseCard from './components/home/HeroShowcaseCard';
import ModuleOneDetail from './features/chapter1-rate-basics/ModuleOneDetail';
import ModuleTwoDetail from './features/chapter2-collision-theory/ModuleTwoDetail';
import ModuleThreeDetail from './features/chapter3-rate-factors/ModuleThreeDetail';
import ModuleFourDetail from './features/chapter4-data-analysis/ModuleFourDetail';
import ModuleFiveDetail from './features/chapter5-evaluation/ModuleFiveDetail';
import InteractiveQuiz from './features/quiz/InteractiveQuiz';
import AuthPage from './features/auth/AuthPage';
import TeacherPanel from './features/teacher/TeacherPanel';
import { COURSE_CHAPTERS } from './data/courseChapters';
import { getStoredData, setStoredData, STORAGE_KEYS } from './utils/storage';
import { subscribeToAuthChanges, logOut } from './services/firebase';
import {
  hydrateUserFromFirestore,
  syncModuleProgressToFirestore
} from './services/firestoreService';
import { recordModuleVisited, getStudentCompletedModules } from './utils/studentTracker';
import './App.css';

/**
 * Komponen Utama: ReactionLab 11 App
 *
 * Mengelola navigasi halaman (Routing Berbasis State untuk Pemula React):
 * - 'home'     : Beranda utama, kartu 5 modul kurikulum, ruang rumus & konsep mol
 * - 'module-1' : Lembar belajar laboratorium lengkap Bab 1 (Laju & Mol)
 * - 'module-2' : Lembar praktikum virtual Bab 2 (Teori Tumbukan & Simulator Partikel)
 * - 'module-3' : Laboratorium virtual Bab 3 (Uji 4 Variabel Faktor Laju Reaksi)
 * - 'module-4' : Lembar analisis data Bab 4 (Penentuan Orde Reaksi & Diagram Energi)
 * - 'module-5' : Lembar evaluasi komprehensif & diagnostik Bab 5
 * - 'quiz'     : Halaman kuis interaktif 10 soal kinetika kimia
 * - 'auth'     : Halaman autentikasi terpadu (Login Google, Register nama/email/kelas, Lupa Password)
 */
export default function App() {
  const [activeView, setActiveView] = useState('home'); // 'home' | 'module-1' | 'module-2' | 'module-3' | 'module-4' | 'module-5' | 'quiz'

  // State sidebar terbuka / tertutup pada perangkat mobile
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // State pengguna aktif dari LocalStorage (jika ada)
  const [currentUser, setCurrentUser] = useState(() =>
    getStoredData(STORAGE_KEYS.AUTH_USER, null)
  );

  // Tampilkan Halaman Login Tersendiri di awal sebelum masuk ke beranda jika belum login
  const [showAuthGate, setShowAuthGate] = useState(() => {
    const stored = getStoredData(STORAGE_KEYS.AUTH_USER, null);
    return !stored;
  });

  const moduleOne = COURSE_CHAPTERS[0];
  const moduleTwo = COURSE_CHAPTERS[1];
  const moduleThree = COURSE_CHAPTERS[2];
  const moduleFour = COURSE_CHAPTERS[3];
  const moduleFive = COURSE_CHAPTERS[4];

  // Handler pergantian tampilan dengan scroll mulus ke atas
  const handleSelectView = (viewName) => {
    setActiveView(viewName);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Catat modul yang dikunjungi untuk pelacakan ketuntasan belajar siswa
    if (viewName && (viewName.startsWith('module-') || viewName === 'quiz')) {
      const activeUid = currentUser?.uid || currentUser?.id || null;
      recordModuleVisited(viewName, activeUid);
      if (activeUid) {
        const completed = getStudentCompletedModules(activeUid);
        syncModuleProgressToFirestore(activeUid, completed);
      }
    }
  };

  // Sinkronisasi Sesi Firebase Authentication & Cloud Firestore secara Otomatis
  useEffect(() => {
    let isMounted = true;
    const unsubscribe = subscribeToAuthChanges(async (firebaseUser) => {
      if (firebaseUser) {
        setCurrentUser(firebaseUser);
        setStoredData(STORAGE_KEYS.AUTH_USER, firebaseUser);
        setShowAuthGate(false);

        const hydratedUser = await hydrateUserFromFirestore(firebaseUser);
        if (isMounted && hydratedUser) {
          setCurrentUser(hydratedUser);
          setStoredData(STORAGE_KEYS.AUTH_USER, hydratedUser);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Handler saat autentikasi sukses (login / register / google sign-in)
  const handleAuthSuccess = async (user) => {
    setCurrentUser(user);
    setStoredData(STORAGE_KEYS.AUTH_USER, user);
    setShowAuthGate(false);
    handleSelectView('home');

    // Pulihkan profil, progres & riwayat kuis dari Firestore (atau buat dokumen baru jika belum ada)
    const hydratedUser = await hydrateUserFromFirestore(user);
    if (hydratedUser) {
      setCurrentUser(hydratedUser);
      setStoredData(STORAGE_KEYS.AUTH_USER, hydratedUser);
    }
  };

  // Handler saat pengguna keluar (logout Firebase resmi) -> kembali ke halaman login tersendiri
  const handleLogout = async () => {
    try {
      await logOut();
    } catch (err) {
      console.warn('Sign out warning:', err);
    }
    setStoredData(STORAGE_KEYS.AUTH_USER, null);
    setCurrentUser(null);
    setShowAuthGate(true);
    handleSelectView('home');
  };

  // Handler membuka halaman login tersendiri dari dalam aplikasi
  const handleOpenAuth = () => {
    setShowAuthGate(true);
  };

  // Handler pembatalan dari formulir (kembali ke posisi belajar sebelumnya)
  const handleCancelAuth = () => {
    if (currentUser) {
      setShowAuthGate(false);
    }
  };

  // Handler tombol "Mulai Belajar" dari kartu modul
  const handleStartLearning = (chapter) => {
    if (chapter.id === 'ch1') {
      handleSelectView('module-1');
    } else if (chapter.id === 'ch2') {
      handleSelectView('module-2');
    } else if (chapter.id === 'ch3') {
      handleSelectView('module-3');
    } else if (chapter.id === 'ch4') {
      handleSelectView('module-4');
    } else if (chapter.id === 'ch5') {
      handleSelectView('module-5');
    }
  };

  // ============================================================
  // HALAMAN LOGIN TERSENDIRI (SEBELUM MASUK BERANDA & MATERI)
  // ============================================================
  if (showAuthGate) {
    return (
      <AuthPage
        isStandalone={true}
        onAuthSuccess={handleAuthSuccess}
        onCancel={handleCancelAuth}
      />
    );
  }

  // ============================================================
  // PANEL GURU TERPISAH (TIDAK BERCAMPUR DENGAN MENU ATAU BAB SISWA)
  // ============================================================
  if (activeView === 'teacher-panel') {
    return (
      <div className="teacher-standalone-wrapper animate-fade-in">
        <TeacherPanel
          key={currentUser?.uid || currentUser?.id || 'guest'}
          onBackToStudentView={() => handleSelectView('home')}
          currentUser={currentUser}
        />
      </div>
    );
  }

  // ============================================================
  // APLIKASI UTAMA LEMBAR SISWA (DENGAN SIDEBAR & HEADER ATAS)
  // ============================================================
  return (
    <div className="app-layout">
      {/* Sidebar Navigasi Samping */}
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        currentUser={currentUser}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {/* Area Konten Utama dan Header Atas */}
      <div className="app-main-wrapper">
        <Header
          activeView={activeView}
          onSelectView={handleSelectView}
          currentUser={currentUser}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        />

        <main className="main-content">
        {/* ============================================================ */}
        {/* TAMPILAN 1: HALAMAN KUIS INTERAKTIF (10 SOAL)                */}
        {/* ============================================================ */}
        {activeView === 'quiz' && (
          <InteractiveQuiz
            key={currentUser?.uid || currentUser?.id || 'guest'}
            currentUser={currentUser}
            onBackToHome={() => handleSelectView('home')}
            onNavigateToModuleOne={() => handleSelectView('module-1')}
            onNavigateToModuleFive={() => handleSelectView('module-5')}
          />
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 2: LEMBAR BELAJAR LABORATORIUM MODUL 1 (LENGKAP)    */}
        {/* ============================================================ */}
        {activeView === 'module-1' && (
          <div className="view-wrapper animate-fade-in">
            <div className="view-breadcrumb">
              <button
                type="button"
                className="breadcrumb-back-btn"
                onClick={() => handleSelectView('home')}
              >
                ← Kembali ke Beranda
              </button>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Bab 1: Mengenal Laju Reaksi &amp; Konsep Mol</span>
            </div>

            <ModuleOneDetail
              key={currentUser?.uid || currentUser?.id || 'guest'}
              chapter={moduleOne}
              currentUser={currentUser}
              onClose={() => handleSelectView('home')}
              onNavigateToQuiz={() => handleSelectView('quiz')}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 3: LEMBAR BELAJAR BAB 2 (TEORI TUMBUKAN & SIMULASI) */}
        {/* ============================================================ */}
        {activeView === 'module-2' && (
          <div className="view-wrapper animate-fade-in">
            <div className="view-breadcrumb">
              <button
                type="button"
                className="breadcrumb-back-btn"
                onClick={() => handleSelectView('home')}
              >
                ← Kembali ke Beranda
              </button>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Bab 2: Teori Tumbukan &amp; Simulator Partikel</span>
            </div>

            <ModuleTwoDetail
              chapter={moduleTwo}
              onClose={() => handleSelectView('home')}
              onNavigateToQuiz={() => handleSelectView('quiz')}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 4: LEMBAR BELAJAR BAB 3 (FAKTOR LAJU & LAB VIRTUAL) */}
        {/* ============================================================ */}
        {activeView === 'module-3' && (
          <div className="view-wrapper animate-fade-in">
            <div className="view-breadcrumb">
              <button
                type="button"
                className="breadcrumb-back-btn"
                onClick={() => handleSelectView('home')}
              >
                ← Kembali ke Beranda
              </button>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Bab 3: Faktor-Faktor Laju Reaksi</span>
            </div>

            <ModuleThreeDetail
              key={currentUser?.uid || currentUser?.id || 'guest'}
              chapter={moduleThree}
              currentUser={currentUser}
              onClose={() => handleSelectView('home')}
              onNavigateToQuiz={() => handleSelectView('quiz')}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 5: LEMBAR BELAJAR BAB 4 (ANALISIS DATA & DIAGRAM)   */}
        {/* ============================================================ */}
        {activeView === 'module-4' && (
          <div className="view-wrapper animate-fade-in">
            <div className="view-breadcrumb">
              <button
                type="button"
                className="breadcrumb-back-btn"
                onClick={() => handleSelectView('home')}
              >
                ← Kembali ke Beranda
              </button>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Bab 4: Analisis Data &amp; Profil Diagram Energi</span>
            </div>

            <ModuleFourDetail
              chapter={moduleFour}
              onClose={() => handleSelectView('home')}
              onNavigateToQuiz={() => handleSelectView('quiz')}
              onNavigateToModuleFive={() => handleSelectView('module-5')}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 6: LEMBAR EVALUASI AKHIR & DIAGNOSTIK BAB 5        */}
        {/* ============================================================ */}
        {activeView === 'module-5' && (
          <div className="view-wrapper animate-fade-in">
            <div className="view-breadcrumb">
              <button
                type="button"
                className="breadcrumb-back-btn"
                onClick={() => handleSelectView('home')}
              >
                ← Kembali ke Beranda
              </button>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Bab 5: Evaluasi Akhir &amp; Diagnostik</span>
            </div>

            <ModuleFiveDetail
              key={currentUser?.uid || currentUser?.id || 'guest'}
              chapter={moduleFive}
              currentUser={currentUser}
              onStartQuiz={() => handleSelectView('quiz')}
              onClose={() => handleSelectView('home')}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* TAMPILAN 7: BERANDA UTAMA RINGKAS (COMPACT HOME VIEW)        */}
        {/* ============================================================ */}
        {activeView === 'home' && (
          <div className="home-view animate-fade-in">
            {/* Banner Status Akun Ringkas */}
            {currentUser ? (
              <div className="user-welcome-banner animate-fade-in">
                <span className="welcome-avatar-badge">{currentUser.avatarInitial || '👤'}</span>
                <div className="welcome-text">
                  <strong>Selamat Datang, {currentUser.name}!</strong> ({currentUser.className}) — Progres belajar dan skor kuis Anda tersimpan otomatis.
                </div>
              </div>
            ) : (
              <div className="auth-reminder-banner animate-fade-in">
                <div className="reminder-left">
                  <span className="reminder-icon">🔐</span>
                  <div className="reminder-text">
                    <strong>Mode Tamu:</strong> Masuk dengan Akun Google atau Email agar progres &amp; nilai kuis tersimpan.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-reminder-auth"
                  onClick={handleOpenAuth}
                >
                  Masuk / Daftar ➔
                </button>
              </div>
            )}

            {/* Split Hero Card Ringkas (Konsep 2 Kolom: Kiri Narasi & CTA, Kanan Pratinjau Interaktif) */}
            <section className="compact-hero-card" id="hero-section">
              <div className="compact-hero-grid">
                {/* Kolom Kiri: Judul, Deskripsi Singkat, CTA, & Pintasan Fitur */}
                <div className="hero-split-left">
                  <div className="compact-hero-badge">
                    <span>✨ Eksplorasi Laju Reaksi</span>
                    <span className="badge-pill-sub">Kelas XI SMA</span>
                  </div>

                  <h1 className="compact-hero-title">
                    Petualangan Memahami{' '}
                    <span className="hero-highlight-pink">Laju Reaksi Kimia</span>
                  </h1>

                  <p className="compact-hero-desc">
                    Pelajari konsep mol, amati tumbukan partikel 2D, uji 4 faktor reaksi di lab virtual, dan ukur pemahamanmu melalui kuis interaktif.
                  </p>

                  <div className="compact-hero-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-lg"
                      onClick={() => handleSelectView('module-1')}
                    >
                      🚀 Mulai Belajar
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiz-cta btn-lg"
                      onClick={() => handleSelectView('quiz')}
                    >
                      📝 Kuis 10 Soal
                    </button>
                  </div>

                  <div className="hero-chips-divider" />

                  <div className="hero-feature-chips">
                    <button
                      type="button"
                      className="feature-chip-btn"
                      onClick={() => handleSelectView('module-2')}
                    >
                      ⚛️ Simulator Tumbukan 2D
                    </button>
                    <button
                      type="button"
                      className="feature-chip-btn"
                      onClick={() => handleSelectView('module-3')}
                    >
                      🧪 Lab Virtual 4 Variabel
                    </button>
                    <button
                      type="button"
                      className="feature-chip-btn"
                      onClick={() => handleSelectView('module-4')}
                    >
                      📈 Kurva Orde &amp; Ea
                    </button>
                  </div>
                </div>

                {/* Kolom Kanan: Kartu Pratinjau Interaktif */}
                <div className="hero-split-right">
                  <HeroShowcaseCard onNavigate={handleSelectView} />
                </div>
              </div>
            </section>

            {/* Strip Ringkas 5 Bab Kurikulum */}
            <section className="compact-modules-section" id="modul-aktif">
              <div className="compact-section-head">
                <h2 className="compact-section-title">Alur Modul Pembelajaran (Bab 1 – 5)</h2>
                <button
                  type="button"
                  className="compact-teacher-link"
                  onClick={() => handleSelectView('teacher-panel')}
                >
                  👩‍🏫 Buka Panel Guru ➔
                </button>
              </div>

              <div className="compact-modules-grid">
                {COURSE_CHAPTERS.map((chapter) => (
                  <button
                    key={chapter.id}
                    type="button"
                    className="compact-module-tile"
                    onClick={() => handleStartLearning(chapter)}
                  >
                    <div className="tile-top-row">
                      <span className="tile-icon">{chapter.icon}</span>
                      <span className="tile-bab-badge">Bab {chapter.number}</span>
                    </div>
                    <h3 className="tile-title">{chapter.title}</h3>
                    <span className="tile-action">Buka Modul ➔</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Footer Aplikasi */}
      <footer className="app-footer">
        <div className="footer-inner">
          <div className="footer-left">
            <span className="footer-logo">⚗️ ReactionLab 11</span>
            <p className="footer-tagline">
              Platform Edukasi Terbuka Kinetika Kimia SMA Kelas XI. Membantu siswa memahami konsep mol, molaritas, teori tumbukan, faktor reaksi, dan orde reaksi melalui lembar belajar terarah.
            </p>
            <div className="footer-principles">
              <span className="principle-pill">✓ 100% Gratis &amp; Terbuka</span>
              <span className="principle-pill">✓ Standar Ilmiah Kimia SMA</span>
              <button
                type="button"
                className="btn-footer-teacher"
                onClick={() => handleSelectView('teacher-panel')}
              >
                👨‍🏫 Panel Guru
              </button>
            </div>
          </div>

          <div className="footer-right">
            <div className="footer-ref">
              Sesuai panduan dokumen <code>PRD.md</code> &amp; <code>AGENT.md</code>.
            </div>
            <div className="footer-copyright">
              © 2026 ReactionLab 11 — Laboratorium &amp; Lembar Belajar Laju Reaksi.
            </div>
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
}
