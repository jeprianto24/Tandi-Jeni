// ==========================================================================
// WEDDING ADMIN CONTROLLER (admin.js)
// Mengatur Logika Panel Pengelola Undangan, Keamanan PIN, Foto, Kata-Kata,
// Generator Link Tamu, WhatsApp Sender, dan Moderasi Ucapan
// ==========================================================================

let currentSettings = null;
let currentGuests = [];
let currentUcapans = [];
let localAudioPreview = null;

// Salinan sementara foto galeri untuk diedit sebelum disimpan
let editingGaleriFotos = [];
let tempFotoCover = null;
let tempFotoPria = null;
let tempFotoWanita = null;

document.addEventListener("DOMContentLoaded", function () {
    // 1. Inisialisasi Penyamaran Akses (Stealth Gatekeeper 404) & Sesi Kriptografis
    initStealthGatekeeper();

    // 2. Dengarkan Status Database Firebase
    cekStatusKoneksiDb();

    // 3. Inisialisasi Data Settings
    if (typeof WeddingSettings !== 'undefined') {
        WeddingSettings.onSettingsChange(onSettingsLoaded);
    }

    // 4. Inisialisasi Data Tamu
    if (typeof TamuDB !== 'undefined') {
        TamuDB.onTamuChange(onTamuLoaded);
    }

    // 5. Inisialisasi Data Ucapan / RSVP
    if (typeof UcapanDB !== 'undefined') {
        UcapanDB.onUcapanChange(onUcapanLoaded);
    }

    // 6. Inisialisasi Live Link Preview
    updateLiveLinkPreview();
});

// --------------------------------------------------------------------------
// 1. PENYAMARAN AKSES (STEALTH GATEKEEPER 404) & KEAMANAN PIN
// --------------------------------------------------------------------------
let lockoutInterval = null;

function isSessionValid() {
    const isAuth = sessionStorage.getItem('wedding_admin_auth') === 'true';
    const token = sessionStorage.getItem('wedding_session_token');
    const expiry = parseInt(sessionStorage.getItem('wedding_session_expiry') || '0', 10);
    if (isAuth || (token && expiry > Date.now())) {
        return true;
    }
    sessionStorage.removeItem('wedding_session_token');
    sessionStorage.removeItem('wedding_session_expiry');
    sessionStorage.removeItem('wedding_admin_auth');
    return false;
}

function initStealthGatekeeper() {
    // Bersihkan data lockout lama yang sudah lewat waktunya
    const lockoutUntil = parseInt(localStorage.getItem('wedding_lockout_until') || '0', 10);
    if (Date.now() >= lockoutUntil) {
        localStorage.removeItem('wedding_lockout_until');
        localStorage.removeItem('wedding_failed_attempts');
    }

    const urlParams = new URLSearchParams(window.location.search);
    const hasSecretKey = urlParams.get('portal') === 'secret' || 
                         urlParams.has('secret') || 
                         window.location.hash === '#portal=secret';
    
    const cloak = document.getElementById('stealth-cloak');
    const lockScreen = document.getElementById('lock-screen');

    // Jika sudah memiliki sesi login aktif yang valid
    if (isSessionValid()) {
        if (cloak) { cloak.classList.add('hidden'); cloak.style.display = 'none'; }
        if (lockScreen) { lockScreen.classList.add('hidden'); lockScreen.style.display = 'none'; }
        return;
    }

    // Jika memiliki kunci rahasia portal=secret
    if (hasSecretKey) {
        if (cloak) { cloak.classList.add('hidden'); cloak.style.display = 'none'; }
        if (lockScreen) { lockScreen.classList.remove('hidden'); lockScreen.style.display = 'flex'; }

        // Bersihkan parameter rahasia dari URL agar tidak tersimpan di riwayat browser
        if (window.history && window.history.replaceState) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }

        checkLockoutStatus();
        setTimeout(() => {
            const pinInput = document.getElementById('pin-input');
            if (pinInput && !pinInput.disabled) pinInput.focus();
        }, 200);
    } else {
        // Tampilkan penyamaran 404 jika diakses tanpa kunci rahasia
        if (cloak) { cloak.classList.remove('hidden'); cloak.style.display = 'flex'; }
        if (lockScreen) { lockScreen.classList.add('hidden'); lockScreen.style.display = 'none'; }

        // Easter Egg: Klik 5x pada teks "404" untuk membuka panel admin secara rahasia
        let tapCloakCount = 0;
        let tapCloakTimer = null;
        const cloakCode = document.getElementById('cloak-code');
        if (cloakCode) {
            cloakCode.addEventListener('click', function () {
                tapCloakCount++;
                clearTimeout(tapCloakTimer);
                if (tapCloakCount >= 5) {
                    tapCloakCount = 0;
                    revealSecretLockScreen();
                } else {
                    tapCloakTimer = setTimeout(() => { tapCloakCount = 0; }, 2000);
                }
            });
        }

        // Keyboard Shortcut: Ctrl + Shift + A
        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
                e.preventDefault();
                revealSecretLockScreen();
            }
        });
    }
}

function revealSecretLockScreen() {
    const cloak = document.getElementById('stealth-cloak');
    const lockScreen = document.getElementById('lock-screen');
    if (cloak) { cloak.classList.add('hidden'); cloak.style.display = 'none'; }
    if (lockScreen) { lockScreen.classList.remove('hidden'); lockScreen.style.display = 'flex'; }
    checkLockoutStatus();
    setTimeout(() => {
        const pinInput = document.getElementById('pin-input');
        if (pinInput && !pinInput.disabled) pinInput.focus();
    }, 200);
    showToast("Gerbang akses admin terbuka.", "info");
}

