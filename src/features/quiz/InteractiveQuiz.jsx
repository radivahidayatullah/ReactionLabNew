import React, { useState, useEffect } from 'react';
import { REACTION_RATE_QUIZ_QUESTIONS, QUIZ_BANK_VERSION } from '../../data/quizBank';
import { getStoredData, setStoredData, clearStoredData, STORAGE_KEYS } from '../../utils/storage';
import { syncQuizHistoryToFirestore, isCloudSyncEligible } from '../../services/firestoreService';

/**
 * Komponen Halaman Kuis Interaktif (10 Soal Laju Reaksi)
 *
 * Mendukung penuh spesifikasi PRD & instrumen asesmen:
 * - Draf Otomatis: Menyimpan dan memulihkan pilihan per butir, status periksa,
 *   dan posisi pengerjaan saat halaman dimuat ulang (refresh).
 * - Riwayat Multi-Percobaan: Setiap penyelesaian kuis menghasilkan record percobaan
 *   terpisah (attempt_1, attempt_2, dst.) lengkap dengan attemptId, bankVersion,
 *   owner, dan rincian jawaban tanpa menimpa riwayat sebelumnya.
 */
export default function InteractiveQuiz({
  currentUser = null,
  onBackToHome,
  onNavigateToModuleOne,
  onNavigateToModuleFive
}) {
  const questions = REACTION_RATE_QUIZ_QUESTIONS;
  const totalQuestions = questions.length;
  const userUid = currentUser?.uid || currentUser?.id || currentUser?.userId || null;

  // Baca draf kuis yang tersimpan di LocalStorage jika ada (berlingkup UID siswa aktif)
  const rawDraft = getStoredData(STORAGE_KEYS.QUIZ_DRAFT, null, userUid);
  const savedDraft =
    typeof rawDraft === 'object' && rawDraft !== null && !Array.isArray(rawDraft)
      ? rawDraft
      : null;

  // State kuis dengan inisialisasi dari draf
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (
      savedDraft &&
      typeof savedDraft.currentIndex === 'number' &&
      savedDraft.currentIndex >= 0 &&
      savedDraft.currentIndex < totalQuestions
    ) {
      return savedDraft.currentIndex;
    }
    return 0;
  });

  const [selectedAnswers, setSelectedAnswers] = useState(() => {
    if (
      savedDraft?.selectedAnswers &&
      typeof savedDraft.selectedAnswers === 'object' &&
      !Array.isArray(savedDraft.selectedAnswers)
    ) {
      return savedDraft.selectedAnswers;
    }
    return {};
  });

  const [checkedAnswers, setCheckedAnswers] = useState(() => {
    if (
      savedDraft?.checkedAnswers &&
      typeof savedDraft.checkedAnswers === 'object' &&
      !Array.isArray(savedDraft.checkedAnswers)
    ) {
      return savedDraft.checkedAnswers;
    }
    return {};
  });

  const [hasRestoredDraft, setHasRestoredDraft] = useState(() => {
    return Boolean(
      savedDraft &&
      ((savedDraft.selectedAnswers && typeof savedDraft.selectedAnswers === 'object' && Object.keys(savedDraft.selectedAnswers).length > 0) ||
        (typeof savedDraft.currentIndex === 'number' && savedDraft.currentIndex > 0))
    );
  });

  const [showHint, setShowHint] = useState(false);
  const [isQuizCompleted, setIsQuizCompleted] = useState(false);
  const [currentAttemptInfo, setCurrentAttemptInfo] = useState(null);

  // Status persistensi penyimpanan riwayat kuis ('saved' | 'failed')
  const [saveStatus, setSaveStatus] = useState('saved');
  const [cloudSyncStatus, setCloudSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error' | 'local-only'
  const [pendingHistory, setPendingHistory] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState('');

  const currentQuestion = questions[currentIndex];
  const selectedOption = selectedAnswers[currentQuestion.id];
  const isChecked = checkedAnswers[currentQuestion.id];

  // ============================================================
  // AUTO-SAVE DRAF PENGERJAAN KUIS (BERLINGKUP UID PENGGUNA AKTIF)
  // ============================================================
  useEffect(() => {
    if (isQuizCompleted) return;

    const hasAnswers = Object.keys(selectedAnswers).length > 0;
    if (hasAnswers || currentIndex > 0) {
      setStoredData(
        STORAGE_KEYS.QUIZ_DRAFT,
        {
          currentIndex,
          selectedAnswers,
          checkedAnswers,
          bankVersion: QUIZ_BANK_VERSION || 'v1.0',
          savedAt: new Date().toISOString()
        },
        userUid
      );
    }
  }, [currentIndex, selectedAnswers, checkedAnswers, isQuizCompleted, userUid]);

  // Handler memilih opsi
  const handleSelectOption = (optionIndex) => {
    if (isChecked) return; // Jika sudah diperiksa, kunci pilihan
    setSelectedAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionIndex
    }));
  };

  // Handler periksa jawaban saat ini
  const handleCheckAnswer = () => {
    if (selectedOption === undefined) return;
    setCheckedAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: true
    }));
  };

  // Handler tombol lanjut ke soal berikutnya
  const handleNextQuestion = () => {
    setShowHint(false);
    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      // Selesai semua soal, simpan hasil ke localStorage
      finishQuiz();
    }
  };

  // Handler tombol kembali ke soal sebelumnya
  const handlePrevQuestion = () => {
    setShowHint(false);
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  // ============================================================
  // SELESAIKAN KUIS & SIMPAN RECORD PERCOBAAN TERPISAH
  // ============================================================
  const finishQuiz = () => {
    let correctCount = 0;
    questions.forEach((q) => {
      if (selectedAnswers[q.id] === q.correctAnswerIndex) {
        correctCount++;
      }
    });

    const score = Math.round((correctCount / totalQuestions) * 100);

    // Ambil riwayat percobaan yang sudah ada sebelumnya (berlingkup UID siswa aktif)
    const rawHistory = getStoredData(STORAGE_KEYS.QUIZ_HISTORY, {}, userUid);
    const existingHistory =
      typeof rawHistory === 'object' && rawHistory !== null && !Array.isArray(rawHistory)
        ? rawHistory
        : {};
    const existingAttempts = Array.isArray(existingHistory.attempts)
      ? existingHistory.attempts.filter((a) => a && typeof a === 'object')
      : Object.keys(existingHistory)
          .filter((k) => k.startsWith('attempt_'))
          .map((k) => existingHistory[k])
          .filter((a) => a && typeof a === 'object');

    const attemptNumber = existingAttempts.length + 1;
    const attemptId = `attempt_${attemptNumber}`;

    // Tentukan pemilik akun (siswa aktif atau tamu mandiri)
    const activeUser = currentUser || getStoredData(STORAGE_KEYS.AUTH_USER, null);
    const ownerName = activeUser?.name || activeUser?.displayName || activeUser?.email || 'Siswa Kimia';

    const attemptRecord = {
      attemptId,
      attemptNumber,
      owner: ownerName,
      ownerUid: userUid,
      bankVersion: QUIZ_BANK_VERSION || 'v1.0',
      score,
      correctCount,
      totalQuestions,
      answers: { ...selectedAnswers },
      completedAt: new Date().toISOString()
    };

    // Simpan tanpa menimpa: buat key terpisah per percobaan + simpan di array attempts
    // dan update 'final_eval' agar pembacaan skor terakhir (Bab 5 & Guru) tetap konsisten
    const updatedHistory = {
      ...existingHistory,
      [attemptId]: attemptRecord,
      final_eval: attemptRecord,
      attempts: [...existingAttempts, attemptRecord]
    };

    // Evaluasi status keberhasilan penyimpanan secara nyata (mencegah 'sukses palsu' jika storage gagal)
    const saveSuccess = setStoredData(STORAGE_KEYS.QUIZ_HISTORY, updatedHistory, userUid);
    const verifiedHistory = saveSuccess ? getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, userUid) : null;
    const isActuallyPersisted = Boolean(saveSuccess && verifiedHistory && verifiedHistory.final_eval);

    setSaveStatus(isActuallyPersisted ? 'saved' : 'failed');
    setPendingHistory(updatedHistory);
    setCurrentAttemptInfo(attemptRecord);

    if (isActuallyPersisted) {
      // Bersihkan draf hanya jika penulisan riwayat ke storage benar-benar berhasil
      clearStoredData(STORAGE_KEYS.QUIZ_DRAFT, userUid);
      setHasRestoredDraft(false);
    }

    setIsQuizCompleted(true);

    // Sinkronkan juga ke Cloud Firestore jika pengguna masuk dengan akun Firebase
    if (isCloudSyncEligible(userUid)) {
      setCloudSyncStatus('syncing');
      syncQuizHistoryToFirestore(userUid, updatedHistory, activeUser).then((res) => {
        setCloudSyncStatus(res?.success ? 'synced' : 'error');
      });
    } else {
      setCloudSyncStatus('local-only');
    }
  };

  // Ulangi kuis dari awal
  const handleRestartQuiz = () => {
    if (saveStatus === 'saved') {
      clearStoredData(STORAGE_KEYS.QUIZ_DRAFT, userUid);
    }
    setCurrentIndex(0);
    setSelectedAnswers({});
    setCheckedAnswers({});
    setShowHint(false);
    setHasRestoredDraft(false);
    setIsQuizCompleted(false);
    setCurrentAttemptInfo(null);
    setSaveStatus('saved');
    setCloudSyncStatus('idle');
    setPendingHistory(null);
    setCopyFeedback('');
  };

  // Coba simpan ulang ke penyimpanan perangkat jika sebelumnya gagal karena kuota/izin
  const handleRetrySave = () => {
    if (!pendingHistory) return;
    const retrySuccess = setStoredData(STORAGE_KEYS.QUIZ_HISTORY, pendingHistory, userUid);
    const verified = retrySuccess ? getStoredData(STORAGE_KEYS.QUIZ_HISTORY, null, userUid) : null;
    if (retrySuccess && verified && verified.final_eval) {
      setSaveStatus('saved');
      clearStoredData(STORAGE_KEYS.QUIZ_DRAFT, userUid);
      setHasRestoredDraft(false);
    } else {
      setSaveStatus('failed');
      setCopyFeedback('⚠️ Penyimpanan perangkat masih ditolak. Anda dapat menyalin rincian nilai di bawah.');
      setTimeout(() => setCopyFeedback(''), 4500);
    }
  };

  // Salin ringkasan evaluasi ke clipboard sebagai langkah pemulihan alternatif
  const handleCopySummary = () => {
    const { correct, score } = calculateFinalStats();
    const timeStr = currentAttemptInfo?.completedAt || '';
    const summaryText = `[ReactionLab 11 - Rapor Kuis Laju Reaksi]\nPemilik: ${currentAttemptInfo?.owner || 'Siswa'}\nSkor: ${score} / 100 (${correct} dari ${totalQuestions} Soal Benar)\nStatus Ketuntasan: ${score >= 75 ? 'Tuntas Pemahaman Konsep' : 'Perlu Penguatan Materi'}\nWaktu: ${timeStr}`;

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(summaryText)
        .then(() => {
          setCopyFeedback('✓ Ringkasan nilai berhasil disalin ke papan klip!');
          setTimeout(() => setCopyFeedback(''), 3500);
        })
        .catch(() => {
          setCopyFeedback('Silakan salin: ' + summaryText);
        });
    } else {
      setCopyFeedback('Silakan salin: ' + summaryText);
    }
  };

  // Bersihkan draf kuis dan mulai dari nomor 1 kosong
  const handleResetDraft = () => {
    clearStoredData(STORAGE_KEYS.QUIZ_DRAFT, userUid);
    setCurrentIndex(0);
    setSelectedAnswers({});
    setCheckedAnswers({});
    setShowHint(false);
    setHasRestoredDraft(false);
  };

  // Hitung jumlah jawaban benar untuk laporan akhir
  const calculateFinalStats = () => {
    let correct = 0;
    questions.forEach((q) => {
      if (selectedAnswers[q.id] === q.correctAnswerIndex) {
        correct++;
      }
    });
    const score = Math.round((correct / totalQuestions) * 100);
    return { correct, score };
  };

  const progressPercent = Math.round(((currentIndex + 1) / totalQuestions) * 100);

  // ============================================================
  // TAMPILAN 1: RAPOR HASIL KUIS (JIKA SELESAI)
  // ============================================================
  if (isQuizCompleted) {
    const { correct, score } = calculateFinalStats();
    const isPassing = score >= 75;

    return (
      <div className="quiz-page-container">
        <div className="quiz-report-card">
          <div className="report-header">
            <span
              className={`report-badge ${
                saveStatus === 'saved' ? 'report-badge-success' : 'report-badge-warning'
              }`}
            >
              {saveStatus === 'saved'
                ? '🏆 Rapor Evaluasi Kuis Laju Reaksi • Tersimpan Lokal'
                : '⚠️ Rapor Evaluasi Kuis Laju Reaksi • Belum Tersimpan'}
            </span>
            {currentAttemptInfo && (
              <div className="report-meta-tag">
                Percobaan #{currentAttemptInfo.attemptNumber} • ID: <code>{currentAttemptInfo.attemptId}</code> • Bank Soal {currentAttemptInfo.bankVersion}
              </div>
            )}
            <h2 className="report-title">
              {isPassing ? 'Selamat! Pemahaman Anda Sangat Baik' : 'Evaluasi Selesai: Terus Semangat Belajar!'}
            </h2>
            <p className={`report-desc ${saveStatus === 'failed' ? 'report-desc-warning' : ''}`}>
              {saveStatus === 'saved' ? (
                'Berikut adalah rekapitulasi hasil evaluasi kuis 10 soal kinetika kimia Anda. Data ini tersimpan secara lokal pada perangkat Anda.'
              ) : (
                'Berikut adalah rekapitulasi hasil evaluasi kuis 10 soal kinetika kimia Anda. Data ini belum tersimpan secara lokal karena kuota penyimpanan browser penuh atau ditolak. Seluruh informasi dan rincian jawaban tetap aman dipertahankan pada layar saat ini.'
              )}
            </p>
          </div>

          {/* Banner Status Persistensi Penyimpanan Riwayat Kuis */}
          {saveStatus === 'failed' ? (
            <div className="save-status-banner warning" role="alert">
              <div className="save-status-header">
                <span className="save-status-icon">⚠️</span>
                <div>
                  <h4 className="save-status-title">
                    Penyimpanan Riwayat Gagal: Hasil Belum Tersimpan ke Perangkat
                  </h4>
                  <p className="save-status-text">
                    Sistem mendeteksi bahwa penulisan ke memori lokal browser ditolak (kuota penyimpanan penuh atau mode private). Hasil kuis Anda <strong>tidak tersimpan di riwayat perangkat</strong>, namun seluruh skor dan analisis jawaban Anda tetap aman dipertahankan di layar ini.
                  </p>
                </div>
              </div>
              <div className="save-status-actions">
                <button
                  type="button"
                  className="btn btn-warning btn-sm"
                  onClick={handleRetrySave}
                >
                  🔄 Coba Simpan Ulang ke Perangkat
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleCopySummary}
                >
                  📋 Salin Ringkasan Nilai
                </button>
                {copyFeedback && (
                  <span className="copy-feedback-text animate-fade-in">{copyFeedback}</span>
                )}
              </div>
            </div>
          ) : (
            <div className="save-status-banner success animate-fade-in">
              <div className="save-status-header">
                <span className="save-status-icon">✓</span>
                <div>
                  <h4 className="save-status-title">
                    {cloudSyncStatus === 'synced'
                      ? 'Hasil Evaluasi Tersimpan di Cloud Firestore & Perangkat'
                      : 'Hasil Evaluasi Berhasil Tersimpan'}
                  </h4>
                  <p className="save-status-text">
                    {cloudSyncStatus === 'synced'
                      ? 'Data percobaan kuis Anda telah disinkronkan secara otomatis ke database Cloud Firestore dan perangkat ini.'
                      : cloudSyncStatus === 'syncing'
                      ? 'Menyimpan ke perangkat dan menyinkronkan ke Cloud Firestore...'
                      : cloudSyncStatus === 'error'
                      ? 'Tersimpan secara lokal pada perangkat Anda (sinkronisasi Cloud Firestore sedang tertunda karena izin/jaringan).'
                      : 'Data percobaan kuis telah tersimpan secara lokal pada perangkat Anda dan dapat ditinjau kembali di lembar Bab 5.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Skor Box */}
          <div className="score-summary-box">
            <div className="score-circle">
              <span className="score-number">{score}</span>
              <span className="score-denom">/ 100</span>
            </div>
            <div className="score-details">
              <div className="score-item">
                <span className="score-item-label">Jawaban Benar:</span>
                <span className="score-item-val correct">{correct} Soal</span>
              </div>
              <div className="score-item">
                <span className="score-item-label">Jawaban Salah / Kosong:</span>
                <span className="score-item-val incorrect">{totalQuestions - correct} Soal</span>
              </div>
              <div className="score-item">
                <span className="score-item-label">Status Ketuntasan:</span>
                <span className={`status-pill ${isPassing ? 'pass' : 'need-review'}`}>
                  {isPassing ? '✓ Tuntas Pemahaman Konsep' : '⚠️ Perlu Penguatan Materi'}
                </span>
              </div>
            </div>
          </div>

          {/* Rincian Analisis Jawaban Per Soal */}
          <div className="report-breakdown-section">
            <h3 className="breakdown-title">Daftar Hasil per Soal:</h3>
            <div className="breakdown-list">
              {questions.map((q, idx) => {
                const userAns = selectedAnswers[q.id];
                const isUserCorrect = userAns === q.correctAnswerIndex;
                return (
                  <div
                    key={q.id}
                    className={`breakdown-item ${isUserCorrect ? 'item-correct' : 'item-incorrect'}`}
                  >
                    <div className="breakdown-item-header">
                      <span className="breakdown-q-num">Soal {idx + 1}: {q.category}</span>
                      <span className="breakdown-q-badge">
                        {isUserCorrect ? '✅ Benar' : '❌ Salah'}
                      </span>
                    </div>
                    <p className="breakdown-q-text">{q.question}</p>
                    <div className="breakdown-q-expl">
                      <strong>Pembahasan:</strong> {q.explanation}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tombol Aksi Akhir */}
          <div className="report-actions-row">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleRestartQuiz}
            >
              🔄 Ulangi Kuis (10 Soal)
            </button>
            {onNavigateToModuleOne && (
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={onNavigateToModuleOne}
              >
                ⏱️ Buka Kembali Modul 1
              </button>
            )}
            {onNavigateToModuleFive && (
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={onNavigateToModuleFive}
              >
                🏆 Lihat Diagnostik Bab 5
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={onBackToHome}
            >
              🏠 Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // TAMPILAN 2: HALAMAN INTERAKTIF SOAL DEMI SOAL
  // ============================================================
  return (
    <div className="quiz-page-container">
      {/* Top Bar Navigasi Kuis */}
      <div className="quiz-top-bar">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onBackToHome}
        >
          ← Kembali ke Beranda
        </button>
        <div className="quiz-title-wrap">
          <span className="quiz-main-title">📝 Kuis Interaktif Laju Reaksi</span>
          <span className="quiz-subtitle-text">10 Soal Pilihan Ganda &amp; Pembahasan Saintifik</span>
        </div>
        <div className="quiz-progress-text">
          Soal <strong>{currentIndex + 1}</strong> dari <strong>{totalQuestions}</strong>
        </div>
      </div>

      {/* Banner Notifikasi Pemulihan Draf */}
      {hasRestoredDraft && (
        <div className="draft-restore-banner animate-fade-in" role="status">
          <div className="draft-banner-text">
            <span>📋 <strong>Draf Dipulihkan:</strong> Pilihan jawaban Anda telah dimuat kembali secara otomatis dari sesi sebelumnya.</span>
          </div>
          <button
            type="button"
            className="btn-link-reset-draft"
            onClick={handleResetDraft}
            title="Hapus draf pengerjaan dan mulai dari soal 1 kosong"
          >
            Hapus Draf &amp; Reset
          </button>
        </div>
      )}

      {/* Progress Bar Kuis */}
      <div className="quiz-progress-track">
        <div
          className="quiz-progress-fill"
          style={{ width: `${progressPercent}%` }}
        ></div>
      </div>

      {/* Lompat Cepat Nomor Soal (Quick Question Selector) */}
      <div className="question-pills-row" aria-label="Navigasi Nomor Soal">
        {questions.map((q, idx) => {
          const isAnswered = selectedAnswers[q.id] !== undefined;
          const isCurrent = idx === currentIndex;
          return (
            <button
              key={q.id}
              type="button"
              className={`q-pill-btn ${isCurrent ? 'current' : ''} ${isAnswered ? 'answered' : ''}`}
              onClick={() => {
                setShowHint(false);
                setCurrentIndex(idx);
              }}
              title={`Buka Soal ${idx + 1}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {/* KARTU SOAL AKTIF */}
      <div className="quiz-card">
        {/* Meta Soal (Kategori & Tingkat Kognitif) */}
        <div className="quiz-card-meta">
          <span className="badge badge-primary">{currentQuestion.level}</span>
          <span className="badge badge-category">{currentQuestion.category}</span>
        </div>

        {/* Teks Pertanyaan */}
        <h3 className="quiz-question-text">{currentQuestion.question}</h3>

        {/* Tombol Bantuan Petunjuk (Hint) */}
        <div className="hint-wrapper">
          <button
            type="button"
            className="btn-hint"
            onClick={() => setShowHint(!showHint)}
          >
            {showHint ? '🙈 Tutup Petunjuk' : '💡 Butuh Petunjuk Berpikir?'}
          </button>
          {showHint && (
            <div className="hint-box animate-fade-in">
              <strong>Petunjuk Guru:</strong> {currentQuestion.hint}
            </div>
          )}
        </div>

        {/* Daftar Opsi Jawaban (A, B, C, D) */}
        <div className="options-list" role="radiogroup">
          {currentQuestion.options.map((optionText, optIndex) => {
            const isSelected = selectedOption === optIndex;
            const isCorrectOption = optIndex === currentQuestion.correctAnswerIndex;

            let optionClass = 'option-btn';
            if (isSelected) optionClass += ' selected';
            if (isChecked) {
              if (isCorrectOption) optionClass += ' correct-opt';
              else if (isSelected && !isCorrectOption) optionClass += ' wrong-opt';
            }

            const optionLetters = ['A', 'B', 'C', 'D'];

            return (
              <button
                key={optIndex}
                type="button"
                className={optionClass}
                onClick={() => handleSelectOption(optIndex)}
                disabled={isChecked}
              >
                <span className="option-letter">{optionLetters[optIndex]}</span>
                <span className="option-text">{optionText}</span>
                {isChecked && isCorrectOption && <span className="opt-status-icon">✓</span>}
                {isChecked && isSelected && !isCorrectOption && (
                  <span className="opt-status-icon">✗</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Kotak Pembahasan (Tampil setelah menekan tombol "Periksa") */}
        {isChecked && (
          <div className="explanation-box animate-fade-in">
            <div className="explanation-header">
              <span className="explanation-icon">
                {selectedOption === currentQuestion.correctAnswerIndex ? '🎉' : '📖'}
              </span>
              <strong>
                {selectedOption === currentQuestion.correctAnswerIndex
                  ? 'Jawaban Anda Tepat!'
                  : 'Jawaban Belum Tepat'}
              </strong>
            </div>
            <p className="explanation-content">{currentQuestion.explanation}</p>
          </div>
        )}

        {/* Tombol Aksi Navigasi Soal */}
        <div className="quiz-card-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handlePrevQuestion}
            disabled={currentIndex === 0}
          >
            ← Soal Sebelumnya
          </button>

          <div className="footer-right-actions">
            {!isChecked ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCheckAnswer}
                disabled={selectedOption === undefined}
              >
                Periksa Jawaban
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNextQuestion}
              >
                {currentIndex === totalQuestions - 1 ? 'Lihat Hasil Kuis ➔' : 'Soal Berikutnya ➔'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

