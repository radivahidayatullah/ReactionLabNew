import React, { useState, useEffect, useRef } from 'react';
import ChemicalFormula from '../../components/chemistry/ChemicalFormula';
import { getStoredData, setStoredData, STORAGE_KEYS } from '../../utils/storage';
import { syncLabStateToFirestore, isCloudSyncEligible } from '../../services/firestoreService';

const SIMULATION_ID = 'ch1_rate_basics_calculator';

const DEFAULT_CALC_PARAMS = {
  initialMoles: 0.8,
  finalMoles: 0.4,
  volumeLiters: 2.0,
  timeSeconds: 20
};

/**
 * Validasi ketat tipe data dan rentang nilai parameter kalkulator
 * Memastikan tidak ada NaN, tipe data tidak valid, atau nilai di luar batas slider
 * Menjaga aturan fisik:
 * - 0.2 <= mol awal <= 2.0
 * - 0.0 <= mol sisa <= mol awal (clamp mol sisa)
 * - 0.5 <= volume <= 5.0
 * - 5 <= waktu <= 60
 */
function validateAndSanitizeCalcParams(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CALC_PARAMS, isRestored: false };
  }

  let initial = typeof raw.initialMoles === 'number' && !isNaN(raw.initialMoles)
    ? Number(raw.initialMoles)
    : DEFAULT_CALC_PARAMS.initialMoles;
  initial = Math.max(0.2, Math.min(2.0, Math.round(initial * 100) / 100));

  let final = typeof raw.finalMoles === 'number' && !isNaN(raw.finalMoles)
    ? Number(raw.finalMoles)
    : DEFAULT_CALC_PARAMS.finalMoles;
  // Clamp: mol sisa tidak boleh melebihi mol awal
  final = Math.max(0.0, Math.min(initial, Math.round(final * 100) / 100));

  let volume = typeof raw.volumeLiters === 'number' && !isNaN(raw.volumeLiters)
    ? Number(raw.volumeLiters)
    : DEFAULT_CALC_PARAMS.volumeLiters;
  volume = Math.max(0.5, Math.min(5.0, Math.round(volume * 10) / 10));

  let time = typeof raw.timeSeconds === 'number' && !isNaN(raw.timeSeconds)
    ? Number(raw.timeSeconds)
    : DEFAULT_CALC_PARAMS.timeSeconds;
  time = Math.max(5, Math.min(60, Math.round(time)));

  const isRestored =
    Math.abs(initial - DEFAULT_CALC_PARAMS.initialMoles) > 0.001 ||
    Math.abs(final - DEFAULT_CALC_PARAMS.finalMoles) > 0.001 ||
    Math.abs(volume - DEFAULT_CALC_PARAMS.volumeLiters) > 0.001 ||
    Math.abs(time - DEFAULT_CALC_PARAMS.timeSeconds) > 0.001;

  return {
    initialMoles: Number(initial.toFixed(2)),
    finalMoles: Number(final.toFixed(2)),
    volumeLiters: Number(volume.toFixed(1)),
    timeSeconds: time,
    isRestored
  };
}

/**
 * Komponen ModuleOneDetail (Bab 1: Mengenal Laju Reaksi & Konsep Mol)
 *
 * Dioptimalkan secara menyeluruh sesuai PRD Bab 5.1:
 * - 4 Bagian Belajar lengkap (1.1 s.d. 1.4)
 * - Tabel & Visualisasi Grafik SVG Konsentrasi vs Waktu
 * - Pertanyaan Diagnostik Interaktif dengan Umpan Balik Langsung
 * - Ruang Rumus Spesifik Konsep Mol (M = n/V, satuan mol·L⁻¹·s⁻¹)
 * - Kalkulator Perhitungan Laju Interaktif dengan Persistensi Storage Otomatis
 * - Tombol Lanjut ke Kuis Pemahaman 10 Soal
 */