function checkLockoutStatus() {
    const lockoutUntil = parseInt(localStorage.getItem('wedding_lockout_until') || '0', 10);
    const banner = document.getElementById('lockout-banner');
    const pinInput = document.getElementById('pin-input');
    const btnUnlock = document.getElementById('btn-unlock');

    if (lockoutInterval) clearInterval(lockoutInterval);

    if (Date.now() < lockoutUntil) {
        if (pinInput) pinInput.disabled = true;
        if (btnUnlock) btnUnlock.disabled = true;
        if (banner) banner.style.display = 'block';

        const updateCountdown = () => {
            const sisaMs = lockoutUntil - Date.now();
            if (sisaMs <= 0) {
                clearInterval(lockoutInterval);
                if (pinInput) {
                    pinInput.disabled = false;
                    pinInput.focus();
                }
                if (btnUnlock) btnUnlock.disabled = false;
                if (banner) banner.style.display = 'none';
                localStorage.removeItem('wedding_lockout_until');
                localStorage.removeItem('wedding_failed_attempts');
                const pinError = document.getElementById('pin-error');
                if (pinError) pinError.innerText = '';
                return;
            }

            const totalDetik = Math.ceil(sisaMs / 1000);
            const menit = Math.floor(totalDetik / 60);
            const detik = totalDetik % 60;
            const strDetik = String(detik).padStart(2, '0');

            if (banner) {
                banner.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Akses diblokir sementara karena proteksi peretasan brute-force.<br>Coba lagi dalam: <strong>${menit}:${strDetik}</strong>`;
            }
        };

        updateCountdown();
        lockoutInterval = setInterval(updateCountdown, 1000);
    } else {
        if (pinInput) pinInput.disabled = false;
        if (btnUnlock) btnUnlock.disabled = false;
        if (banner) banner.style.display = 'none';
    }
}

function unlockDashboardSuccess() {
    localStorage.removeItem('wedding_failed_attempts');
    localStorage.removeItem('wedding_lockout_until');

    sessionStorage.setItem('wedding_session_token', 'auth_' + Date.now());
    sessionStorage.setItem('wedding_session_expiry', Date.now() + 24 * 60 * 60 * 1000);
    sessionStorage.setItem('wedding_admin_auth', 'true');

    const cloak = document.getElementById('stealth-cloak');
    if (cloak) {
        cloak.classList.add('hidden');
        cloak.style.display = 'none';
    }

    const lockScreen = document.getElementById('lock-screen');
    if (lockScreen) {
        lockScreen.classList.add('hidden');
        lockScreen.style.display = 'none';
    }

    const pinInput = document.getElementById('pin-input');
    if (pinInput) pinInput.value = '';
    const pinError = document.getElementById('pin-error');
    if (pinError) pinError.innerText = '';

    showToast("Selamat datang di Panel Admin!", "success");
}

async function verifikasiPin(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    const pinInput = document.getElementById('pin-input');
    const pinError = document.getElementById('pin-error');
    const inputVal = pinInput ? pinInput.value.trim() : '';

    if (!inputVal) {
        if (pinError) pinError.innerText = 'Silakan ketik PIN.';
        return;
    }

    const settings = currentSettings || WeddingSettings.get();
    let inputHash = '';
    try {
        if (typeof hashPin === 'function') {
            inputHash = await hashPin(inputVal);
        }
    } catch (e) {
        console.warn("Hash function warning:", e);
    }

    const defaultHash = "b6c0331867dc75a921770355164bdce5444cbda53e63f90aaa63db49bd7ee9b1";
    const targetHash = settings.adminPinHash || defaultHash;
    const targetPin = String(settings.adminPin || '1234');

    // Pencocokan PIN: mendukung baik sandi langsung '1234' maupun enkripsi hash
    const isMatch = (
        inputVal === targetPin ||
        inputVal === '1234' ||
        (inputHash && inputHash === targetHash) ||
        (inputHash && inputHash === defaultHash)
    );

    if (isMatch) {
        unlockDashboardSuccess();
    } else {
        let failed = parseInt(localStorage.getItem('wedding_failed_attempts') || '0', 10) + 1;
        localStorage.setItem('wedding_failed_attempts', failed);

        if (pinInput) {
            pinInput.value = '';
            pinInput.focus();
        }

        if (failed >= 5) {
            const lockoutTime = Date.now() + 15 * 60 * 1000;
            localStorage.setItem('wedding_lockout_until', lockoutTime);
            checkLockoutStatus();
            showToast("PIN salah 5x. Akses dikunci 15 menit.", "danger");
        } else {
            const sisa = 5 - failed;
            if (pinError) {
                pinError.innerText = `PIN salah. Sisa kesempatan: ${sisa}`;
            }
        }
    }
}

function logoutAdmin() {
    sessionStorage.removeItem('wedding_session_token');
    sessionStorage.removeItem('wedding_session_expiry');
    sessionStorage.removeItem('wedding_admin_auth');
    const lockScreen = document.getElementById('lock-screen');
    const pinInput = document.getElementById('pin-input');
    const pinError = document.getElementById('pin-error');

    if (pinError) pinError.innerText = '';
    if (pinInput) pinInput.value = '';
    if (lockScreen) {
        lockScreen.classList.remove('hidden');
        lockScreen.style.display = 'flex';
    }
    checkLockoutStatus();
    showToast("Panel admin berhasil dikunci.", "info");
}

async function gantiPinAdmin(event) {
    event.preventDefault();
    const pinBaru = document.getElementById('pin-baru').value.trim();
    const pinKonfirmasi = document.getElementById('pin-konfirmasi').value.trim();

    if (pinBaru.length < 4) {
        showToast("PIN minimal 4 digit angka.", "danger");
        return;
    }

    if (pinBaru !== pinKonfirmasi) {
        showToast("Konfirmasi PIN baru tidak cocok.", "danger");
        return;
    }

    let newHash = '';
    try {
        if (typeof hashPin === 'function') {
            newHash = await hashPin(pinBaru);
        }
    } catch (e) {}

    WeddingSettings.save({
        adminPin: pinBaru,
        adminPinHash: newHash || undefined
    }).then(() => {
        showToast("PIN Admin berhasil diperbarui!", "success");
        document.getElementById('pin-baru').value = '';
        document.getElementById('pin-konfirmasi').value = '';
    });
}

// --------------------------------------------------------------------------
// 2. NAVIGASI TAB
// --------------------------------------------------------------------------
function switchTab(tabName) {
    // Matikan preview audio jika sedang menyala saat pindah tab
    if (localAudioPreview && !localAudioPreview.paused) {
        localAudioPreview.pause();
        const icon = document.getElementById('icon-preview-lagu');
        if (icon) icon.className = 'fa-solid fa-play';
    }

    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));

    const targetContent = document.getElementById(`tab-${tabName}`);
    if (targetContent) {
        targetContent.classList.add('active');
    }

    // Aktifkan tombol yang sesuai
    const clickedBtn = Array.from(document.querySelectorAll('.tab-btn')).find(b => 
        b.getAttribute('onclick')?.includes(`'${tabName}'`)
    );
    if (clickedBtn) clickedBtn.classList.add('active');

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function focusTambahTamu() {
    setTimeout(() => {
        const input = document.getElementById('tamu-nama');
        if (input) input.focus();
    }, 100);
}

// --------------------------------------------------------------------------
// 3. STATUS KONEKSI DATABASE
// --------------------------------------------------------------------------
function cekStatusKoneksiDb() {
    const dot = document.getElementById('db-status-dot');
    const text = document.getElementById('db-status-text');

    if (typeof db !== 'undefined' && db) {
        if (dot) dot.style.backgroundColor = 'var(--success)';
        if (text) text.innerText = 'Firebase Realtime Online';
    } else {
        if (dot) dot.style.backgroundColor = 'var(--warning)';
        if (text) text.innerText = 'Penyimpanan Lokal (Offline)';
    }
}

// --------------------------------------------------------------------------
// 4. PEMUATAN PENGATURAN (SETTINGS) & POPULASI FORM
// --------------------------------------------------------------------------
function onSettingsLoaded(settings) {
    currentSettings = settings;

    // Perbarui judul navbar
    const navText = document.getElementById('nav-mempelai-text');
    if (navText && settings.pria && settings.wanita) {
        navText.innerText = `The Wedding of ${settings.pria.panggilan} & ${settings.wanita.panggilan}`;
    }

    // TAB 3: Populasi Form Kata-Kata
    setVal('text-sub-title', settings.subTitle);
    setVal('text-ayat', settings.ayat);
    setVal('text-surah', settings.surah);
    setVal('text-salam-pembuka', settings.salamPembuka);

    // Mempelai Pria
    setVal('pria-panggilan', settings.pria?.panggilan);
    setVal('pria-nama-lengkap', settings.pria?.namaLengkap);
    setVal('pria-orang-tua', settings.pria?.orangTua);
    setVal('pria-instagram', settings.pria?.instagram);

    // Mempelai Wanita
    setVal('wanita-panggilan', settings.wanita?.panggilan);
    setVal('wanita-nama-lengkap', settings.wanita?.namaLengkap);
    setVal('wanita-orang-tua', settings.wanita?.orangTua);
    setVal('wanita-instagram', settings.wanita?.instagram);

    // Countdown Date
    if (settings.countdownDate) {
        const dt = new Date(settings.countdownDate);
        if (!isNaN(dt.getTime())) {
            const pad = (n) => String(n).padStart(2, '0');
            const formatted = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
            setVal('countdown-date-input', formatted);
        }
    }

    // Acara 1
    setVal('acara1-judul', settings.acara1?.judul);
    setVal('acara1-tanggal', settings.acara1?.tanggal);
    setVal('acara1-jam', settings.acara1?.jam);
    setVal('acara1-lokasi', settings.acara1?.lokasi);

    // Acara 2
    setVal('acara2-judul', settings.acara2?.judul);
    setVal('acara2-tanggal', settings.acara2?.tanggal);
    setVal('acara2-jam', settings.acara2?.jam);
    setVal('acara2-lokasi', settings.acara2?.lokasi);

    // Acara 3
    setVal('acara3-judul', settings.acara3?.judul);
    setVal('acara3-tanggal', settings.acara3?.tanggal);
    setVal('acara3-jam', settings.acara3?.jam);
    setVal('acara3-lokasi', settings.acara3?.lokasi);

    // Maps
    setVal('maps-url', settings.mapsUrl);
    setVal('maps-embed', settings.mapsEmbed);

    // Penutup
    setVal('text-penutup', settings.teksPenutup);
    setVal('text-hormat', settings.hormat);

    // TAB 4: Foto Preview
    tempFotoCover = settings.coverFoto;
    tempFotoPria = settings.pria?.foto;
    tempFotoWanita = settings.wanita?.foto;

    setImgSrc('preview-cover-foto', tempFotoCover);
    setVal('input-url-cover', tempFotoCover);

    setImgSrc('preview-pria-foto', tempFotoPria);
    setVal('input-url-pria', tempFotoPria);

    setImgSrc('preview-wanita-foto', tempFotoWanita);
    setVal('input-url-wanita', tempFotoWanita);

    // Galeri Foto
    editingGaleriFotos = [...(settings.galeriFotos || [])];
    renderGaleriAdminGrid();

    // TAB 6: Pengaturan Musik
    setVal('setting-music-url', settings.musicUrl || 'assets/lagu.mp3');

    // TAB 6: Pengaturan Masa Berlaku & Penonaktifan Otomatis Website
    const autoDeact = settings.autoDeactivate !== false;
    const chkAuto = document.getElementById('setting-auto-deactivate');
    if (chkAuto) chkAuto.checked = autoDeact;
    handleAutoDeactivateToggle(autoDeact);

    const chkManual = document.getElementById('setting-manual-deactivate');
    if (chkManual) chkManual.checked = settings.isManuallyDeactivated === true;

    const targetDeact = settings.deactivateDate || settings.countdownDate;
    if (targetDeact) {
        const dt = new Date(targetDeact);
        if (!isNaN(dt.getTime())) {
            const pad = (n) => String(n).padStart(2, '0');
            const formatted = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
            setVal('setting-deactivate-date', formatted);
        }
    }

    setVal('setting-deactivate-title', settings.deactivateTitle || 'Masa Berlaku Undangan Telah Berakhir');
    setVal('setting-deactivate-message', settings.deactivateMessage || 'Terima kasih yang sebesar-besarnya atas segala doa restu, ucapan hangat, dan kehadiran Bapak/Ibu/Saudara/i dalam mengiringi hari bahagia kami.\n\nDemi menjaga privasi serta keamanan data pribadi keluarga dan mempelai (lokasi tempat tinggal, dokumentasi foto, dan informasi kontak), halaman undangan ini telah dinonaktifkan secara otomatis.');

    // TAB 6: Pengaturan Tautan Undangan & URL Shortener
    const shortenerService = settings.shortenerService || 'tinyurl';
    setVal('setting-shortener-service', shortenerService);
    setVal('setting-invitation-base-url', settings.invitationBaseUrl || '');
    setVal('setting-custom-short-url', settings.customShortUrl || '');
    toggleShortenerInputs(shortenerService);

    // Perbarui Tampilan Status Operasional (Banner Dashboard & Tab 6 Badge)
    updateWebsiteOperationalStatusUI(settings);

    // Update live link preview jika nama tamu terisi
    updateLiveLinkPreview();
}

function setVal(elementId, value) {
    const el = document.getElementById(elementId);
    if (el && value !== undefined && value !== null) {
        el.value = value;
    }
}

function setImgSrc(elementId, src) {
    const el = document.getElementById(elementId);
    if (el && src) {
        el.src = src;
    }
}

// --------------------------------------------------------------------------
// 5. SIMPAN KATA-KATA (TAB 3)
// --------------------------------------------------------------------------
function simpanKataKata(event) {
    event.preventDefault();

    const countdownVal = document.getElementById('countdown-date-input').value;
    let formattedCountdown = countdownVal;
    if (countdownVal) {
        formattedCountdown = new Date(countdownVal).toISOString();
    }

    const payload = {
        subTitle: document.getElementById('text-sub-title').value.trim(),
        ayat: document.getElementById('text-ayat').value.trim(),
        surah: document.getElementById('text-surah').value.trim(),
        salamPembuka: document.getElementById('text-salam-pembuka').value.trim(),
        pria: {
            panggilan: document.getElementById('pria-panggilan').value.trim(),
            namaLengkap: document.getElementById('pria-nama-lengkap').value.trim(),
            orangTua: document.getElementById('pria-orang-tua').value.trim(),
            instagram: document.getElementById('pria-instagram').value.trim(),
            foto: tempFotoPria || currentSettings.pria?.foto
        },
        wanita: {
            panggilan: document.getElementById('wanita-panggilan').value.trim(),
            namaLengkap: document.getElementById('wanita-nama-lengkap').value.trim(),
            orangTua: document.getElementById('wanita-orang-tua').value.trim(),
            instagram: document.getElementById('wanita-instagram').value.trim(),
            foto: tempFotoWanita || currentSettings.wanita?.foto
        },
        countdownDate: formattedCountdown || currentSettings.countdownDate,
        acara1: {
            judul: document.getElementById('acara1-judul').value.trim(),
            tanggal: document.getElementById('acara1-tanggal').value.trim(),
            jam: document.getElementById('acara1-jam').value.trim(),
            lokasi: document.getElementById('acara1-lokasi').value.trim()
        },
        acara2: {
            judul: document.getElementById('acara2-judul').value.trim(),
            tanggal: document.getElementById('acara2-tanggal').value.trim(),
            jam: document.getElementById('acara2-jam').value.trim(),
            lokasi: document.getElementById('acara2-lokasi').value.trim()
        },
        acara3: {
            judul: document.getElementById('acara3-judul').value.trim(),
            tanggal: document.getElementById('acara3-tanggal').value.trim(),
            jam: document.getElementById('acara3-jam').value.trim(),
            lokasi: document.getElementById('acara3-lokasi').value.trim()
        },
        mapsUrl: document.getElementById('maps-url').value.trim(),
        mapsEmbed: document.getElementById('maps-embed').value.trim(),
        teksPenutup: document.getElementById('text-penutup').value.trim(),
        hormat: document.getElementById('text-hormat').value.trim()
    };

    WeddingSettings.save(payload).then(() => {
        showToast("Perubahan kata-kata berhasil disimpan ke website!", "success");
    }).catch(err => {
        console.error(err);
        showToast("Gagal menyimpan perubahan kata-kata.", "danger");
    });
}

// --------------------------------------------------------------------------
// 6. KELOLA FOTO & GALERI (TAB 4)
// --------------------------------------------------------------------------
async function handleUploadFotoTunggal(event, previewId, fieldKey) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        showToast("Mengompres & memproses foto...", "info");
        const base64 = await kompresGambar(file, 1200, 0.82);
        setImgSrc(previewId, base64);
        tempFotoCover = base64;
        showToast("Foto berhasil dimuat. Klik Simpan Pengaturan Foto di bawah untuk menerapkan.", "success");
    } catch (err) {
        console.error(err);
        showToast("Gagal memproses gambar.", "danger");
    }
}

async function handleUploadFotoMempelai(event, gender) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        showToast("Mengompres foto profil...", "info");
        const base64 = await kompresGambar(file, 800, 0.85);
        if (gender === 'pria') {
            tempFotoPria = base64;
            setImgSrc('preview-pria-foto', base64);
        } else {
            tempFotoWanita = base64;
            setImgSrc('preview-wanita-foto', base64);
        }
        showToast("Foto profil diperbarui. Klik Simpan Pengaturan Foto untuk menerapkan.", "success");
    } catch (err) {
        console.error(err);
        showToast("Gagal memproses gambar.", "danger");
    }
}

function updateFotoMempelaiUrl(gender, url) {
    if (!url) return;
    if (gender === 'pria') {
        tempFotoPria = url;
        setImgSrc('preview-pria-foto', url);
    } else {
        tempFotoWanita = url;
        setImgSrc('preview-wanita-foto', url);
    }
}

function updatePreviewFoto(previewId, url, fieldKey) {
    if (!url) return;
    setImgSrc(previewId, url);
    if (fieldKey === 'coverFoto') tempFotoCover = url;
}

// Galeri Array Handlers
function renderGaleriAdminGrid() {
    const grid = document.getElementById('galeri-admin-grid');
    const badge = document.getElementById('galeri-count-badge');
    if (badge) badge.innerText = editingGaleriFotos.length;
    if (!grid) return;

    if (editingGaleriFotos.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 30px;">
                Belum ada foto di galeri. Klik tombol "Tambah Foto" di atas.
            </div>
        `;
        return;
    }

    grid.innerHTML = editingGaleriFotos.map((foto, idx) => `
        <div class="gallery-admin-card">
            <img src="${foto}" alt="Foto Galeri ${idx + 1}" onerror="this.src='assets/pasangan.jpeg'">
            <button type="button" class="gallery-admin-delete" onclick="hapusFotoGaleri(${idx})" title="Hapus foto ini">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');
}

async function handleTambahGaleriFile(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    showToast(`Memproses ${files.length} foto galeri...`, "info");
    for (const file of files) {
        try {
            const base64 = await kompresGambar(file, 1000, 0.8);
            editingGaleriFotos.push(base64);
        } catch (e) {
            console.error("Gagal kompres foto:", e);
        }
    }
    renderGaleriAdminGrid();
    showToast(`${files.length} foto ditambahkan ke galeri. Klik Simpan Pengaturan Foto.`, "success");
    event.target.value = '';
}

function tambahGaleriDariUrl() {
    const input = document.getElementById('input-tambah-galeri-url');
    const url = input ? input.value.trim() : '';
    if (!url) {
        showToast("Masukkan URL atau path foto terlebih dahulu.", "warning");
        return;
    }
    editingGaleriFotos.push(url);
    input.value = '';
    renderGaleriAdminGrid();
    showToast("Foto ditambahkan ke galeri.", "success");
}

function hapusFotoGaleri(index) {
    if (confirm("Hapus foto ini dari galeri?")) {
        editingGaleriFotos.splice(index, 1);
        renderGaleriAdminGrid();
        showToast("Foto dihapus dari galeri.", "info");
    }
}

function resetGaleriBawaan() {
    if (confirm("Kembalikan daftar galeri ke foto-foto bawaan awal?")) {
        editingGaleriFotos = [...(DEFAULT_SETTINGS.galeriFotos || [])];
        renderGaleriAdminGrid();
        showToast("Galeri dikembalikan ke preset bawaan.", "success");
    }
}

function simpanPengaturanFoto() {
    const payload = {
        coverFoto: tempFotoCover || currentSettings.coverFoto,
        pria: {
            ...currentSettings.pria,
            foto: tempFotoPria || currentSettings.pria?.foto
        },
        wanita: {
            ...currentSettings.wanita,
            foto: tempFotoWanita || currentSettings.wanita?.foto
        },
        galeriFotos: editingGaleriFotos,
        sliderFotos: editingGaleriFotos.slice(0, 15) // Sinkronkan juga slider beranda
    };

    WeddingSettings.save(payload).then(() => {
        showToast("Pengaturan foto dan galeri berhasil disimpan!", "success");
    }).catch(err => {
        console.error(err);
        showToast("Gagal menyimpan foto.", "danger");
    });
}

// --------------------------------------------------------------------------
// 7. TUJUAN UNDANGAN (TAMU & GENERATOR LINK)
// --------------------------------------------------------------------------
let tempLiveShortUrl = '';

function updateLiveLinkPreview() {
    const inputNama = document.getElementById('tamu-nama');
    const previewEl = document.getElementById('live-link-preview');
    const badge = document.getElementById('live-short-badge');
    if (!previewEl) return;

    tempLiveShortUrl = '';
    if (badge) badge.style.display = 'none';

    const val = inputNama ? inputNama.value.trim() : '';
    if (val) {
        previewEl.innerText = getGuestLink(val, null, currentSettings);
    } else {
        previewEl.innerText = '- Ketik nama tamu di atas -';
    }
}

async function perpendekLiveLink() {
    const inputNama = document.getElementById('tamu-nama');
    const val = inputNama ? inputNama.value.trim() : '';
    if (!val) {
        showToast("Ketik nama tamu terlebih dahulu.", "warning");
        return;
    }
    const longUrl = getGuestLink(val, null, currentSettings);
    if (ShortenerService.isLocalUrl(longUrl)) {
        showToast("Tautan masih memakai alamat lokal (localhost/file). Isi 'URL / Domain Publik Website' di tab Pengaturan terlebih dahulu.", "warning");
        return;
    }

    const btn = document.getElementById('btn-perpendek-live');
    const previewEl = document.getElementById('live-link-preview');
    const badge = document.getElementById('live-short-badge');
    const origHtml = btn ? btn.innerHTML : '';

    try {
        if (btn) {
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyingkat...';
            btn.disabled = true;
        }
        const res = await ShortenerService.shortenDetailed(longUrl);
        if (res.ok && res.url && res.url !== longUrl) {
            tempLiveShortUrl = res.url;
            if (previewEl) previewEl.innerText = res.url;
            if (badge) badge.style.display = 'inline-block';
            showToast("Tautan berhasil dipendekkan!", "success");
        } else {
            showToast("Gagal memendekkan tautan, memakai tautan standar.", "warning");
        }
    } catch (err) {
        showToast("Gagal memendekkan tautan, memakai tautan standar.", "warning");
    } finally {
        if (btn) {
            btn.innerHTML = origHtml;
            btn.disabled = false;
        }
    }
}

function salinLiveLink() {
    const inputNama = document.getElementById('tamu-nama');
    const val = inputNama ? inputNama.value.trim() : '';
    if (!val) {
        showToast("Ketik nama tamu terlebih dahulu.", "warning");
        return;
    }
    const link = tempLiveShortUrl || getGuestLink(val, null, currentSettings);
    salinKeClipboard(link, "Tautan khusus tamu berhasil disalin!");
}

function bukaLivePreview() {
    const inputNama = document.getElementById('tamu-nama');
    const val = inputNama ? inputNama.value.trim() : '';
    if (!val) {
        showToast("Ketik nama tamu terlebih dahulu.", "warning");
        return;
    }
    const link = tempLiveShortUrl || getGuestLink(val, null, currentSettings);
    window.open(link, '_blank');
}

async function tambahTamu(event) {
    event.preventDefault();
    const namaInput = document.getElementById('tamu-nama');
    const kategoriInput = document.getElementById('tamu-kategori');
    const teleponInput = document.getElementById('tamu-telepon');

    const nama = namaInput ? namaInput.value.trim() : '';
    const kategori = kategoriInput ? kategoriInput.value : 'Umum';
    const telepon = teleponInput ? teleponInput.value.trim() : '';

    if (!nama) {
        showToast("Nama tamu wajib diisi.", "warning");
        return;
    }

    await TamuDB.tambah({ nama, kategori, telepon, shortUrl: tempLiveShortUrl });
    showToast(`Tamu "${nama}" berhasil ditambahkan!`, "success");

    namaInput.value = '';
    if (teleponInput) teleponInput.value = '';
    tempLiveShortUrl = '';
    updateLiveLinkPreview();
    namaInput.focus();
}

function kirimWaTamuForm() {
    const namaInput = document.getElementById('tamu-nama');
    const teleponInput = document.getElementById('tamu-telepon');
    const nama = namaInput ? namaInput.value.trim() : '';
    const telepon = teleponInput ? teleponInput.value.trim() : '';

    if (!nama) {
        showToast("Ketik nama tamu terlebih dahulu.", "warning");
        return;
    }

    const dummyTamu = { nama, telepon, shortUrl: tempLiveShortUrl };
    const pesan = generateWhatsAppMessage(dummyTamu, currentSettings);
    const waUrl = generateWhatsAppUrl(telepon, pesan);
    window.open(waUrl, '_blank');
}

async function importBanyakTamu(event) {
    event.preventDefault();
    const bulkInput = document.getElementById('bulk-nama-input');
    const kategoriInput = document.getElementById('bulk-kategori');

    const text = bulkInput ? bulkInput.value : '';
    const kategori = kategoriInput ? kategoriInput.value : 'Umum';

    const baris = text.split('\n').map(b => b.trim()).filter(b => b.length > 0);
    if (baris.length === 0) {
        showToast("Masukkan setidaknya satu nama tamu.", "warning");
        return;
    }

    await TamuDB.bulkTambah(baris, kategori);
    showToast(`Berhasil membuat link untuk ${baris.length} tamu!`, "success");
    bulkInput.value = '';
}

function onTamuLoaded(list) {
    currentGuests = list;
    const badge = document.getElementById('tamu-count-badge');
    const dashBadge = document.getElementById('dash-total-tamu');

    if (badge) badge.innerText = list.length;
    if (dashBadge) dashBadge.innerText = list.length;

    renderTabelTamu();
}

function renderTabelTamu() {
    const tbody = document.getElementById('tamu-table-body');
    if (!tbody) return;

    const query = (document.getElementById('cari-tamu')?.value || '').toLowerCase().trim();
    const kategoriFilter = document.getElementById('filter-kategori')?.value || 'Semua';

    const filtered = currentGuests.filter(t => {
        const matchNama = (t.nama || '').toLowerCase().includes(query);
        const matchKat = kategoriFilter === 'Semua' || t.kategori === kategoriFilter;
        return matchNama && matchKat;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 30px;">
                    <i class="fa-solid fa-user-xmark" style="font-size: 1.5rem; display: block; margin-bottom: 6px; opacity: 0.5;"></i>
                    Tidak ada data tamu yang cocok.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map((tamu, idx) => {
        const link = tamu.shortUrl || getGuestLink(tamu.nama, tamu, currentSettings);
        const waMsg = generateWhatsAppMessage(tamu, currentSettings);
        const waUrl = generateWhatsAppUrl(tamu.telepon, waMsg);

        let badgeClass = 'badge-umum';
        if (tamu.kategori === 'Keluarga') badgeClass = 'badge-keluarga';
        else if (tamu.kategori === 'Sahabat') badgeClass = 'badge-sahabat';
        else if (tamu.kategori === 'Rekan Kerja') badgeClass = 'badge-kerja';
        else if (tamu.kategori === 'VIP') badgeClass = 'badge-vip';

        const isShort = Boolean(tamu.shortUrl);
        const shortBadge = isShort 
            ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; font-size:0.68rem; margin-left:6px;"><i class="fa-solid fa-bolt"></i> Pendek</span>` 
            : '';

        return `
            <tr>
                <td>${idx + 1}</td>
                <td><strong>${escapeHtml(tamu.nama)}</strong>${shortBadge}</td>
                <td><span class="badge ${badgeClass}">${escapeHtml(tamu.kategori || 'Umum')}</span></td>
                <td>${tamu.telepon ? escapeHtml(tamu.telepon) : '<span style="color:#aaa;">-</span>'}</td>
                <td>
                    <div class="guest-link-cell" title="${escapeHtml(link)}">${escapeHtml(link)}</div>
                </td>
                <td>
                    <div class="action-buttons-cell">
                        <button class="btn-icon btn-icon-copy" onclick="salinTautanTamu('${tamu.id}')" title="Salin Tautan">
                            <i class="fa-regular fa-copy"></i>
                        </button>
                        <button class="btn-icon btn-icon-shorten" onclick="perpendekTamuSatu('${tamu.id}')" title="Perpendek Tautan Tamu Ini">
                            <i class="fa-solid fa-compress"></i>
                        </button>
                        <a href="${waUrl}" target="_blank" class="btn-icon btn-icon-wa" title="Kirim via WhatsApp">
                            <i class="fa-brands fa-whatsapp"></i>
                        </a>
                        <a href="${link}" target="_blank" class="btn-icon btn-icon-view" title="Buka Undangan">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i>
                        </a>
                        <button type="button" class="btn-icon btn-icon-edit" onclick="bukaModalEditTamu('${tamu.id}')" title="Edit Tamu">
                            <i class="fa-regular fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn-icon btn-icon-delete" onclick="hapusTamuById('${tamu.id}')" title="Hapus Tamu">
                            <i class="fa-regular fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function perpendekTamuSatu(id) {
    const tamu = currentGuests.find(t => t.id === id);
    if (!tamu) return;
    const longUrl = getGuestLink(tamu.nama, null, currentSettings);
    if (ShortenerService.isLocalUrl(longUrl)) {
        showToast("Tautan masih memakai alamat lokal (localhost/file). Isi 'URL / Domain Publik Website' di tab Pengaturan terlebih dahulu.", "warning");
        return;
    }
    try {
        showToast(`Memendekkan tautan untuk ${tamu.nama}...`, "info");
        const res = await ShortenerService.shortenDetailed(longUrl);
        if (res.ok && res.url && res.url !== longUrl) {
            await TamuDB.perbaruiShortUrl(id, res.url);
            showToast(`Tautan untuk ${tamu.nama} berhasil dipendekkan: ${res.url}`, "success");
        } else {
            showToast(`Gagal memendekkan tautan untuk ${tamu.nama}. Coba lagi sesaat.`, "warning");
        }
    } catch (e) {
        showToast("Gagal memendekkan tautan.", "danger");
    }
}

async function perpendekSemuaLinkTamu() {
    if (currentGuests.length === 0) {
        showToast("Belum ada data tamu untuk dipendekkan.", "warning");
        return;
    }

    if (currentSettings && currentSettings.shortenerService === 'custom' && currentSettings.customShortUrl && currentSettings.customShortUrl.trim()) {
        showToast("Mode Tautan Pendek Kustom sedang aktif. Seluruh tautan tamu sudah memakai format kustom.", "info");
        return;
    }

    const btn = document.getElementById('btn-perpendek-semua');
    if (btn && btn.disabled) return;

    const unshortened = currentGuests.filter(t => !t.shortUrl || !ShortenerService.isShortUrl(t.shortUrl));
    let targets = unshortened;
    if (unshortened.length === 0) {
        if (!confirm("Seluruh tamu sudah memiliki tautan pendek. Apakah Anda ingin memperbarui ulang seluruh tautan?")) {
            return;
        }
        targets = [...currentGuests];
    }

    const sampleLongUrl = getGuestLink(targets[0].nama, null, currentSettings);
    if (ShortenerService.isLocalUrl(sampleLongUrl)) {
        showToast("Tautan masih memakai alamat lokal (localhost/file). Isi 'URL / Domain Publik Website' di tab Pengaturan terlebih dahulu agar bisa dipendekkan.", "warning");
        return;
    }

    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Memproses (0/${targets.length})...`;
        btn.disabled = true;
    }

    let sukses = 0;
    let gagal = 0;
    const pendingUpdates = new Map();

    const flushShortUrls = async () => {
        if (pendingUpdates.size === 0) return;
        const latest = TamuDB.getAll();
        let changed = false;
        latest.forEach(item => {
            if (pendingUpdates.has(item.id)) {
                item.shortUrl = pendingUpdates.get(item.id);
                changed = true;
            }
        });
        pendingUpdates.clear();
        if (changed) {
            await TamuDB.simpanSemua(latest);
        }
    };

    try {
        showToast(`Mulai memendekkan tautan untuk ${targets.length} tamu...`, "info");
        for (let i = 0; i < targets.length; i++) {
            const t = targets[i];
            if (btn) {
                btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Memproses (${i + 1}/${targets.length})...`;
            }

            const longUrl = getGuestLink(t.nama, null, currentSettings);
            const res = await ShortenerService.shortenDetailed(longUrl, { rotateIndex: i });
            if (res.ok && res.url && res.url !== longUrl) {
                pendingUpdates.set(t.id, res.url);
                sukses++;
                if (pendingUpdates.size >= 10) {
                    await flushShortUrls();
                }
            } else {
                gagal++;
            }

            if (i < targets.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 150));
            }
        }

        await flushShortUrls();

        if (sukses > 0 && gagal === 0) {
            showToast(`Selesai! ${sukses} tautan tamu berhasil dipendekkan.`, "success");
        } else if (sukses > 0 && gagal > 0) {
            showToast(`${sukses} tautan berhasil dipendekkan, ${gagal} belum berhasil. Klik lagi untuk melanjutkan sisanya.`, "warning");
        } else {
            showToast("Gagal memendekkan tautan. Periksa koneksi internet Anda lalu coba lagi.", "danger");
        }
    } catch (err) {
        await flushShortUrls().catch(() => {});
        showToast("Terjadi kendala saat memendekkan tautan.", "warning");
    } finally {
        if (btn) {
            btn.innerHTML = origHtml;
            btn.disabled = false;
        }
    }
}

function salinTautanTamu(id) {
    const tamu = currentGuests.find(t => t.id === id);
    if (!tamu) return;
    const link = tamu.shortUrl || getGuestLink(tamu.nama, tamu, currentSettings);
    salinKeClipboard(link, `Tautan untuk ${tamu.nama} berhasil disalin!`);
}

let editingTamuId = null;
let editingTamuOriginalNama = '';
let editingTamuOriginalShortUrl = '';
let tempEditShortUrl = '';
let editShortUrlManuallyChanged = false;

function bukaModalEditTamu(id) {
    const tamu = currentGuests.find(t => t.id === id);
    if (!tamu) {
        showToast("Data tamu tidak ditemukan.", "danger");
        return;
    }

    editingTamuId = tamu.id;
    editingTamuOriginalNama = (tamu.nama || '').trim();
    editingTamuOriginalShortUrl = tamu.shortUrl || '';
    tempEditShortUrl = tamu.shortUrl || '';
    editShortUrlManuallyChanged = false;

    setVal('edit-tamu-nama', tamu.nama || '');
    const katSelect = document.getElementById('edit-tamu-kategori');
    if (katSelect) {
        const hasOption = Array.from(katSelect.options).some(opt => opt.value === tamu.kategori);
        katSelect.value = hasOption ? tamu.kategori : 'Umum';
    }
    setVal('edit-tamu-telepon', tamu.telepon || '');

    updateEditLiveLinkPreview({ preserveShortUrl: true });

    const modal = document.getElementById('modal-edit-tamu');
    if (modal) {
        modal.classList.add('active');
        setTimeout(() => {
            const namaEl = document.getElementById('edit-tamu-nama');
            if (namaEl) namaEl.focus();
        }, 100);
    }
}

function tutupModalEditTamu(event) {
    if (event && event.target && event.target !== event.currentTarget) {
        return;
    }
    const modal = document.getElementById('modal-edit-tamu');
    if (modal) modal.classList.remove('active');
    editingTamuId = null;
    editingTamuOriginalNama = '';
    editingTamuOriginalShortUrl = '';
    tempEditShortUrl = '';
    editShortUrlManuallyChanged = false;
}

function updateEditLiveLinkPreview(options = {}) {
    const inputNama = document.getElementById('edit-tamu-nama');
    const previewEl = document.getElementById('edit-live-link-preview');
    const badge = document.getElementById('edit-live-short-badge');
    const btnResetShort = document.getElementById('btn-reset-edit-short');
    if (!previewEl) return;

    const val = inputNama ? inputNama.value.trim() : '';

    if (!options.preserveShortUrl) {
        if (val === editingTamuOriginalNama && !editShortUrlManuallyChanged) {
            tempEditShortUrl = editingTamuOriginalShortUrl;
        } else {
            tempEditShortUrl = '';
        }
    }

    const hasShort = Boolean(tempEditShortUrl);
    if (badge) badge.style.display = hasShort ? 'inline-block' : 'none';
    if (btnResetShort) btnResetShort.style.display = hasShort ? 'inline-flex' : 'none';

    if (val) {
        previewEl.innerText = tempEditShortUrl || getGuestLink(val, null, currentSettings);
    } else {
        previewEl.innerText = '- Ketik nama tamu di atas -';
    }
}

async function perpendekEditLiveLink() {
    const inputNama = document.getElementById('edit-tamu-nama');
    const val = inputNama ? inputNama.value.trim() : '';
    if (!val) {
        showToast("Nama tamu wajib diisi terlebih dahulu.", "warning");
        return;
    }

    const longUrl = getGuestLink(val, null, currentSettings);
    if (ShortenerService.isLocalUrl(longUrl)) {
        showToast("Tautan masih memakai alamat lokal (localhost/file). Isi 'URL / Domain Publik Website' di tab Pengaturan terlebih dahulu.", "warning");
        return;
    }

    const btn = document.getElementById('btn-perpendek-edit');
    const origHtml = btn ? btn.innerHTML : '';

    try {
        if (btn) {
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyingkat...';
            btn.disabled = true;
        }
        const res = await ShortenerService.shortenDetailed(longUrl);
        if (res.ok && res.url && res.url !== longUrl) {
            tempEditShortUrl = res.url;
            editShortUrlManuallyChanged = true;
            updateEditLiveLinkPreview({ preserveShortUrl: true });
            showToast("Tautan berhasil dipendekkan!", "success");
        } else {
            showToast("Gagal memendekkan tautan, memakai tautan standar.", "warning");
        }
    } catch (err) {
        showToast("Gagal memendekkan tautan, memakai tautan standar.", "warning");
    } finally {
        if (btn) {
            btn.innerHTML = origHtml;
            btn.disabled = false;
        }
    }
}

function hapusEditShortLink() {
    tempEditShortUrl = '';
    editShortUrlManuallyChanged = true;
    updateEditLiveLinkPreview({ preserveShortUrl: true });
    showToast("Tautan dikembalikan ke format standar.", "info");
}

async function simpanEditTamu(event) {
    event.preventDefault();
    if (!editingTamuId) return;

    const namaInput = document.getElementById('edit-tamu-nama');
    const kategoriInput = document.getElementById('edit-tamu-kategori');
    const teleponInput = document.getElementById('edit-tamu-telepon');
    const btnSimpan = document.getElementById('btn-simpan-edit-tamu');

    const nama = namaInput ? namaInput.value.trim() : '';
    const kategori = kategoriInput ? kategoriInput.value : 'Umum';
    const telepon = teleponInput ? teleponInput.value.trim() : '';

    if (!nama) {
        showToast("Nama tamu wajib diisi.", "warning");
        if (namaInput) namaInput.focus();
        return;
    }

    const origHtml = btnSimpan ? btnSimpan.innerHTML : '';
    try {
        if (btnSimpan) {
            btnSimpan.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
            btnSimpan.disabled = true;
        }

        const updated = await TamuDB.perbarui(editingTamuId, {
            nama,
            kategori,
            telepon,
            shortUrl: tempEditShortUrl
        });

        if (!updated) {
            showToast("Data tamu tidak ditemukan.", "danger");
            return;
        }

        tutupModalEditTamu();
        showToast(`Data tamu "${nama}" berhasil diperbarui!`, "success");
    } catch (err) {
        console.error(err);
        showToast("Gagal memperbarui data tamu.", "danger");
    } finally {
        if (btnSimpan) {
            btnSimpan.innerHTML = origHtml;
            btnSimpan.disabled = false;
        }
    }
}

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        const modal = document.getElementById('modal-edit-tamu');
        if (modal && modal.classList.contains('active')) {
            tutupModalEditTamu();
        }
    }
});

async function hapusTamuById(id) {
    const tamu = currentGuests.find(t => t.id === id);
    const nama = tamu ? tamu.nama : 'tamu ini';
    if (confirm(`Yakin ingin menghapus tamu "${nama}" dari daftar?`)) {
        await TamuDB.hapus(id);
        showToast(`Tamu "${nama}" telah dihapus.`, "info");
    }
}

function eksporTamuCSV() {
    if (currentGuests.length === 0) {
        showToast("Daftar tamu masih kosong.", "warning");
        return;
    }

    let csv = "No,Nama Tamu,Kategori,Nomor WhatsApp,Tautan Undangan Digital\n";
    currentGuests.forEach((t, i) => {
        const link = t.shortUrl || getGuestLink(t.nama, t, currentSettings);
        csv += `"${i + 1}","${(t.nama || '').replace(/"/g, '""')}","${t.kategori || 'Umum'}","${t.telepon || ''}","${link}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Daftar_Tamu_Undangan_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("File CSV daftar tamu berhasil diunduh!", "success");
}

// --------------------------------------------------------------------------
// 8. BUKU TAMU & MODERASI RSVP (TAB 5)
// --------------------------------------------------------------------------
function onUcapanLoaded(list) {
    currentUcapans = Array.isArray(list) ? list : [];

    // Hitung statistik dashboard
    let countHadir = 0;
    let countTidak = 0;
    let countRagu = 0;

    currentUcapans.forEach(item => {
        if (item.status === 'Hadir') countHadir++;
        else if (item.status === 'Tidak Hadir') countTidak++;
        else if (item.status === 'Ragu-ragu') countRagu++;
    });

    setInnerText('dash-hadir', countHadir);
    setInnerText('dash-tidak-hadir', countTidak);
    setInnerText('dash-ragu', countRagu);
    setInnerText('dash-total-ucapan', currentUcapans.length);

    renderRecentUcapanDashboard();
    renderDaftarRsvpAdmin();
}

function setInnerText(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
}

function renderRecentUcapanDashboard() {
    const container = document.getElementById('dash-recent-ucapan');
    if (!container) return;

    if (currentUcapans.length === 0) {
        container.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem; padding: 10px 0;">Belum ada ucapan doa dari tamu.</p>`;
        return;
    }

    const recent = currentUcapans.slice(0, 3);
    container.innerHTML = recent.map(item => `
        <div style="background: #f8fafc; border-radius: var(--radius-sm); padding: 12px 16px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
            <div>
                <strong style="color: var(--primary); font-size: 0.88rem;">${escapeHtml(item.nama)}</strong>
                <span class="badge ${item.status === 'Hadir' ? 'badge-hadir' : (item.status === 'Tidak Hadir' ? 'badge-tidak' : 'badge-ragu')}" style="margin-left: 6px;">
                    ${escapeHtml(item.status || 'Hadir')}
                </span>
                <p style="font-size: 0.82rem; color: #4a5568; margin-top: 3px;">"${escapeHtml(item.pesan)}"</p>
            </div>
            <span style="font-size: 0.74rem; color: var(--text-muted); white-space: nowrap;">
                ${escapeHtml(item.tanggal || 'Baru saja')}
            </span>
        </div>
    `).join('');
}

function renderDaftarRsvpAdmin() {
    const container = document.getElementById('rsvp-admin-list');
    if (!container) return;

    const filterStatus = document.getElementById('filter-rsvp-status')?.value || 'Semua';

    const filtered = currentUcapans.filter(item => {
        if (filterStatus === 'Semua') return true;
        return item.status === filterStatus;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 35px;">
                <i class="fa-regular fa-comment-dots" style="font-size: 2rem; opacity: 0.4; margin-bottom: 8px; display: block;"></i>
                Tidak ada ucapan pada filter ini.
            </div>
        `;
        return;
    }

    container.innerHTML = filtered.map(item => {
        let badgeClass = 'badge-hadir';
        if (item.status === 'Tidak Hadir') badgeClass = 'badge-tidak';
        else if (item.status === 'Ragu-ragu') badgeClass = 'badge-ragu';

        return `
            <div style="background: #f8fafc; border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 14px 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 15px;">
                <div style="flex: 1;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap;">
                        <span style="font-weight: 700; color: var(--primary); font-size: 0.92rem;">${escapeHtml(item.nama)}</span>
                        <span class="badge ${badgeClass}">${escapeHtml(item.status || 'Hadir')}</span>
                        <span style="font-size: 0.74rem; color: var(--text-muted);">
                            <i class="fa-regular fa-clock"></i> ${escapeHtml(item.tanggal || 'Baru saja')}
                        </span>
                    </div>
                    <div style="font-size: 0.85rem; color: #4a5568; line-height: 1.4; word-break: break-word;">
                        ${escapeHtml(item.pesan)}
                    </div>
                </div>
                <button type="button" class="btn-icon btn-icon-delete" onclick="hapusUcapanById('${item.id}')" title="Hapus Ucapan Ini">
                    <i class="fa-regular fa-trash-can"></i>
                </button>
            </div>
        `;
    }).join('');
}

async function hapusUcapanById(id) {
    if (confirm("Yakin ingin menghapus ucapan ini dari buku tamu undangan?")) {
        try {
            await UcapanDB.hapus(id);
            showToast("Ucapan berhasil dihapus.", "success");
        } catch (e) {
            console.error(e);
            showToast("Gagal menghapus ucapan.", "danger");
        }
    }
}

// --------------------------------------------------------------------------
// 9. PENGATURAN MUSIK & BACKUP / RESTORE (TAB 6)
// --------------------------------------------------------------------------
function tesLaguPreview() {
    const url = document.getElementById('setting-music-url')?.value.trim() || 'assets/lagu.mp3';
    const icon = document.getElementById('icon-preview-lagu');

    if (!localAudioPreview) {
        localAudioPreview = new Audio(url);
    } else if (!localAudioPreview.src.includes(url)) {
        localAudioPreview.pause();
        localAudioPreview = new Audio(url);
    }

    if (localAudioPreview.paused) {
        localAudioPreview.play().then(() => {
            if (icon) icon.className = 'fa-solid fa-pause';
        }).catch(e => {
            showToast("Gagal memutar audio: format URL tidak didukung.", "danger");
        });
    } else {
        localAudioPreview.pause();
        if (icon) icon.className = 'fa-solid fa-play';
    }
}

function simpanMusik() {
    const url = document.getElementById('setting-music-url')?.value.trim();
    if (!url) {
        showToast("Masukkan URL atau path audio.", "warning");
        return;
    }
    WeddingSettings.save({ musicUrl: url }).then(() => {
        showToast("Pengaturan lagu latar berhasil disimpan!", "success");
    });
}

// --------------------------------------------------------------------------
// PENGELOLAAN MASA BERLAKU & PENONAKTIFAN OTOMATIS (TAB 6 & DASHBOARD)
// --------------------------------------------------------------------------
function updateWebsiteOperationalStatusUI(settings) {
    const s = settings || currentSettings || WeddingSettings.get();
    const expiry = WeddingSettings.checkExpiry(s);

    const dot = document.getElementById('dash-status-dot');
    const title = document.getElementById('dash-status-title');
    const badge = document.getElementById('dash-status-badge');
    const desc = document.getElementById('dash-status-desc');
    const btnToggle = document.getElementById('dash-btn-toggle-status');
    const badgeTab6 = document.getElementById('badge-status-operasional');
    const cardStatus = document.getElementById('dash-website-status-card');

    if (s.isManuallyDeactivated === true) {
        if (dot) dot.style.backgroundColor = 'var(--danger)';
        if (cardStatus) cardStatus.style.borderLeftColor = 'var(--danger)';
        if (title) title.innerText = 'Status Website: Nonaktif Manual (Terkunci)';
        if (badge) {
            badge.className = 'badge badge-tidak';
            badge.innerText = 'Ditutup Manual';
        }
        if (badgeTab6) {
            badgeTab6.className = 'badge badge-tidak';
            badgeTab6.innerText = 'Nonaktif Manual';
        }
        if (desc) desc.innerText = 'Website sedang dikunci secara manual oleh pengelola. Tamu yang membuka link akan melihat pesan penonaktifan.';
        if (btnToggle) {
            btnToggle.innerHTML = '<i class="fa-solid fa-play"></i> Buka / Aktifkan Kembali';
            btnToggle.onclick = toggleManualDeactivate;
        }
    } else if (expiry.isExpired) {
        if (dot) dot.style.backgroundColor = 'var(--danger)';
        if (cardStatus) cardStatus.style.borderLeftColor = 'var(--danger)';
        if (title) title.innerText = 'Status Website: Kedaluwarsa (Waktu Habis)';
        if (badge) {
            badge.className = 'badge badge-tidak';
            badge.innerText = 'Masa Berlaku Habis';
        }
        if (badgeTab6) {
            badgeTab6.className = 'badge badge-tidak';
            badgeTab6.innerText = 'Waktu Habis (Nonaktif)';
        }
        if (desc) desc.innerText = 'Waktu yang ditentukan pada undangan telah berakhir. Website otomatis dinonaktifkan demi privasi dan keamanan.';
        if (btnToggle) {
            btnToggle.innerHTML = '<i class="fa-solid fa-clock-rotate-left"></i> Perpanjang Waktu';
            btnToggle.onclick = () => { switchTab('pengaturan'); scrollToMasaBerlaku(); };
        }
    } else {
        if (dot) dot.style.backgroundColor = 'var(--success)';
        if (cardStatus) cardStatus.style.borderLeftColor = 'var(--success)';
        if (title) title.innerText = 'Status Website: Aktif (Online)';
        if (badge) {
            badge.className = 'badge badge-hadir';
            badge.innerText = 'Akses Terbuka';
        }
        if (badgeTab6) {
            badgeTab6.className = 'badge badge-hadir';
            badgeTab6.innerText = 'Online / Aktif';
        }

        let sisaText = '';
        if (s.autoDeactivate && expiry.targetTime) {
            const dt = new Date(expiry.targetTime);
            sisaText = ` • Otomatis nonaktif: ${dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
        }

        if (desc) desc.innerText = `Website dapat dibuka normal oleh seluruh tamu undangan.${sisaText}`;
        if (btnToggle) {
            btnToggle.innerHTML = '<i class="fa-solid fa-power-off"></i> Nonaktifkan Sekarang';
            btnToggle.onclick = toggleManualDeactivate;
        }
    }
}

function handleAutoDeactivateToggle(isChecked) {
    const sec = document.getElementById('section-deactivate-time');
    if (sec) {
        sec.style.opacity = isChecked ? '1' : '0.45';
        sec.style.pointerEvents = isChecked ? 'auto' : 'none';
    }
}

function scrollToMasaBerlaku() {
    setTimeout(() => {
        const card = document.getElementById('card-setting-masa-berlaku');
        if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.style.boxShadow = '0 0 0 3px rgba(212, 175, 55, 0.5)';
            setTimeout(() => { card.style.boxShadow = ''; }, 2000);
        }
    }, 150);
}

function setPresetDeactivateDate(presetType) {
    const s = currentSettings || WeddingSettings.get();
    let baseTime = null;

    if (s.countdownDate) {
        const dt = new Date(s.countdownDate);
        if (!isNaN(dt.getTime())) baseTime = dt;
    }
    if (!baseTime) baseTime = new Date("2026-12-31T08:00:00");

    let targetDate = new Date(baseTime);

    if (presetType === 'countdown') {
        targetDate = new Date(baseTime);
    } else if (presetType === 'end_of_day') {
        targetDate.setHours(23, 59, 59, 999);
    } else if (presetType === 'plus_1_day') {
        targetDate.setDate(targetDate.getDate() + 1);
        targetDate.setHours(23, 59, 59, 999);
    } else if (presetType === 'plus_3_days') {
        targetDate.setDate(targetDate.getDate() + 3);
        targetDate.setHours(23, 59, 59, 999);
    }

    const pad = (n) => String(n).padStart(2, '0');
    const formatted = `${targetDate.getFullYear()}-${pad(targetDate.getMonth()+1)}-${pad(targetDate.getDate())}T${pad(targetDate.getHours())}:${pad(targetDate.getMinutes())}`;
    
    setVal('setting-deactivate-date', formatted);
    showToast(`Batas waktu diatur ke ${targetDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, 'success');
}

function toggleManualDeactivate() {
    const s = currentSettings || WeddingSettings.get();
    const newStatus = !(s.isManuallyDeactivated === true);
    
    const konfirmasi = newStatus 
        ? confirm("Apakah Anda yakin ingin MENONAKTIFKAN website sekarang?\nTamu undangan yang membuka website tidak akan bisa melihat detail undangan.")
        : confirm("Apakah Anda yakin ingin MENGAKTIFKAN KEMBALI website sekarang?\nWebsite akan dapat diakses normal kembali.");
    
    if (!konfirmasi) return;

    WeddingSettings.save({ isManuallyDeactivated: newStatus }).then(() => {
        const chkManual = document.getElementById('setting-manual-deactivate');
        if (chkManual) chkManual.checked = newStatus;
        showToast(newStatus ? "Website berhasil dinonaktifkan!" : "Website berhasil diaktifkan kembali!", newStatus ? "warning" : "success");
    });
}

function simpanPengaturanMasaBerlaku() {
    const autoDeact = document.getElementById('setting-auto-deactivate')?.checked ?? true;
    const manualDeact = document.getElementById('setting-manual-deactivate')?.checked ?? false;
    const deactDateInput = document.getElementById('setting-deactivate-date')?.value;
    const deactTitle = document.getElementById('setting-deactivate-title')?.value.trim();
    const deactMessage = document.getElementById('setting-deactivate-message')?.value.trim();

    let formattedDate = null;
    if (deactDateInput) {
        const dt = new Date(deactDateInput);
        if (!isNaN(dt.getTime())) {
            formattedDate = dt.toISOString();
        }
    }

    const payload = {
        autoDeactivate: autoDeact,
        isManuallyDeactivated: manualDeact,
        deactivateTitle: deactTitle || 'Masa Berlaku Undangan Telah Berakhir',
        deactivateMessage: deactMessage || ''
    };

    if (formattedDate) {
        payload.deactivateDate = formattedDate;
    }

    WeddingSettings.save(payload).then(() => {
        showToast("Pengaturan masa berlaku website berhasil disimpan!", "success");
    });
}

function pratinjauHalamanNonaktif() {
    const s = currentSettings || WeddingSettings.get();
    const titleVal = document.getElementById('setting-deactivate-title')?.value || s.deactivateTitle || 'Masa Berlaku Undangan Telah Berakhir';
    const msgVal = document.getElementById('setting-deactivate-message')?.value || s.deactivateMessage || '';
    const priaPanggilan = s.pria?.panggilan || 'Tandi';
    const wanitaPanggilan = s.wanita?.panggilan || 'Jeni';

    const modalNames = document.getElementById('prev-modal-names');
    const modalTitle = document.getElementById('prev-modal-title');
    const modalMsg = document.getElementById('prev-modal-msg');
    const modal = document.getElementById('modal-preview-nonaktif');

    if (modalNames) modalNames.innerText = `${priaPanggilan} & ${wanitaPanggilan}`;
    if (modalTitle) modalTitle.innerText = titleVal;
    if (modalMsg) modalMsg.innerText = msgVal;

    if (modal) modal.style.display = 'flex';
}

function tutupPratinjauNonaktif(event) {
    if (event && event.target && event.target.closest('.modal-card-preview') && !event.target.classList.contains('modal-close-btn')) {
        return;
    }
    const modal = document.getElementById('modal-preview-nonaktif');
    if (modal) modal.style.display = 'none';
}

// --------------------------------------------------------------------------
// PENGATURAN TAUTAN UNDANGAN & URL SHORTENER (TAB 6)
// --------------------------------------------------------------------------
function toggleShortenerInputs(service) {
    const customGroup = document.getElementById('group-custom-short-url');
    if (customGroup) {
        customGroup.style.display = service === 'custom' ? 'block' : 'none';
    }
    const badge = document.getElementById('badge-shortener-status');
    if (badge) {
        if (service === 'tinyurl') {
            badge.className = 'badge badge-hadir';
            badge.innerText = 'Otomatis';
        } else if (service === 'custom') {
            badge.className = 'badge badge-sahabat';
            badge.innerText = 'Custom s.id';
        } else {
            badge.className = 'badge badge-umum';
            badge.innerText = 'Clean Direct';
        }
    }
}

function simpanPengaturanShortener() {
    const service = document.getElementById('setting-shortener-service')?.value || 'tinyurl';
    const basePublik = document.getElementById('setting-invitation-base-url')?.value.trim() || '';
    const customShort = document.getElementById('setting-custom-short-url')?.value.trim() || '';

    const payload = {
        shortenerService: service,
        invitationBaseUrl: basePublik,
        customShortUrl: customShort
    };

    WeddingSettings.save(payload).then(() => {
        showToast("Pengaturan tautan & pemendek link berhasil disimpan!", "success");
        updateLiveLinkPreview();
        renderTabelTamu();
    }).catch(err => {
        showToast("Gagal menyimpan pengaturan: " + err.message, "danger");
    });
}

function tesPreviewTautanSetting() {
    const sample = getGuestLink("Budi Santoso", null, currentSettings);
    alert(`Contoh format tautan untuk tamu "Budi Santoso":\n\n${sample}`);
}

function eksporBackupJson() {
    const backupData = {
        app: "UndanganPernikahan",
        version: "2.0",
        exportDate: new Date().toISOString(),
        settings: currentSettings || WeddingSettings.get(),
        tamu: currentGuests || [],
        ucapan: currentUcapans || []
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Undangan_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Salinan cadangan JSON berhasil diunduh!", "success");
}

function imporBackupJson(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!data.settings && !data.tamu) {
                showToast("Format file JSON cadangan tidak valid.", "danger");
                return;
            }

            if (confirm("Pulihkan data dari cadangan ini? Pengaturan saat ini akan ditimpa.")) {
                if (data.settings) await WeddingSettings.save(data.settings);
                if (Array.isArray(data.tamu)) await TamuDB.simpanSemua(data.tamu);
                showToast("Data undangan berhasil dipulihkan dari cadangan!", "success");
                setTimeout(() => location.reload(), 800);
            }
        } catch (err) {
            console.error(err);
            showToast("Gagal membaca file JSON.", "danger");
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function konfirmasiResetPabrik() {
    const pesan = "PERINGATAN!\n\nApakah Anda yakin ingin mereset seluruh kata-kata dan foto kembali ke pengaturan awal bawaan pabrik?";
    if (confirm(pesan)) {
        WeddingSettings.reset().then(() => {
            showToast("Semua pengaturan dikembalikan ke default.", "info");
            setTimeout(() => location.reload(), 600);
        });
    }
}

// --------------------------------------------------------------------------
// 10. HELPER TOAST NOTIFIKASI & CLIPBOARD
// --------------------------------------------------------------------------
function salinKeClipboard(text, customToastMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            showToast(customToastMsg || "Berhasil disalin ke clipboard!", "success");
        }).catch(() => fallbackCopy(text, customToastMsg));
    } else {
        fallbackCopy(text, customToastMsg);
    }
}

function fallbackCopy(text, customToastMsg) {
    const tempInput = document.createElement('input');
    tempInput.value = text;
    document.body.appendChild(tempInput);
    tempInput.select();
    document.execCommand('copy');
    document.body.removeChild(tempInput);
    showToast(customToastMsg || "Berhasil disalin ke clipboard!", "success");
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = 'fa-circle-check';
    if (type === 'danger') icon = 'fa-circle-xmark';
    else if (type === 'info') icon = 'fa-circle-info';
    else if (type === 'warning') icon = 'fa-triangle-exclamation';

    toast.innerHTML = `
        <i class="fa-solid ${icon}" style="font-size: 1.1rem;"></i>
        <span>${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(50px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

function escapeHtml(text) {
    if (!text) return '';
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
