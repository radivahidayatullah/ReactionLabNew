import React, { useState } from 'react';

/**
 * Interactive right-column preview card for the compact Beranda hero.
 * Conceptually inspired by a clean dual-tab chemistry showcase in soft blue & pink.
 */
export default function HeroShowcaseCard({ onNavigate }) {
  const [activeTab, setActiveTab] = useState('collision');
  const [collisionMode, setCollisionMode] = useState('effective');

  return (
    <div className="hero-showcase-wrap">
      {/* Switchable Top Tabs */}
      <div className="showcase-tabs" role="tablist" aria-label="Pratinjau Konsep Laju Reaksi">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'collision'}
          className={`showcase-tab-btn ${activeTab === 'collision' ? 'active' : ''}`}
          onClick={() => setActiveTab('collision')}
        >
          ⚡ Tumbukan Efektif
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'factors'}
          className={`showcase-tab-btn ${activeTab === 'factors' ? 'active' : ''}`}
          onClick={() => setActiveTab('factors')}
        >
          🧪 4 Faktor Laju
        </button>
      </div>

      {/* Main White Preview Card */}
      <div className="showcase-card">
        <div className="showcase-card-top">
          <span className="showcase-card-pill">
            {activeTab === 'collision' ? '⚡ TEORI TUMBUKAN' : '🧪 LAB VIRTUAL'}
          </span>
          <span className="showcase-card-formula">
            CaCO₃ + 2HCl ➔ CO₂↑
          </span>
        </div>

        {activeTab === 'collision' ? (
          <>
            {/* Interactive Collision Diagram */}
            <div className="showcase-visual-box">
              <svg
                viewBox="0 0 360 150"
                className="showcase-svg"
                role="img"
                aria-label="Ilustrasi Tumbukan Partikel Reaktan A dan B"
              >
                <defs>
                  <radialGradient id="gradBlue" cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#93c5fd" />
                    <stop offset="100%" stopColor="#3b76cb" />
                  </radialGradient>
                  <radialGradient id="gradPink" cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#f9a8d4" />
                    <stop offset="100%" stopColor="#d4628d" />
                  </radialGradient>
                </defs>

                {/* Subtle background grid */}
                <circle cx="180" cy="75" r="56" fill="none" stroke="#e3eaf6" strokeDasharray="4 4" />

                {collisionMode === 'effective' ? (
                  <>
                    {/* Reactant A (Soft Blue) */}
                    <circle cx="115" cy="75" r="26" fill="url(#gradBlue)" />
                    <text x="115" y="79" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="800">
                      A
                    </text>

                    {/* Collision Spark */}
                    <path
                      d="M168 48 L176 62 L192 54 L182 70 L198 76 L180 83 L188 99 L174 87 L162 98 L168 81 L152 75 L169 68 Z"
                      fill="#fceaf1"
                      stroke="#d4628d"
                      strokeWidth="1.5"
                    />
                    <text x="175" y="34" textAnchor="middle" fill="#2d62b2" fontSize="10" fontWeight="700">
                      Energi ≥ Ea • Orientasi Tepat
                    </text>

                    {/* Reactant B (Soft Pink) */}
                    <circle cx="235" cy="75" r="28" fill="url(#gradPink)" />
                    <text x="235" y="79" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="800">
                      B
                    </text>

                    {/* Equation Pill */}
                    <rect x="128" y="114" width="104" height="24" rx="12" fill="#ffffff" stroke="#cbd8ee" />
                    <text x="180" y="130" textAnchor="middle" fill="#1e293b" fontSize="11" fontWeight="700">
                      A + B ➔ Produk AB
                    </text>
                  </>
                ) : (
                  <>
                    {/* Ineffective Bounce */}
                    <circle cx="105" cy="60" r="24" fill="url(#gradBlue)" opacity="0.85" />
                    <text x="105" y="64" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="800">
                      A
                    </text>

                    <path
                      d="M140 65 Q180 45 220 82"
                      fill="none"
                      stroke="#8a9bb5"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                    <text x="180" y="34" textAnchor="middle" fill="#bd4d78" fontSize="10" fontWeight="700">
                      Energi &lt; Ea • Memantul Kembali
                    </text>

                    <circle cx="252" cy="86" r="25" fill="url(#gradPink)" opacity="0.85" />
                    <text x="252" y="90" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="800">
                      B
                    </text>

                    <rect x="115" y="114" width="130" height="24" rx="12" fill="#ffffff" stroke="#f3c8db" />
                    <text x="180" y="130" textAnchor="middle" fill="#bd4d78" fontSize="11" fontWeight="700">
                      Tidak Terbentuk Produk
                    </text>
                  </>
                )}
              </svg>
            </div>

            {/* Filter Pills */}
            <div className="showcase-filter-row">
              <button
                type="button"
                className={`showcase-chip ${collisionMode === 'effective' ? 'active' : ''}`}
                onClick={() => setCollisionMode('effective')}
              >
                Tumbukan Efektif
              </button>
              <button
                type="button"
                className={`showcase-chip ${collisionMode === 'ineffective' ? 'active' : ''}`}
                onClick={() => setCollisionMode('ineffective')}
              >
                Tumbukan Tidak Efektif
              </button>
              <button
                type="button"
                className="showcase-chip link"
                onClick={() => onNavigate('module-2')}
              >
                Buka Simulator ➔
              </button>
            </div>

            {/* 2 Mini Info Cards */}
            <div className="showcase-info-grid">
              <div className="showcase-info-item blue">
                <span className="info-tag blue">Rumus Laju Reaksi</span>
                <strong>r = Δ[M] / Δt</strong>
                <p>Laju diukur dari perubahan konsentrasi molar (mol/L) tiap detik.</p>
              </div>
              <div className="showcase-info-item pink">
                <span className="info-tag pink">Energi Aktivasi (Ea)</span>
                <strong>Syarat Bereaksi</strong>
                <p>Partikel harus bertumbukan dengan energi cukup dan arah tepat.</p>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Factors Mini Preview */}
            <div className="showcase-factors-box">
              <div className="factor-preview-row">
                <span>🌡️ Suhu Tinggi</span>
                <div className="factor-bar-track">
                  <div className="factor-bar-fill pink" style={{ width: '88%' }} />
                </div>
                <span className="factor-val">Cepat</span>
              </div>
              <div className="factor-preview-row">
                <span>🧪 Konsentrasi Pekat</span>
                <div className="factor-bar-track">
                  <div className="factor-bar-fill blue" style={{ width: '80%' }} />
                </div>
                <span className="factor-val">Cepat</span>
              </div>
              <div className="factor-preview-row">
                <span>🪨 Serbuk (Luas ↑)</span>
                <div className="factor-bar-track">
                  <div className="factor-bar-fill pink" style={{ width: '74%' }} />
                </div>
                <span className="factor-val">Cepat</span>
              </div>
              <div className="factor-preview-row">
                <span>⚡ Dengan Katalis</span>
                <div className="factor-bar-track">
                  <div className="factor-bar-fill blue" style={{ width: '92%' }} />
                </div>
                <span className="factor-val">Sangat Cepat</span>
              </div>
            </div>

            <div className="showcase-filter-row">
              <button
                type="button"
                className="showcase-chip link"
                onClick={() => onNavigate('module-3')}
              >
                Uji di Lab Virtual Bab 3 ➔
              </button>
              <button
                type="button"
                className="showcase-chip link"
                onClick={() => onNavigate('module-4')}
              >
                Analisis Orde Bab 4 ➔
              </button>
            </div>

            <div className="showcase-info-grid">
              <div className="showcase-info-item blue">
                <span className="info-tag blue">4 Variabel Kontrol</span>
                <strong>Eksperimen Mandiri</strong>
                <p>Ubah suhu, molaritas HCl, bentuk CaCO₃, dan katalis secara langsung.</p>
              </div>
              <div className="showcase-info-item pink">
                <span className="info-tag pink">Hukum Laju</span>
                <strong>r = k [A]ˣ [B]ʸ</strong>
                <p>Tentukan orde reaksi dan lihat pengaruh katalis menurunkan Ea.</p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