export default function ModuleOneDetail({ chapter, currentUser = null, onClose, onNavigateToQuiz }) {
  const userUid = currentUser?.uid || currentUser?.id || null;
  const isFirstRenderRef = useRef(true);

  // State untuk memilih tab/bagian materi aktif
  const [activeSectionId, setActiveSectionId] = useState(
    chapter.learningSections ? chapter.learningSections[0].id : 'sec-1-1'
  );

  // State untuk Pertanyaan Diagnostik PRD
  const [diagnosticSelected, setDiagnosticSelected] = useState(null);
  const [showDiagnosticFeedback, setShowDiagnosticFeedback] = useState(false);

  // Inisialisasi state parameter kalkulator dari storage (mendukung tutup/buka & refresh)
  const [initialMoles, setInitialMoles] = useState(() => {
    const stored = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid)?.module1_calc ||
                   getStoredData(STORAGE_KEYS.MODULE1_CALC, null);
    return validateAndSanitizeCalcParams(stored).initialMoles;
  });

  const [finalMoles, setFinalMoles] = useState(() => {
    const stored = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid)?.module1_calc ||
                   getStoredData(STORAGE_KEYS.MODULE1_CALC, null);
    return validateAndSanitizeCalcParams(stored).finalMoles;
  });

  const [volumeLiters, setVolumeLiters] = useState(() => {
    const stored = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid)?.module1_calc ||
                   getStoredData(STORAGE_KEYS.MODULE1_CALC, null);
    return validateAndSanitizeCalcParams(stored).volumeLiters;
  });

  const [timeSeconds, setTimeSeconds] = useState(() => {
    const stored = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid)?.module1_calc ||
                   getStoredData(STORAGE_KEYS.MODULE1_CALC, null);
    return validateAndSanitizeCalcParams(stored).timeSeconds;
  });

  // Dialog konfirmasi reset ke nilai awal
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Nilai turunan apakah parameter saat ini berbeda dari default awal
  const isCustomizedOrRestored =
    Math.abs(initialMoles - DEFAULT_CALC_PARAMS.initialMoles) > 0.001 ||
    Math.abs(finalMoles - DEFAULT_CALC_PARAMS.finalMoles) > 0.001 ||
    Math.abs(volumeLiters - DEFAULT_CALC_PARAMS.volumeLiters) > 0.001 ||
    Math.abs(timeSeconds - DEFAULT_CALC_PARAMS.timeSeconds) > 0.001;

  // Sinkronisasi otomatis ke LocalStorage dan Cloud Firestore (terdebounce) setiap parameter berubah
  useEffect(() => {
    const payload = {
      simulationId: SIMULATION_ID,
      initialMoles,
      finalMoles,
      volumeLiters,
      timeSeconds,
      updatedAt: new Date().toISOString()
    };

    // Simpan ke key spesifik MODULE1_CALC dan juga ke LAB_STATE.module1_calc
    setStoredData(STORAGE_KEYS.MODULE1_CALC, payload);

    const existingLab = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid) || {};
    setStoredData(
      STORAGE_KEYS.LAB_STATE,
      {
        ...existingLab,
        module1_calc: payload
      },
      userUid
    );

    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    if (isCloudSyncEligible(userUid)) {
      const timer = setTimeout(() => {
        syncLabStateToFirestore(userUid, { module1_calc: payload });
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [initialMoles, finalMoles, volumeLiters, timeSeconds, userUid]);

  // Handler reset ke nilai awal dengan konfirmasi pembatalan
  const handleConfirmReset = () => {
    setInitialMoles(DEFAULT_CALC_PARAMS.initialMoles);
    setFinalMoles(DEFAULT_CALC_PARAMS.finalMoles);
    setVolumeLiters(DEFAULT_CALC_PARAMS.volumeLiters);
    setTimeSeconds(DEFAULT_CALC_PARAMS.timeSeconds);
    setShowResetConfirm(false);

    const defaultPayload = {
      simulationId: SIMULATION_ID,
      ...DEFAULT_CALC_PARAMS,
      updatedAt: new Date().toISOString()
    };
    setStoredData(STORAGE_KEYS.MODULE1_CALC, defaultPayload);

    const existingLab = getStoredData(STORAGE_KEYS.LAB_STATE, {}, userUid) || {};
    setStoredData(
      STORAGE_KEYS.LAB_STATE,
      {
        ...existingLab,
        module1_calc: defaultPayload
      },
      userUid
    );

    if (isCloudSyncEligible(userUid)) {
      syncLabStateToFirestore(userUid, { module1_calc: defaultPayload });
    }
  };

  // Perhitungan matematis konseptual
  const initialConcentration = volumeLiters > 0 ? initialMoles / volumeLiters : 0;
  const finalConcentration = volumeLiters > 0 ? finalMoles / volumeLiters : 0;
  const deltaConcentration = finalConcentration - initialConcentration;
  const deltaMoles = finalMoles - initialMoles;
  const reactionRate =
    timeSeconds > 0 ? Math.abs(deltaConcentration / timeSeconds) : 0;

  // Apakah reaksi berkeadaan laju nol (mol awal == mol sisa / reaktan tidak berkurang)?
  const isZeroRate =
    Math.abs(deltaConcentration) < 1e-7 || finalConcentration >= initialConcentration;

  // Tetapan laju k untuk model kinetika reaksi orde 1: [A]_t = [A]_0 * exp(-k * t)
  // Berdasarkan hukum laju terintegrasi: k = ln([A]_0 / [A]_t) / t_total
  let kRateConstant = 0;
  if (!isZeroRate && initialConcentration > 0 && timeSeconds > 0) {
    if (finalConcentration > 0) {
      kRateConstant = Math.log(initialConcentration / finalConcentration) / timeSeconds;
    } else {
      // Jika reaktan habis sempurna (finalMoles = 0), gunakan batas konseptual mendekati 0
      kRateConstant = Math.log(initialConcentration / 0.001) / timeSeconds;
    }
  }

  // Fungsi evaluasi konsentrasi pada waktu t konsisten antara tabel dan kurva SVG
  const getConcentrationAtTime = (t) => {
    if (isZeroRate || kRateConstant === 0 || initialConcentration === 0) {
      return { concA: initialConcentration, concB: 0 };
    }
    if (t >= timeSeconds && finalConcentration === 0) {
      return { concA: 0, concB: initialConcentration };
    }
    const concA = initialConcentration * Math.exp(-kRateConstant * t);
    const concB = Math.max(0, initialConcentration - concA);
    return { concA, concB };
  };

  // Data 5 titik tabel konsentrasi vs waktu (t = 0%, 25%, 50%, 75%, 100%)
  const concentrationData = [0, 0.25, 0.5, 0.75, 1.0].map((fraction) => {
    const t = Math.round(timeSeconds * fraction);
    const { concA, concB } = getConcentrationAtTime(t);
    return {
      t,
      concA: concA.toFixed(2),
      concB: concB.toFixed(2),
      rawConcA: concA,
      rawConcB: concB
    };
  });

  // Skala koordinat grafik SVG
  // X: 52 sampai 282 (lebar = 230 px) — menyisakan ruang aman di kiri untuk label Y dan di kanan untuk legenda kurva
  // Y: 140 (konsentrasi = 0 M) sampai 25 (konsentrasi maksimum, tinggi = 115 px)
  const maxPlotConc = Math.max(initialConcentration * 1.15, 0.1);
  const getSvgX = (t) => 52 + (timeSeconds > 0 ? (t / timeSeconds) * 230 : 0);
  const getSvgY = (c) => 140 - (maxPlotConc > 0 ? (c / maxPlotConc) * 115 : 0);

  // Sampel titik kontinu untuk kurva SVG mulus (30 titik)
  const svgSamples = 30;
  const curvePoints = [];
  for (let i = 0; i <= svgSamples; i++) {
    const t = (i / svgSamples) * timeSeconds;
    const { concA, concB } = getConcentrationAtTime(t);
    curvePoints.push({
      x: getSvgX(t),
      yA: getSvgY(concA),
      yB: getSvgY(concB)
    });
  }

  const svgPathA = curvePoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.yA.toFixed(1)}`)
    .join(' ');

  const svgPathB = curvePoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.yB.toFixed(1)}`)
    .join(' ');

  // Posisi dinamis label ujung kurva di sisi kanan kurva agar tidak terpotong & tidak bertabrakan
  const labelX = 288;
  const labelConc = getConcentrationAtTime(timeSeconds);
  let labelYA = getSvgY(labelConc.concA);
  let labelYB = getSvgY(labelConc.concB);
  if (Math.abs(labelYA - labelYB) < 20) {
    if (labelYA <= labelYB) {
      labelYA -= 10;
      labelYB += 10;
    } else {
      labelYA += 10;
      labelYB -= 10;
    }
  }

  const activeSection =
    chapter.learningSections?.find((sec) => sec.id === activeSectionId) ||
    chapter.learningSections?.[0];

  return (
    <section className="lab-worksheet-section" id="modul-1-belajar">
      {/* Header Lembar Kerja Laboratorium */}
      <div className="worksheet-header">
        <div className="worksheet-tag">
          📋 Lembar Belajar Praktikum Virtual Kimia SMA • Modul 1
        </div>
        <div className="worksheet-title-row">
          <div>
            <h2 className="worksheet-title">
              {chapter.title}
            </h2>
            <p className="worksheet-subtitle">
              Eksplorasi Konsep Laju Reaksi, Hubungan Mol terhadap Volume (Molaritas), Grafik Perubahan Konsentrasi, dan Laju Pengurangan Pereaksi.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClose}
              title="Tutup Tampilan Detail"
            >
              ✕ Tutup Lembar
            </button>
          )}
        </div>
      </div>

      {/* Navigasi Kartu Bagian Belajar (1.1, 1.2, 1.3, 1.4) */}
      <div className="learning-sections-nav" role="tablist" aria-label="Bagian Belajar Modul 1">
        {chapter.learningSections?.map((section) => {
          const isCurrent = section.id === activeSectionId;
          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              className={`section-tab-btn ${isCurrent ? 'active' : ''}`}
              onClick={() => setActiveSectionId(section.id)}
            >
              <span className="tab-number">{section.sectionNumber}</span>
              <span className="tab-title-text">{section.title}</span>
            </button>
          );
        })}
      </div>

      {/* Konten Utama Bagian Belajar yang Aktif */}
      {activeSection && (
        <div className="active-section-card">
          <div className="section-card-badge">
            Bagian {activeSection.sectionNumber}
          </div>
          <h3 className="section-heading">{activeSection.title}</h3>
          <p className="section-summary-lead">{activeSection.conceptSummary}</p>

          <div className="section-points-grid">
            {activeSection.points.map((point, index) => (
              <div key={index} className="point-card">
                <span className="point-icon">💡</span>
                <span className="point-text">{point}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* RUANG RUMUS KHUSUS & PENJELASAN KONSEP MOL                    */}
      {/* ============================================================ */}
      <div className="formula-sheet-box">
        <div className="formula-sheet-header">
          <span className="formula-sheet-icon">📐</span>
          <div>
            <h3 className="formula-sheet-title">Ruang Rumus &amp; Penurunan Konsep Mol</h3>
            <p className="formula-sheet-desc">
              Memahami bagaimana konsep mol dijabarkan menjadi laju konsentrasi per satuan waktu (mol·L⁻¹·s⁻¹).
            </p>
          </div>
        </div>

        <div className="formula-grid">
          {/* Kartu Rumus 1: Definisi Molaritas dari Mol */}
          <div className="formula-item-card">
            <div className="formula-item-label">1. Konsentrasi Molaritas (M)</div>
            <div className="formula-display">
              <span className="formula-symbol">[M]</span>
              <span className="formula-operator">=</span>
              <span className="formula-fraction">
                <span className="fraction-top">n <span className="fraction-sublabel">(mol zat terlarut)</span></span>
                <span className="fraction-bottom">V <span className="fraction-sublabel">(Volume dlm Liter)</span></span>
              </span>
            </div>
            <p className="formula-note">
              <strong>Spesifik Konsep Mol:</strong> 1 Molar berarti terdapat 1 mol zat terlarut dalam setiap 1 Liter larutan (1 mol/L). Jika volume tetap, perubahan konsentrasi berbanding lurus dengan perubahan mol zat.
            </p>
          </div>

          {/* Kartu Rumus 2: Definisi Laju Reaksi Rata-Rata */}
          <div className="formula-item-card">
            <div className="formula-item-label">2. Laju Reaksi Rata-Rata (r atau v)</div>
            <div className="formula-display">
              <span className="formula-symbol">r</span>
              <span className="formula-operator">=</span>
              <span className="formula-fraction">
                <span className="fraction-top">|Δ[M]|</span>
                <span className="fraction-bottom">Δt</span>
              </span>
              <span className="formula-operator">=</span>
              <span className="formula-fraction">
                <span className="fraction-top">|Δn| <span className="fraction-sublabel">(mol)</span></span>
                <span className="fraction-bottom">V × Δt <span className="fraction-sublabel">(L·detik)</span></span>
              </span>
            </div>
            <p className="formula-note">
              <strong>Satuan:</strong> mol·L⁻¹·s⁻¹ (atau M/detik). Laju reaksi selalu bernilai positif karena menggambarkan besarnya kecepatan perubahan.
            </p>
          </div>

          {/* Kartu Rumus 3: Perbandingan Koefisien & Stoikiometri Laju */}
          <div className="formula-item-card formula-item-card--wide">
            <div className="formula-item-label">3. Hubungan Perbandingan Koefisien Stoikiometri</div>
            <div className="formula-subtext">
              Untuk reaksi kimia umum:{' '}
              <code>aA + bB → cC + dD</code>
            </div>
            <div className="formula-display formula-display--scroll" tabIndex={0} role="region" aria-label="Rumus perbandingan koefisien stoikiometri laju reaksi">
              <span className="formula-symbol">r</span> = -{' '}
              <span className="formula-fraction">
                <span className="fraction-top">1</span>
                <span className="fraction-bottom">a</span>
              </span>
              <span className="formula-fraction">
                <span className="fraction-top">Δ[A]</span>
                <span className="fraction-bottom">Δt</span>
              </span>{' '}
              = -{' '}
              <span className="formula-fraction">
                <span className="fraction-top">1</span>
                <span className="fraction-bottom">b</span>
              </span>
              <span className="formula-fraction">
                <span className="fraction-top">Δ[B]</span>
                <span className="fraction-bottom">Δt</span>
              </span>{' '}
              = +{' '}
              <span className="formula-fraction">
                <span className="fraction-top">1</span>
                <span className="fraction-bottom">c</span>
              </span>
              <span className="formula-fraction">
                <span className="fraction-top">Δ[C]</span>
                <span className="fraction-bottom">Δt</span>
              </span>{' '}
              = +{' '}
              <span className="formula-fraction">
                <span className="fraction-top">1</span>
                <span className="fraction-bottom">d</span>
              </span>
              <span className="formula-fraction">
                <span className="fraction-top">Δ[D]</span>
                <span className="fraction-bottom">Δt</span>
              </span>
            </div>
            <div className="formula-scroll-hint">
              <span>↔</span> Geser horizontal untuk melihat rumus lengkap
            </div>
            <div className="formula-legend">
              <div className="legend-item">
                <span className="legend-badge minus">Tanda (-)</span>
                <span>Konsentrasi reaktan <strong>berkurang</strong> karena bereaksi membentuk produk.</span>
              </div>
              <div className="legend-item">
                <span className="legend-badge plus">Tanda (+)</span>
                <span>Konsentrasi produk <strong>bertambah</strong> seiring waktu berjalan.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* KALKULATOR INTERAKTIF LEMBAR KERJA: LATIHAN PERHITUNGAN MOL  */}
      {/* ============================================================ */}
      <div className="interactive-calc-card">
        <div className="calc-header">
          <div className="calc-header-top-row">
            <div className="calc-badge">🧪 Praktikum Mandiri</div>

            {/* Indikator Status Penyimpanan & Tombol Reset Nilai Awal */}
            <div className="calc-storage-meta">
              {isCustomizedOrRestored ? (
                <span className="calc-storage-pill restored" title="Masukan eksperimen berhasil dipulihkan dari sesi Anda sebelumnya">
                  <span className="pill-dot">●</span> Masukan Sesi Tersimpan
                </span>
              ) : (
                <span className="calc-storage-pill active" title="Seluruh perubahan masukan disimpan otomatis ke memori lokal">
                  <span className="pill-dot">●</span> Tersimpan Otomatis
                </span>
              )}

              <button
                type="button"
                className="btn-calc-reset-trigger"
                onClick={() => setShowResetConfirm(true)}
                title="Kembalikan semua nilai parameter ke standar default awal (0,8 mol; 0,4 mol; 2 L; 20 s)"
              >
                🔄 Reset ke Nilai Awal
              </button>
            </div>
          </div>

          <h3 className="calc-title">Simulasi Perhitungan Laju Berdasarkan Jumlah Mol</h3>
          <p className="calc-subtitle">
            Ubah nilai jumlah mol awal, mol sisa, volume wadah, dan waktu untuk melihat bagaimana perubahan konsentrasi dan laju reaksi dihitung secara matematis. Parameter Anda tersimpan secara otomatis sehingga tidak hilang saat lembar ditutup atau halaman dimuat ulang.
          </p>

          <div className="calc-reaction-badge">
            Contoh Model: Reaktan <ChemicalFormula formula="A(aq) -> B(aq)" /> dalam wadah bervolume tetap.
          </div>

          {/* Kotak Konfirmasi Reset Parameter yang Aman */}
          {showResetConfirm && (
            <div className="calc-reset-confirmation-card animate-fade-in" role="alert">
              <div className="reset-confirmation-header">
                <span className="reset-warn-icon">⚠️</span>
                <strong>Konfirmasi Reset Parameter Eksperimen</strong>
              </div>
              <p className="reset-confirmation-desc">
                Apakah Anda yakin ingin mengatur ulang seluruh parameter kalkulator ke nilai standar awal?
                <br />
                <span className="reset-spec-text">
                  (Mol awal: 0,8 mol • Mol sisa: 0,4 mol • Volume: 2,0 L • Waktu: 20 detik)
                </span>
                <br />
                Nilai hitungan yang telah Anda ubah akan dihapus dan diganti dengan konfigurasi awal.
              </p>
              <div className="reset-confirmation-actions">
                <button
                  type="button"
                  className="btn-reset-confirm"
                  onClick={handleConfirmReset}
                >
                  Ya, Reset ke Nilai Awal
                </button>
                <button
                  type="button"
                  className="btn-reset-cancel"
                  onClick={() => setShowResetConfirm(false)}
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="calc-grid">
          {/* Kolom Kontrol Input Variabel */}
          <div className="calc-inputs-panel">
            <div className="input-group">
              <label htmlFor="input-moles-initial" className="input-label">
                <span>Jumlah Mol Awal Reaktan A (n₁)</span>
                <span className="input-val-badge">{initialMoles.toFixed(2)} mol</span>
              </label>
              <input
                id="input-moles-initial"
                type="range"
                min="0.2"
                max="2.0"
                step="0.05"
                value={initialMoles}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const clampedVal = Math.max(0.2, Math.min(2.0, isNaN(val) ? 0.8 : val));
                  setInitialMoles(clampedVal);
                  if (finalMoles > clampedVal) {
                    setFinalMoles(Number((clampedVal * 0.5).toFixed(2)));
                  }
                }}
                className="range-slider"
              />
            </div>

            <div className="input-group">
              <label htmlFor="input-moles-final" className="input-label">
                <span>Jumlah Mol Sisa Reaktan A (n₂)</span>
                <span className="input-val-badge">{finalMoles.toFixed(2)} mol</span>
              </label>
              <input
                id="input-moles-final"
                type="range"
                min="0.0"
                max={initialMoles}
                step="0.05"
                value={finalMoles}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const clampedVal = Math.max(0.0, Math.min(initialMoles, isNaN(val) ? 0.0 : val));
                  setFinalMoles(clampedVal);
                }}
                className="range-slider"
              />
              <span className="input-hint">Catatan: Mol sisa harus lebih kecil atau sama dengan mol awal.</span>
            </div>

            <div className="input-group">
              <label htmlFor="input-volume" className="input-label">
                <span>Volume Wadah / Larutan (V)</span>
                <span className="input-val-badge">{volumeLiters.toFixed(1)} Liter</span>
              </label>
              <input
                id="input-volume"
                type="range"
                min="0.5"
                max="5.0"
                step="0.5"
                value={volumeLiters}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const clampedVal = Math.max(0.5, Math.min(5.0, isNaN(val) ? 2.0 : val));
                  setVolumeLiters(clampedVal);
                }}
                className="range-slider"
              />
            </div>

            <div className="input-group">
              <label htmlFor="input-time" className="input-label">
                <span>Selang Waktu Reaksi (Δt)</span>
                <span className="input-val-badge">{timeSeconds} detik</span>
              </label>
              <input
                id="input-time"
                type="range"
                min="5"
                max="60"
                step="5"
                value={timeSeconds}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  const clampedVal = Math.max(5, Math.min(60, isNaN(val) ? 20 : val));
                  setTimeSeconds(clampedVal);
                }}
                className="range-slider"
              />
            </div>
          </div>

          {/* Kolom Hasil & Penjabaran Langkah Demi Langkah */}
          <div className="calc-results-panel">
            <h4 className="results-panel-title">Penjabaran Langkah Perhitungan:</h4>

            <div className="step-box">
              <div className="step-num">Langkah 1: Menghitung Perubahan Mol (Δn)</div>
              <div className="step-calc">
                Δn = n₂ - n₁ = {finalMoles.toFixed(2)} - {initialMoles.toFixed(2)} ={' '}
                <strong>{deltaMoles.toFixed(2)} mol</strong>
              </div>
            </div>

            <div className="step-box">
              <div className="step-num">Langkah 2: Menghitung Molaritas Reaktan [A] &amp; Produk [B]</div>
              <div className="step-calc">
                [A]₁ (awal) = {initialMoles.toFixed(2)} mol / {volumeLiters.toFixed(1)} L ={' '}
                <strong>{initialConcentration.toFixed(3)} M</strong>
                <br />
                [A]₂ (tersisa) = {finalMoles.toFixed(2)} mol / {volumeLiters.toFixed(1)} L ={' '}
                <strong>{finalConcentration.toFixed(3)} M</strong>
                <br />
                Δ[A] = {finalConcentration.toFixed(3)} - {initialConcentration.toFixed(3)} ={' '}
                <strong>{deltaConcentration.toFixed(3)} M</strong>
                <br />
                [B] terbentuk ([A]₁ - [A]₂) ={' '}
                <strong>{Math.max(0, initialConcentration - finalConcentration).toFixed(3)} M</strong>{' '}
                <span style={{ fontSize: '0.82em', color: 'var(--text-secondary)' }}>
                  (dari {Math.max(0, initialMoles - finalMoles).toFixed(2)} mol A yang bereaksi menjadi B)
                </span>
              </div>
            </div>

            <div className="step-box step-box--highlight">
              <div className="step-num">Langkah 3: Laju Berkurangnya Reaktan A (r_A)</div>
              <div className="step-calc">
                r_A = - (Δ[A] / Δt) = - ({deltaConcentration.toFixed(3)} M / {timeSeconds} s)
              </div>
              <div className="final-rate-display">
                <span className="final-rate-label">Laju Reaksi:</span>
                <span className="final-rate-number">
                  {reactionRate.toFixed(4)} <span className="rate-unit">mol·L⁻¹·s⁻¹ (M/s)</span>
                </span>
              </div>
              <div className="rate-conclusion">
                💬 <strong>Arti Fisis:</strong> Dalam setiap detik pada larutan bervolume {volumeLiters.toFixed(1)} Liter, zat A bereaksi sebesar {reactionRate.toFixed(4)} Molar.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* TABEL DATA & GRAFIK KONSENTRASI TERHADAP WAKTU (DEKAT KALKULATOR) */}
      {/* ============================================================ */}
      <div className="lab-graph-card">
        <div className="card-header-styled">
          <span className="card-badge-accent">📊 Data Simulasi &amp; Grafik</span>
          <h3 className="card-title-styled">Profil Perubahan Konsentrasi terhadap Waktu [Reaksi: A → B]</h3>
          <p className="card-desc-styled">
            Grafik di bawah ini terhubung langsung dengan kalkulator di atas: setiap zat A yang bereaksi (n₁ − n₂) berkurang konsentrasinya dan berubah menjadi Produk B yang terbentuk ([B]ₜ = [A]₀ − [A]ₜ).
          </p>
        </div>

        <div className="graph-table-grid">
          {/* Tabel Pengamatan Konsentrasi */}
          <div className="data-table-container">
            <table className="lab-table" aria-label="Tabel Data Konsentrasi terhadap Waktu">
              <thead>
                <tr>
                  <th>Waktu t (s)</th>
                  <th>[A] Reaktan Tersisa (M)</th>
                  <th>[B] Produk Terbentuk (M)</th>
                </tr>
              </thead>
              <tbody>
                {concentrationData.map((row, idx) => (
                  <tr key={idx}>
                    <td><strong>{row.t}</strong></td>
                    <td
                      className="reactant-val"
                      data-conc-a={row.rawConcA.toFixed(4)}
                      title={`[A] = ${row.rawConcA.toFixed(4)} M`}
                    >
                      {row.concA}
                    </td>
                    <td
                      className="product-val"
                      data-conc-b={row.rawConcB.toFixed(4)}
                      title={`[B] = ${row.rawConcB.toFixed(4)} M`}
                    >
                      {row.concB}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-caption">
              {isZeroRate ? (
                <>
                  ℹ️ <em>Data Model:</em> Kondisi reaktan tidak berkurang (mol sisa = mol awal). Konsentrasi zat A konstan pada {initialConcentration.toFixed(2)} M, produk [B] = 0,00 M, dan laju reaksi r = 0,0000 M/s dalam wadah {volumeLiters.toFixed(1)} L.
                </>
              ) : (
                <>
                  ℹ️ <em>Data Model:</em> Mengikuti hukum laju terintegrasi reaksi orde 1 ([A]<sub>t</sub> = [A]₀·e<sup>-kt</sup>) dengan tetapan laju k = {kRateConstant.toFixed(4)} s⁻¹ dalam wadah {volumeLiters.toFixed(1)} L.
                </>
              )}
            </div>
          </div>

          {/* Grafik SVG Dinamis Berdasarkan Model Orde 1 */}
          <div className="svg-chart-container">
            <svg
              viewBox="0 0 365 185"
              className="concentration-svg"
              role="img"
              aria-label="Grafik Konsentrasi terhadap Waktu"
            >
              {/* Sumbu X dan Y */}
              <line x1="52" y1="140" x2="282" y2="140" stroke="#94a3b8" strokeWidth="2" />
              <line x1="52" y1="20" x2="52" y2="140" stroke="#94a3b8" strokeWidth="2" />

              {/* Garis Grid Halus */}
              <line x1="52" y1="80" x2="282" y2="80" stroke="#e2e8f0" strokeDasharray="3,3" />
              <line x1="167" y1="20" x2="167" y2="140" stroke="#e2e8f0" strokeDasharray="3,3" />

              {/* Kurva Reaktan A (Berkurang atau Tetap - Warna Biru) */}
              <path
                d={svgPathA}
                fill="none"
                stroke="#0284c7"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Kurva Produk B (Bertambah atau 0 - Warna Hijau) */}
              <path
                d={svgPathB}
                fill="none"
                stroke="#10b981"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Titik-titik Data dari Tabel pada Kurva */}
              {concentrationData.map((row, idx) => (
                <g key={`point-${idx}`}>
                  <circle
                    cx={getSvgX(row.t).toFixed(1)}
                    cy={getSvgY(row.rawConcA).toFixed(1)}
                    r="4"
                    fill="#0284c7"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  >
                    <title>{`Waktu ${row.t}s: [A] = ${row.concA} M`}</title>
                  </circle>
                  <circle
                    cx={getSvgX(row.t).toFixed(1)}
                    cy={getSvgY(row.rawConcB).toFixed(1)}
                    r="4"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  >
                    <title>{`Waktu ${row.t}s: [B] = ${row.concB} M`}</title>
                  </circle>
                </g>
              ))}

              {/* Label Sumbu X dan Nilai Tick */}
              <text x="52" y="155" fontSize="9" fill="#94a3b8" textAnchor="middle">0</text>
              <text x="167" y="155" fontSize="9" fill="#94a3b8" textAnchor="middle">{Math.round(timeSeconds * 0.5)}</text>
              <text x="282" y="155" fontSize="9" fill="#94a3b8" textAnchor="middle">{timeSeconds}</text>
              <text x="282" y="172" fontSize="10" fill="#64748b" textAnchor="end">Waktu (s) ➔</text>

              {/* Label Sumbu Y dan Nilai Tick (Rapi & Tidak Bertumpuk) */}
              <text x="46" y="143" fontSize="9" fill="#94a3b8" textAnchor="end">0.0</text>
              <text x="46" y="83" fontSize="9" fill="#94a3b8" textAnchor="end">{(maxPlotConc * 0.5).toFixed(2)}</text>
              <text x="46" y="28" fontSize="9" fill="#94a3b8" textAnchor="end">{maxPlotConc.toFixed(2)}</text>
              <text x="14" y="80" fontSize="9.5" fill="#64748b" textAnchor="middle" transform="rotate(-90 14,80)">
                [M] Konsentrasi
              </text>

              {/* Titik Label Kurva Dinamis (Utuh di Sisi Kanan) */}
              <circle cx={labelX} cy={labelYA.toFixed(1)} r="3.5" fill="#0284c7" />
              <text x={labelX + 6} y={(labelYA + 3.5).toFixed(1)} fontSize="9.5" fontWeight="bold" fill="#0284c7">
                {isZeroRate ? '[A] Tetap' : '[A] Reaktan'}
              </text>

              <circle cx={labelX} cy={labelYB.toFixed(1)} r="3.5" fill="#10b981" />
              <text x={labelX + 6} y={(labelYB + 3.5).toFixed(1)} fontSize="9.5" fontWeight="bold" fill="#10b981">
                {isZeroRate ? '[B] 0 M' : '[B] Produk'}
              </text>

              {/* Indikator Visual Laju Nol */}
              {isZeroRate && (
                <g>
                  <rect x="85" y="22" width="175" height="20" rx="4" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1" />
                  <text x="172" y="36" fontSize="9.5" fontWeight="bold" fill="#b45309" textAnchor="middle">
                    Laju = 0 (Konsentrasi Konstan)
                  </text>
                </g>
              )}
            </svg>
            <div className="chart-legend-row">
              <span className="legend-chip blue">
                ● Reaktan [A] tersisa {isZeroRate ? '(tetap konstan, r = 0)' : '(berkurang: -Δ[A]/Δt)'}
              </span>
              <span className="legend-chip green">
                ● Produk [B] terbentuk {isZeroRate ? '(belum terbentuk, 0 M)' : '(bertambah = [A]₀ - [A]ₜ)'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* PERTANYAAN DIAGNOSTIK PEMAHAMAN PRD (Bab 1 PRD 5.1)           */}
      {/* ============================================================ */}
      <div className="diagnostic-question-box">
        <div className="diagnostic-badge">❓ Uji Penalaran Konsep Bab 1</div>
        <h4 className="diagnostic-title">
          Pertanyaan Diagnostik: Dua Reaksi Menghasilkan Jumlah Gas Sama
        </h4>
        <p className="diagnostic-prompt">
          <em>&quot;Reaksi X dan Reaksi Y masing-masing mereaksikan 2 gram pita magnesium dengan asam klorida dan sama-sama menghasilkan 50 mL gas H₂. Namun, Reaksi X selesai dalam waktu 15 detik, sedangkan Reaksi Y baru selesai dalam waktu 45 detik. Apa kesimpulan yang tepat mengenai laju reaksinya?&quot;</em>
        </p>

        <div className="diagnostic-options">
          {[
            {
              id: 'opt-a',
              text: 'Reaksi X dan Reaksi Y memiliki laju reaksi yang persis sama karena volume total gas yang dihasilkan sama (50 mL).',
              isCorrect: false,
              feedback: 'Kurang tepat. Laju reaksi bukan hanya melihat jumlah akhir zat yang terbentuk, melainkan berapa banyak zat terbentuk dalam satuan waktu (kecepatan).'
            },
            {
              id: 'opt-b',
              text: 'Laju reaksi X tiga kali lebih cepat dibandingkan reaksi Y karena waktu yang dibutuhkan Reaksi X sepertiga dari Reaksi Y.',
              isCorrect: true,
              feedback: 'Tepat sekali! Laju reaksi berbanding terbalik dengan waktu (r ∝ 1/t). Karena waktu Reaksi X adalah 15 detik dan Reaksi Y adalah 45 detik, maka r_X / r_Y = 45 / 15 = 3 kali lebih cepat.'
            },
            {
              id: 'opt-c',
              text: 'Reaksi Y memiliki laju lebih cepat karena memiliki waktu interaksi partikel lebih lama.',
              isCorrect: false,
              feedback: 'Salah. Reaksi yang membutuhkan waktu lebih lama berarti laju reaksinya lebih lambat.'
            }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`diagnostic-opt-btn ${diagnosticSelected?.id === opt.id ? 'selected' : ''}`}
              onClick={() => {
                setDiagnosticSelected(opt);
                setShowDiagnosticFeedback(true);
              }}
            >
              <span className="opt-indicator">
                {diagnosticSelected?.id === opt.id ? '🔘' : '⚪'}
              </span>
              <span className="opt-text">{opt.text}</span>
            </button>
          ))}
        </div>

        {showDiagnosticFeedback && diagnosticSelected && (
          <div
            className={`diagnostic-feedback-banner ${
              diagnosticSelected.isCorrect ? 'correct' : 'incorrect'
            }`}
          >
            <strong>{diagnosticSelected.isCorrect ? '✅ Jawaban Benar!' : '⚠️ Perlu Diteliti Kembali:'}</strong>{' '}
            {diagnosticSelected.feedback}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* NAVIGASI LANJUTAN: MENUJU KUIS 10 SOAL                       */}
      {/* ============================================================ */}
      <div className="module-footer-nav">
        <div className="footer-nav-text">
          <strong>Modul 1 Selesai Dipelajari!</strong>
          <p>Uji pemahaman konsep mol, molaritas, dan laju reaksi Anda melalui Kuis Interaktif 10 Soal.</p>
        </div>
        {onNavigateToQuiz && (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={onNavigateToQuiz}
          >
            Ikuti Kuis Interaktif (10 Soal) ➔
          </button>
        )}
      </div>
    </section>
  );
}
