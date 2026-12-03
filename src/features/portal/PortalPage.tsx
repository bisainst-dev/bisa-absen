import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { useAuthStore } from '../../stores/useAuthStore';
import { useProfilStore } from '../../stores/useProfilStore';
import { DEMO_TENANT, DEMO_USERS } from '../../services/auth/authService';
import { guruRepo, type GuruData } from '../guru/guruRepository';
import { akunRepo, type AkunSekolahData } from './akunRepository';
import { mapelRepo, type MapelData } from '../mapel/mapelRepository';
import { kelasRepo } from '../siswa/kelasRepository';
import { type KelasData } from '../siswa/kelasSchema';
import { siswaRepo } from '../siswa/siswaRepository';
import { type SiswaData } from '../siswa/siswaSchema';
import { absensiRepo } from '../absensi/absensiRepository';
import { type AbsensiData, type EntriAbsensi } from '../absensi/absensiSchema';
import { jurnalRepo } from '../jurnal/jurnalRepository';
import { type JurnalData } from '../jurnal/jurnalSchema';
import { syncEngine } from '../../services/sync/syncEngine';
import {
  Building,
  Users,
  UserCheck,
  CreditCard,
  QrCode,
  ShieldCheck,
  GraduationCap,
  Download,
  Upload,
  CheckCircle2,
  ChevronRight,
  Award,
  BookOpen,
  Plus,
  Trash2,
  X,
  FileSpreadsheet,
  LogIn,
  KeyRound,
  Database,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
  Sparkles,
  Server,
  Image as ImageIcon,
  Edit2,
  Search,
  School,
  Eye,
  EyeOff,
  UserPlus,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { genericRepo } from '../../db/dexie';

const DATABASE_SQL_SCHEMA = `-- ==============================================================================
-- DATABASE SCHEMA UNTUK AAPANEL (MYSQL / MARIADB)
-- Import file ini lewat phpMyAdmin atau menu Database di aaPanel
-- ==============================================================================

CREATE DATABASE IF NOT EXISTS \`bisa_absen\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`bisa_absen\`;

-- Tabel Records: Penyimpanan terpusat seluruh data absensi, jadwal, siswa, dll
CREATE TABLE IF NOT EXISTS \`records\` (
  \`id\` VARCHAR(255) NOT NULL,
  \`tenant_id\` VARCHAR(255) NULL DEFAULT 'tenant-demo-smpn2',
  \`user_id\` VARCHAR(255) NULL DEFAULT 'usr-guru-budi',
  \`kind\` VARCHAR(100) NOT NULL,
  \`data\` LONGTEXT NOT NULL,
  \`updated_at\` BIGINT NOT NULL,
  \`deleted\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  INDEX \`idx_records_kind_del\` (\`kind\`, \`deleted\`),
  INDEX \`idx_records_tenant\` (\`tenant_id\`),
  INDEX \`idx_records_user\` (\`user_id\`),
  INDEX \`idx_records_updated\` (\`updated_at\` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabel Tenants (Sekolah / Lembaga)
CREATE TABLE IF NOT EXISTS \`tenants\` (
  \`id\` VARCHAR(255) NOT NULL,
  \`nama_sekolah\` VARCHAR(255) NOT NULL,
  \`npsn\` VARCHAR(50) NULL,
  \`jenjang\` VARCHAR(50) DEFAULT 'SMP',
  \`alamat\` TEXT NULL,
  \`tier\` VARCHAR(50) NOT NULL DEFAULT 'school_starter',
  \`kuota_guru\` INT NOT NULL DEFAULT 50,
  \`kuota_siswa\` INT NOT NULL DEFAULT 1000,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`;

export const PortalPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, tenant, impersonateUser } = useAuthStore();
  const { profil, saveProfil } = useProfilStore();
  const currentTenant = tenant || DEMO_TENANT;
  const currentRole = user?.peran || 'kepsek';

  const isKepsek = currentRole === 'kepsek';
  const isOperator = currentRole === 'operator';
  const isSuperAdmin = currentRole === 'superadmin';

  const handleImpersonateGuru = (guru: GuruData) => {
    const userProfile = {
      id: `usr_${guru.id}`,
      email: guru.email,
      namaLengkap: guru.nama,
      namaPanggilan: guru.nama.split(' ')[0],
      peran: 'guru' as const,
      tenantId: currentTenant.id,
      sekolahNama: kopSekolah || currentTenant.namaSekolah,
      telepon: guru.telepon,
    };
    saveProfil({
      namaGuru: guru.nama,
      namaPanggilan: guru.nama.split(' ')[0],
      sekolah: kopSekolah || currentTenant.namaSekolah,
      nip: guru.nip,
      mapel: guru.mapel ? [guru.mapel] : undefined,
      kelasDiampu: guru.kelas ? guru.kelas.split(',').map((k) => k.trim()) : undefined,
      isOnboarded: true,
    });
    impersonateUser(userProfile);
    navigate('/', { replace: true });
  };

  const handleImpersonateRole = (role: 'guru' | 'kepsek' | 'operator') => {
    const target = DEMO_USERS[role];
    saveProfil({
      namaGuru: target.namaLengkap,
      namaPanggilan: target.namaPanggilan,
      sekolah: kopSekolah || currentTenant.namaSekolah,
      nip: target.peran === 'guru' ? '198503152010011012' : undefined,
      isOnboarded: true,
    });
    impersonateUser(target);
    if (role === 'guru') {
      navigate('/', { replace: true });
    } else {
      navigate('/portal', { replace: true });
    }
  };

  const [activeTab, setActiveTab] = useState<'kepsek' | 'operator' | 'billing' | 'database'>(
    isKepsek ? 'kepsek' : 'operator'
  );

  // Operator tidak boleh membuka billing atau database
  const effectiveTab = isKepsek
    ? 'kepsek'
    : (activeTab === 'billing' || activeTab === 'database') && !isSuperAdmin
    ? 'operator'
    : activeTab;

  // State Konfigurasi Database Server (MySQL / aaPanel)
  const [dbTesting, setDbTesting] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<{
    status: string;
    server?: string;
    database?: string;
    mysqlConnected?: boolean;
    error?: string;
  } | null>(null);
  const [dbCopied, setDbCopied] = useState(false);
  const [dbMigrating, setDbMigrating] = useState(false);
  const [dbMigrateResult, setDbMigrateResult] = useState<string | null>(null);

  // State Simulasi Modal Pembayaran QRIS (Superadmin)
  const [showPaymentModal, setShowPaymentModal] = useState<string | null>(null);

  // State Data Guru
  const [guruList, setGuruList] = useState<GuruData[]>([]);
  const [showAddGuruModal, setShowAddGuruModal] = useState(false);
  const [showGuruListModal, setShowGuruListModal] = useState(false);

  // Form Tambah Guru
  const [formNama, setFormNama] = useState('');
  const [formNip, setFormNip] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formMapel, setFormMapel] = useState('');
  const [formKelas, setFormKelas] = useState('');
  const [formTelepon, setFormTelepon] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // State Modal & Form Edit Guru
  const [showEditGuruModal, setShowEditGuruModal] = useState(false);
  const [editingGuru, setEditingGuru] = useState<GuruData | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editNip, setEditNip] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editMapel, setEditMapel] = useState('');
  const [editKelas, setEditKelas] = useState('');
  const [editTelepon, setEditTelepon] = useState('');
  const [editStatus, setEditStatus] = useState<'Aktif' | 'Cuti' | 'Nonaktif'>('Aktif');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);

  // State Modal Kop Sekolah & Pengesahan
  const [showKopModal, setShowKopModal] = useState(false);
  const [kopSekolah, setKopSekolah] = useState('');
  const [kopKepsek, setKopKepsek] = useState('');
  const [kopNipKepsek, setKopNipKepsek] = useState('');
  const [kopTP, setKopTP] = useState('');
  const [kopSemester, setKopSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [kopTampilkanKredit, setKopTampilkanKredit] = useState(true);
  const [kopLogo, setKopLogo] = useState('');
  const [kopSuccess, setKopSuccess] = useState<string | null>(null);

  // State Master Data Mata Pelajaran
  const [mapelList, setMapelList] = useState<MapelData[]>([]);
  const [showAddMapelModal, setShowAddMapelModal] = useState(false);
  const [showMapelListModal, setShowMapelListModal] = useState(false);
  const [showEditMapelModal, setShowEditMapelModal] = useState(false);
  const [editingMapel, setEditingMapel] = useState<MapelData | null>(null);

  // Form Tambah Mapel
  const [mapelNama, setMapelNama] = useState('');
  const [mapelKode, setMapelKode] = useState('');
  const [mapelKelompok, setMapelKelompok] = useState<'Umum' | 'Peminatan' | 'Muatan Lokal' | 'Ekstrakurikuler'>('Umum');
  const [mapelError, setMapelError] = useState<string | null>(null);
  const [mapelSuccess, setMapelSuccess] = useState<string | null>(null);

  // Form Edit Mapel
  const [editMapelNama, setEditMapelNama] = useState('');
  const [editMapelKode, setEditMapelKode] = useState('');
  const [editMapelKelompok, setEditMapelKelompok] = useState<'Umum' | 'Peminatan' | 'Muatan Lokal' | 'Ekstrakurikuler'>('Umum');
  const [editMapelError, setEditMapelError] = useState<string | null>(null);
  const [editMapelSuccess, setEditMapelSuccess] = useState<string | null>(null);

  // State Master Data Kelas & Rombel
  const [showKelasListModal, setShowKelasListModal] = useState(false);
  const [showAddKelasModal, setShowAddKelasModal] = useState(false);
  const [showEditKelasModal, setShowEditKelasModal] = useState(false);
  const [editingKelas, setEditingKelas] = useState<KelasData | null>(null);

  // Form Tambah Kelas
  const [tambahKelasLabel, setTambahKelasLabel] = useState('');
  const [tambahKelasTingkat, setTambahKelasTingkat] = useState('');
  const [tambahKelasRombel, setTambahKelasRombel] = useState('');
  const [tambahKelasKeterangan, setTambahKelasKeterangan] = useState('');
  const [tambahKelasError, setTambahKelasError] = useState<string | null>(null);
  const [tambahKelasSuccess, setTambahKelasSuccess] = useState<string | null>(null);

  // Form Edit Kelas
  const [editKelasLabel, setEditKelasLabel] = useState('');
  const [editKelasTingkat, setEditKelasTingkat] = useState('');
  const [editKelasRombel, setEditKelasRombel] = useState('');
  const [editKelasKeterangan, setEditKelasKeterangan] = useState('');
  const [editKelasError, setEditKelasError] = useState<string | null>(null);
  const [editKelasSuccess, setEditKelasSuccess] = useState<string | null>(null);

  // State Akun Kepala Sekolah
  const [akunList, setAkunList] = useState<AkunSekolahData[]>([]);
  const [showAddKepsekModal, setShowAddKepsekModal] = useState(false);
  const [showEditKepsekModal, setShowEditKepsekModal] = useState(false);
  const [editingKepsek, setEditingKepsek] = useState<AkunSekolahData | null>(null);

  // Form Tambah Akun Kepala Sekolah
  const [kepsekNama, setKepsekNama] = useState('');
  const [kepsekPanggilan, setKepsekPanggilan] = useState('');
  const [kepsekNip, setKepsekNip] = useState('');
  const [kepsekEmail, setKepsekEmail] = useState('');
  const [kepsekPassword, setKepsekPassword] = useState('');
  const [kepsekShowPass, setKepsekShowPass] = useState(false);
  const [kepsekTelepon, setKepsekTelepon] = useState('');
  const [kepsekSyncKop, setKepsekSyncKop] = useState(true);
  const [kepsekFormError, setKepsekFormError] = useState<string | null>(null);
  const [kepsekFormSuccess, setKepsekFormSuccess] = useState<string | null>(null);

  // Form Edit Akun Kepala Sekolah
  const [editKepsekNama, setEditKepsekNama] = useState('');
  const [editKepsekPanggilan, setEditKepsekPanggilan] = useState('');
  const [editKepsekNip, setEditKepsekNip] = useState('');
  const [editKepsekEmail, setEditKepsekEmail] = useState('');
  const [editKepsekPassword, setEditKepsekPassword] = useState('');
  const [editKepsekShowPass, setEditKepsekShowPass] = useState(false);
  const [editKepsekTelepon, setEditKepsekTelepon] = useState('');
  const [editKepsekStatus, setEditKepsekStatus] = useState<'Aktif' | 'Nonaktif'>('Aktif');
  const [editKepsekSyncKop, setEditKepsekSyncKop] = useState(false);
  const [editKepsekError, setEditKepsekError] = useState<string | null>(null);
  const [editKepsekSuccess, setEditKepsekSuccess] = useState<string | null>(null);

  // Handler upload logo sekolah
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Mohon pilih berkas gambar (PNG, JPG, WebP, SVG)');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Ukuran berkas logo maksimal 2MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setKopLogo(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setKopLogo('');
  };

  // Muat data guru dari repository
  const loadGuru = async () => {
    try {
      const list = await guruRepo.getAll();
      setGuruList(list);
    } catch (err) {
      console.error('Gagal memuat data guru:', err);
    }
  };

  // Muat data akun kepala sekolah dari repository
  const loadAkun = async () => {
    try {
      const list = await akunRepo.getByPeran('kepsek');
      setAkunList(list);
    } catch (err) {
      console.error('Gagal memuat data akun kepala sekolah:', err);
    }
  };

  // Muat data mata pelajaran dari repository
  const loadMapel = async () => {
    try {
      const list = await mapelRepo.getAll();
      setMapelList(list);
    } catch (err) {
      console.error('Gagal memuat data mapel:', err);
    }
  };

  // Muat data akademik real dari database (kelas, siswa, absensi, jurnal)
  const [kelasList, setKelasList] = useState<KelasData[]>([]);
  const [siswaList, setSiswaList] = useState<SiswaData[]>([]);
  const [absensiList, setAbsensiList] = useState<AbsensiData[]>([]);
  const [jurnalList, setJurnalList] = useState<JurnalData[]>([]);

  const loadAcademicData = async () => {
    try {
      const [k, s, a, j] = await Promise.all([
        kelasRepo.getAll(),
        siswaRepo.getAll(),
        absensiRepo.getAll(),
        jurnalRepo.getAll(),
      ]);
      setKelasList(k);
      setSiswaList(s);
      setAbsensiList(a);
      setJurnalList(j);
    } catch (err) {
      console.error('Gagal memuat data akademik real:', err);
    }
  };

  useEffect(() => {
    loadGuru();
    loadAkun();
    loadMapel();
    loadAcademicData();

    // Sinkronisasi otomatis real-time saat guru mengisi absen atau jurnal
    const unsub = syncEngine.subscribe((state) => {
      if (state === 'synced' || state === 'idle') {
        loadGuru();
        loadAkun();
        loadMapel();
        loadAcademicData();
      }
    });
    return unsub;
  }, []);

  // Sinkronisasi data kop sekolah dari profil store
  useEffect(() => {
    if (profil) {
      setKopSekolah(profil.sekolah || currentTenant.namaSekolah || 'SMP Negeri 2 Tanjung');
      setKopKepsek(profil.kepalaSekolah || 'Dr. Hj. Siti Fatimah, M.Pd.');
      setKopNipKepsek(profil.nipKepsek || '197208151998032004');
      setKopTP(profil.tahunPelajaran || '2026/2027');
      setKopSemester(profil.semester || 'Ganjil');
      setKopTampilkanKredit(profil.tampilkanKredit ?? true);
      setKopLogo(profil.logoUrl || '');
    }
  }, [profil, currentTenant.namaSekolah]);

  // Helper sinkronisasi multi-select Master Kelas
  const toggleClassInString = (currentString: string, classLabel: string): string => {
    const currentList = currentString
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const index = currentList.findIndex(
      (c) => c.toLowerCase() === classLabel.toLowerCase()
    );
    if (index >= 0) {
      currentList.splice(index, 1);
    } else {
      currentList.push(classLabel);
    }
    return currentList.join(', ');
  };

  const isClassSelected = (currentString: string, classLabel: string): boolean => {
    const currentList = currentString
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);
    return currentList.includes(classLabel.toLowerCase());
  };

  const handleSimpanGuru = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNama.trim()) {
      setFormError('Nama lengkap guru wajib diisi');
      return;
    }
    if (!formEmail.trim()) {
      setFormError('Email akun guru wajib diisi');
      return;
    }
    if (!formMapel.trim()) {
      setFormError('Mata pelajaran yang diampu wajib diisi');
      return;
    }
    if (!formKelas.trim()) {
      setFormError('Kelas yang diampu wajib diisi (contoh: Kelas 7A, 8B)');
      return;
    }

    try {
      await guruRepo.create({
        nama: formNama.trim(),
        nip: formNip.trim(),
        email: formEmail.trim(),
        mapel: formMapel.trim(),
        kelas: formKelas.trim(),
        telepon: formTelepon.trim(),
        status: 'Aktif',
      });

      await loadGuru();
      setFormNama('');
      setFormNip('');
      setFormEmail('');
      setFormMapel('');
      setFormKelas('');
      setFormTelepon('');
      setFormError(null);
      setFormSuccess('Guru berhasil ditambahkan!');
      setTimeout(() => {
        setFormSuccess(null);
        setShowAddGuruModal(false);
      }, 1200);
    } catch (err) {
      console.error(err);
      setFormError('Terjadi kesalahan saat menyimpan data guru');
    }
  };

  const handleHapusGuru = async (id: string, nama: string) => {
    if (confirm(`Yakin ingin menghapus guru ${nama}?`)) {
      try {
        await guruRepo.delete(id);
        await loadGuru();
      } catch (err) {
        console.error(err);
        alert('Gagal menghapus guru');
      }
    }
  };

  const handleOpenEditGuru = (guru: GuruData) => {
    setEditingGuru(guru);
    setEditNama(guru.nama);
    setEditNip(guru.nip || '');
    setEditEmail(guru.email);
    setEditMapel(guru.mapel);
    setEditKelas(guru.kelas);
    setEditTelepon(guru.telepon || '');
    setEditStatus(guru.status || 'Aktif');
    setEditError(null);
    setEditSuccess(null);
    setShowEditGuruModal(true);
  };

  const handleSimpanEditGuru = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGuru) return;
    if (!editNama.trim()) {
      setEditError('Nama lengkap guru wajib diisi');
      return;
    }
    if (!editEmail.trim()) {
      setEditError('Email akun guru wajib diisi');
      return;
    }
    if (!editMapel.trim()) {
      setEditError('Mata pelajaran yang diampu wajib diisi');
      return;
    }
    if (!editKelas.trim()) {
      setEditError('Kelas yang diampu wajib diisi (contoh: Kelas 7A, 8B)');
      return;
    }

    try {
      await guruRepo.update(editingGuru.id, {
        nama: editNama.trim(),
        nip: editNip.trim(),
        email: editEmail.trim(),
        mapel: editMapel.trim(),
        kelas: editKelas.trim(),
        telepon: editTelepon.trim(),
        status: editStatus,
      });

      // Jika data guru yang diedit sama dengan profil guru aktif, sinkronkan profilnya
      const isCurrentGuru =
        (profil && (profil.namaGuru.toLowerCase() === editingGuru.nama.toLowerCase() || profil.namaGuru.toLowerCase() === editNama.trim().toLowerCase())) ||
        (user && (editingGuru.email.toLowerCase() === user.email.toLowerCase() || editEmail.trim().toLowerCase() === user.email.toLowerCase())) ||
        (profil?.nip && editingGuru.nip && profil.nip.replace(/\D/g, '') === editingGuru.nip.replace(/\D/g, '')) ||
        editingGuru.email === DEMO_USERS.guru.email;

      if (isCurrentGuru) {
        await saveProfil({
          namaGuru: editNama.trim(),
          namaPanggilan: editNama.split(' ')[0],
          nip: editNip.trim(),
          mapel: [editMapel.trim()],
          kelasDiampu: editKelas.split(',').map((k) => k.trim()),
        });
      }

      await loadGuru();
      setEditSuccess('Data akun guru berhasil diperbarui!');
      setTimeout(() => {
        setEditSuccess(null);
        setShowEditGuruModal(false);
        setEditingGuru(null);
      }, 1200);
    } catch (err) {
      console.error(err);
      setEditError('Terjadi kesalahan saat memperbarui data guru');
    }
  };

  // Handler CRUD Akun Kepala Sekolah
  const handleSimpanKepsek = async (e: React.FormEvent) => {
    e.preventDefault();
    setKepsekFormError(null);

    if (!kepsekNama.trim()) {
      setKepsekFormError('Nama lengkap & gelar Kepala Sekolah wajib diisi');
      return;
    }
    if (!kepsekEmail.trim()) {
      setKepsekFormError('Email login Kepala Sekolah wajib diisi');
      return;
    }
    if (!kepsekPassword || kepsekPassword.length < 4) {
      setKepsekFormError('Kata sandi wajib diisi minimal 4 karakter');
      return;
    }

    try {
      await akunRepo.create({
        namaLengkap: kepsekNama.trim(),
        namaPanggilan: kepsekPanggilan.trim() || kepsekNama.trim().split(' ')[0],
        nip: kepsekNip.trim(),
        email: kepsekEmail.trim().toLowerCase(),
        password: kepsekPassword,
        peran: 'kepsek',
        telepon: kepsekTelepon.trim(),
        status: 'Aktif',
      });

      if (kepsekSyncKop) {
        await saveProfil({
          kepalaSekolah: kepsekNama.trim(),
          nipKepsek: kepsekNip.trim(),
        });
      }

      await loadAkun();
      setKepsekFormSuccess(`Akun Kepala Sekolah "${kepsekNama.trim()}" berhasil dibuat!`);
      setKepsekNama('');
      setKepsekPanggilan('');
      setKepsekNip('');
      setKepsekEmail('');
      setKepsekPassword('');
      setKepsekTelepon('');
      setKepsekShowPass(false);

      setTimeout(() => {
        setKepsekFormSuccess(null);
        setShowAddKepsekModal(false);
      }, 1400);
    } catch (err) {
      console.error(err);
      setKepsekFormError(
        err instanceof Error ? err.message : 'Gagal membuat akun Kepala Sekolah'
      );
    }
  };

  const handleOpenEditKepsek = (akun: AkunSekolahData) => {
    setEditingKepsek(akun);
    setEditKepsekNama(akun.namaLengkap);
    setEditKepsekPanggilan(akun.namaPanggilan || '');
    setEditKepsekNip(akun.nip || '');
    setEditKepsekEmail(akun.email);
    setEditKepsekPassword('');
    setEditKepsekShowPass(false);
    setEditKepsekTelepon(akun.telepon || '');
    setEditKepsekStatus(akun.status);
    setEditKepsekSyncKop(
      profil?.kepalaSekolah?.toLowerCase() === akun.namaLengkap.toLowerCase()
    );
    setEditKepsekError(null);
    setEditKepsekSuccess(null);
    setShowEditKepsekModal(true);
  };

  const handleSimpanEditKepsek = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKepsek) return;
    setEditKepsekError(null);

    if (!editKepsekNama.trim()) {
      setEditKepsekError('Nama lengkap Kepala Sekolah wajib diisi');
      return;
    }
    if (!editKepsekEmail.trim()) {
      setEditKepsekError('Email login Kepala Sekolah wajib diisi');
      return;
    }
    if (editKepsekPassword && editKepsekPassword.length < 4) {
      setEditKepsekError('Kata sandi baru minimal 4 karakter (atau kosongkan jika tidak diubah)');
      return;
    }

    try {
      const payload: Partial<AkunSekolahData> = {
        namaLengkap: editKepsekNama.trim(),
        namaPanggilan:
          editKepsekPanggilan.trim() || editKepsekNama.trim().split(' ')[0],
        nip: editKepsekNip.trim(),
        email: editKepsekEmail.trim().toLowerCase(),
        telepon: editKepsekTelepon.trim(),
        status: editKepsekStatus,
      };
      if (editKepsekPassword.trim()) {
        payload.password = editKepsekPassword;
      }

      await akunRepo.update(editingKepsek.id, payload);

      if (editKepsekSyncKop) {
        await saveProfil({
          kepalaSekolah: editKepsekNama.trim(),
          nipKepsek: editKepsekNip.trim(),
        });
      }

      await loadAkun();
      setEditKepsekSuccess('Data akun Kepala Sekolah berhasil diperbarui!');
      setTimeout(() => {
        setEditKepsekSuccess(null);
        setShowEditKepsekModal(false);
        setEditingKepsek(null);
      }, 1200);
    } catch (err) {
      console.error(err);
      setEditKepsekError(
        err instanceof Error ? err.message : 'Gagal memperbarui akun Kepala Sekolah'
      );
    }
  };

  const handleHapusKepsek = async (id: string, nama: string) => {
    if (confirm(`Apakah Anda yakin ingin menghapus akun Kepala Sekolah "${nama}"?`)) {
      await akunRepo.delete(id);
      await loadAkun();
    }
  };

  const handleImpersonateKepsek = (akun: AkunSekolahData) => {
    const userProfile = {
      id: akun.id,
      email: akun.email,
      namaLengkap: akun.namaLengkap,
      namaPanggilan: akun.namaPanggilan || akun.namaLengkap.split(' ')[0],
      peran: 'kepsek' as const,
      tenantId: currentTenant.id,
      sekolahNama: kopSekolah || currentTenant.namaSekolah,
      telepon: akun.telepon,
    };
    impersonateUser(userProfile);
    navigate('/portal', { replace: true });
  };

  const handleSimpanKop = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveProfil({
        sekolah: kopSekolah.trim(),
        kepalaSekolah: kopKepsek.trim(),
        nipKepsek: kopNipKepsek.trim(),
        tahunPelajaran: kopTP.trim(),
        semester: kopSemester,
        tampilkanKredit: kopTampilkanKredit,
        logoUrl: kopLogo,
      });

      setKopSuccess('Kop sekolah & data pengesahan berhasil disimpan!');
      setTimeout(() => {
        setKopSuccess(null);
        setShowKopModal(false);
      }, 1200);
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan data kop sekolah');
    }
  };

  // Handler CRUD Mata Pelajaran
  const handleSimpanMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapelNama.trim()) {
      setMapelError('Nama mata pelajaran wajib diisi');
      return;
    }

    try {
      await mapelRepo.create({
        nama: mapelNama.trim(),
        kode: mapelKode.trim().toUpperCase(),
        kelompok: mapelKelompok,
      });

      await loadMapel();
      setMapelNama('');
      setMapelKode('');
      setMapelKelompok('Umum');
      setMapelError(null);
      setMapelSuccess('Mata pelajaran berhasil ditambahkan!');
      setTimeout(() => {
        setMapelSuccess(null);
        setShowAddMapelModal(false);
      }, 1200);
    } catch (err) {
      console.error(err);
      setMapelError('Gagal menyimpan mata pelajaran');
    }
  };

  const handleOpenEditMapel = (m: MapelData) => {
    setEditingMapel(m);
    setEditMapelNama(m.nama);
    setEditMapelKode(m.kode || '');
    setEditMapelKelompok(m.kelompok || 'Umum');
    setEditMapelError(null);
    setEditMapelSuccess(null);
    setShowEditMapelModal(true);
  };

  const handleSimpanEditMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMapel) return;
    if (!editMapelNama.trim()) {
      setEditMapelError('Nama mata pelajaran wajib diisi');
      return;
    }

    try {
      await mapelRepo.update(editingMapel.id, {
        nama: editMapelNama.trim(),
        kode: editMapelKode.trim().toUpperCase(),
        kelompok: editMapelKelompok,
      });

      await loadMapel();
      setEditMapelSuccess('Mata pelajaran berhasil diperbarui!');
      setTimeout(() => {
        setEditMapelSuccess(null);
        setShowEditMapelModal(false);
        setEditingMapel(null);
      }, 1200);
    } catch (err) {
      console.error(err);
      setEditMapelError('Gagal memperbarui data mata pelajaran');
    }
  };

  const handleHapusMapel = async (id: string, nama: string) => {
    if (confirm(`Yakin ingin menghapus mata pelajaran ${nama}?`)) {
      try {
        await mapelRepo.delete(id);
        await loadMapel();
      } catch (err) {
        console.error(err);
        alert('Gagal menghapus mata pelajaran');
      }
    }
  };

  // Handler Master Data Kelas
  const handleTambahKelas = async (e: React.FormEvent) => {
    e.preventDefault();
    setTambahKelasError(null);
    if (!tambahKelasLabel.trim()) {
      setTambahKelasError('Nama/label kelas wajib diisi (contoh: 7A, 8B, 9C)');
      return;
    }

    const exists = kelasList.some(
      (k) => k.label.trim().toLowerCase() === tambahKelasLabel.trim().toLowerCase()
    );
    if (exists) {
      setTambahKelasError(`Kelas ${tambahKelasLabel.trim()} sudah ada`);
      return;
    }

    try {
      await kelasRepo.create({
        label: tambahKelasLabel.trim(),
        tingkat: tambahKelasTingkat.trim(),
        rombel: tambahKelasRombel.trim(),
        keterangan: tambahKelasKeterangan.trim(),
      });

      await loadAcademicData();
      setTambahKelasSuccess('Kelas baru berhasil ditambahkan!');
      setTambahKelasLabel('');
      setTambahKelasTingkat('');
      setTambahKelasRombel('');
      setTambahKelasKeterangan('');
      setTimeout(() => {
        setTambahKelasSuccess(null);
        setShowAddKelasModal(false);
      }, 1000);
    } catch (err) {
      console.error(err);
      setTambahKelasError('Gagal menambahkan kelas');
    }
  };

  const handleStartEditKelas = (k: KelasData) => {
    setEditingKelas(k);
    setEditKelasLabel(k.label);
    setEditKelasTingkat(k.tingkat || '');
    setEditKelasRombel(k.rombel || '');
    setEditKelasKeterangan(k.keterangan || '');
    setEditKelasError(null);
    setEditKelasSuccess(null);
    setShowEditKelasModal(true);
  };

  const handleSaveEditKelas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKelas) return;
    setEditKelasError(null);

    if (!editKelasLabel.trim()) {
      setEditKelasError('Nama/label kelas tidak boleh kosong');
      return;
    }

    const conflict = kelasList.some(
      (k) => k.id !== editingKelas.id && k.label.trim().toLowerCase() === editKelasLabel.trim().toLowerCase()
    );
    if (conflict) {
      setEditKelasError(`Kelas ${editKelasLabel.trim()} sudah ada`);
      return;
    }

    try {
      await kelasRepo.update(editingKelas.id, {
        label: editKelasLabel.trim(),
        tingkat: editKelasTingkat.trim(),
        rombel: editKelasRombel.trim(),
        keterangan: editKelasKeterangan.trim(),
      });

      await loadAcademicData();
      setEditKelasSuccess('Data kelas berhasil diperbarui!');
      setTimeout(() => {
        setEditKelasSuccess(null);
        setShowEditKelasModal(false);
        setEditingKelas(null);
      }, 1000);
    } catch (err) {
      console.error(err);
      setEditKelasError('Gagal memperbarui data kelas');
    }
  };

  const handleHapusKelas = async (id: string, label: string) => {
    const siswaCount = siswaList.filter(
      (s) => s.kelasId === id || s.kelasId.trim().toLowerCase() === label.trim().toLowerCase()
    ).length;

    const confirmMsg =
      siswaCount > 0
        ? `PERINGATAN: Terdapat ${siswaCount} siswa yang terdaftar di ${label}. Yakin ingin menghapus kelas ini?`
        : `Yakin ingin menghapus kelas ${label}?`;

    if (confirm(confirmMsg)) {
      try {
        await kelasRepo.delete(id);
        await loadAcademicData();
      } catch (err) {
        console.error(err);
        alert('Gagal menghapus kelas');
      }
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];

  // Hitung data monitoring real per kelas berdasarkan data di database (guru, siswa, absensi, jurnal)
  const realClassMonitoring = useMemo(() => {
    return kelasList.map((k) => {
      // 1. Siswa di kelas ini dari tabel siswa di database
      const siswaInKelas = siswaList.filter((s) => s.kelasId === k.id);
      const totalSiswaKelas = siswaInKelas.length;

      // 2. Guru pengampu untuk kelas ini dari guruList
      const matchedGuru = guruList.find((g) => {
        if (!g.kelas) return false;
        const classes = g.kelas.split(',').map((c) => c.trim().toLowerCase());
        const kLabel = k.label.trim().toLowerCase();
        return (
          classes.some((c) => c === kLabel || c === `kelas ${kLabel}` || kLabel === `kelas ${c}`) ||
          classes.some((c) => kLabel.includes(c) || c.includes(kLabel))
        );
      });
      const guruNama = matchedGuru ? matchedGuru.nama : (profil?.namaGuru || 'Guru Pengampu');

      // 3. Sesi absensi untuk kelas ini dari absensiRepo (diinput oleh akun guru)
      const allSessionsForClass = absensiList
        .filter((a) => a.kelasId === k.id)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      const todaySession = allSessionsForClass.find((a) => a.tanggal === todayStr);
      // Gunakan sesi hari ini jika ada, atau sesi absensi terakhir yang pernah dicatat oleh guru
      const activeSession = todaySession || allSessionsForClass[0];

      let hadir = 0;
      let sakit = 0;
      let izin = 0;
      let alfa = 0;
      let totalCatatan = 0;
      const isRecordedToday = !!todaySession;
      const sessionTanggal = activeSession ? activeSession.tanggal : null;

      if (activeSession && activeSession.entri && activeSession.entri.length > 0) {
        hadir = activeSession.entri.filter((e: EntriAbsensi) => e.status === 'H').length;
        sakit = activeSession.entri.filter((e: EntriAbsensi) => e.status === 'S').length;
        izin = activeSession.entri.filter((e: EntriAbsensi) => e.status === 'I').length;
        alfa = activeSession.entri.filter((e: EntriAbsensi) => e.status === 'A').length;
        totalCatatan = activeSession.entri.length;
      }

      // Total acuan siswa kelas: gunakan jumlah siswa di database jika ada, atau total entri absensi
      const effectiveTotal = totalSiswaKelas > 0 ? totalSiswaKelas : totalCatatan;

      // Persentase kehadiran real: (Hadir / Total Siswa) * 100
      const pct =
        effectiveTotal > 0 && activeSession
          ? Number(((hadir / effectiveTotal) * 100).toFixed(1))
          : 0;

      // 4. Jurnal pembelajaran untuk kelas ini (diinput oleh akun guru)
      const todayJurnal = jurnalList.find(
        (j) => j.kelasId === k.id && j.tanggal === todayStr
      );
      const latestJurnal = todayJurnal || jurnalList.find((j) => j.kelasId === k.id);

      return {
        kelasId: k.id,
        kelas: k.label.toLowerCase().startsWith('kelas') ? k.label : `Kelas ${k.label}`,
        guru: guruNama,
        guruId: matchedGuru?.id,
        hadir,
        sakit,
        izin,
        alfa,
        total: effectiveTotal,
        pct,
        hasSession: !!activeSession,
        isRecordedToday,
        sessionTanggal,
        jurnal: !!todayJurnal,
        jurnalMateri: todayJurnal?.materi || latestJurnal?.materi,
      };
    });
  }, [kelasList, siswaList, absensiList, jurnalList, guruList, todayStr, profil]);

  // State Pencarian Guru Pengampu
  const [searchGuruKepsek, setSearchGuruKepsek] = useState('');
  const [searchGuruOperator, setSearchGuruOperator] = useState('');

  const filteredGuruKepsek = useMemo(() => {
    if (!searchGuruKepsek.trim()) return guruList;
    const q = searchGuruKepsek.toLowerCase();
    return guruList.filter(
      (g) =>
        g.nama.toLowerCase().includes(q) ||
        (g.nip && g.nip.includes(q)) ||
        (g.mapel && g.mapel.toLowerCase().includes(q)) ||
        (g.kelas && g.kelas.toLowerCase().includes(q))
    );
  }, [guruList, searchGuruKepsek]);

  const filteredGuruOperator = useMemo(() => {
    if (!searchGuruOperator.trim()) return guruList;
    const q = searchGuruOperator.toLowerCase();
    return guruList.filter(
      (g) =>
        g.nama.toLowerCase().includes(q) ||
        (g.nip && g.nip.includes(q)) ||
        (g.mapel && g.mapel.toLowerCase().includes(q)) ||
        (g.kelas && g.kelas.toLowerCase().includes(q)) ||
        (g.email && g.email.toLowerCase().includes(q))
    );
  }, [guruList, searchGuruOperator]);

  // Statistik Real Sekolah untuk Kartu Ringkasan Eksekutif
  const totalSiswaSekolah = siswaList.length;
  const totalHadirSekolah = realClassMonitoring.reduce((acc, c) => acc + c.hadir, 0);
  const totalSiswaDiabsen = realClassMonitoring.reduce((acc, c) => acc + (c.hasSession ? c.total : 0), 0);

  const avgAttendance =
    totalSiswaSekolah > 0 && totalHadirSekolah > 0
      ? ((totalHadirSekolah / totalSiswaSekolah) * 100).toFixed(1)
      : totalSiswaDiabsen > 0 && totalHadirSekolah > 0
      ? ((totalHadirSekolah / totalSiswaDiabsen) * 100).toFixed(1)
      : '0.0';

  const jurnalTerisi = realClassMonitoring.filter((c) => c.jurnal).length;

  return (
    <div className="space-y-6 text-left animate-in fade-in duration-300">
      {/* Header Profil Sekolah */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-slate-900 to-teal-950 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-teal-500/20 border border-teal-500/30 text-teal-400 flex items-center justify-center font-bold">
              <Building className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  {kopSekolah || currentTenant.namaSekolah}
                </h1>
                <span className="uppercase text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {currentTenant.tier.replace('_', ' ')}
                </span>
              </div>
              <p className="text-white/80 text-xs mt-0.5">
                NPSN: {currentTenant.npsn || '20104050'} • Jenjang {currentTenant.jenjang} • Kepala Sekolah: {kopKepsek || 'Dr. Hj. Siti Fatimah, M.Pd.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-2.5 px-4 text-right border border-white/10">
              <span className="text-[10px] text-white/70 block uppercase font-bold">
                {isOperator ? 'Hak Akses' : isKepsek ? 'Jabatan' : 'Status Akun'}
              </span>
              <span className="text-sm font-extrabold text-teal-400">
                {isOperator ? 'Operator Sekolah' : isKepsek ? 'Kepala Sekolah' : 'Super Administrator'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Switcher Tab Navigasi Portal (Hanya muncul jika SuperAdmin yang memiliki multi-tab) */}
      {isSuperAdmin && (
        <div className="flex border-b border-slate-200 dark:border-slate-800 text-sm font-bold gap-2">
          <button
            onClick={() => setActiveTab('operator')}
            className={`pb-3 px-4 border-b-2 flex items-center gap-2 transition-all ${
              effectiveTab === 'operator'
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-brand-600 dark:hover:text-brand-400'
            }`}
          >
            <Building className="w-4 h-4" />
            <span>Portal Operator Sekolah</span>
          </button>

          <button
            onClick={() => setActiveTab('kepsek')}
            className={`pb-3 px-4 border-b-2 flex items-center gap-2 transition-all ${
              effectiveTab === 'kepsek'
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-brand-600 dark:hover:text-brand-400'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Dashboard Kepala Sekolah</span>
          </button>

          {/* Menu Paket & Langganan SaaS HANYA untuk Superadmin, tidak muncul untuk Operator */}
          <button
            onClick={() => setActiveTab('billing')}
            className={`pb-3 px-4 border-b-2 flex items-center gap-2 transition-all ${
              effectiveTab === 'billing'
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-brand-600 dark:hover:text-brand-400'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Paket & Langganan SaaS</span>
          </button>

          {/* Tab Konfigurasi & Status Database Server (Hanya Tingkat Admin / Superadmin) */}
          <button
            onClick={() => setActiveTab('database')}
            className={`pb-3 px-4 border-b-2 flex items-center gap-2 transition-all ${
              effectiveTab === 'database'
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-brand-600 dark:hover:text-brand-400'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Database Server</span>
          </button>
        </div>
      )}

      {isKepsek && (
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-brand-600 dark:text-brand-400 font-extrabold text-sm sm:text-base">
            <ShieldCheck className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            <span>Dashboard Eksekutif Kepala Sekolah</span>
          </div>
          <Badge variant="brand" className="text-xs">
            Akses Khusus Kepala Sekolah
          </Badge>
        </div>
      )}

      {/* =========================================================================
          PANEL KHUSUS SUPER ADMIN: LOGIN AS USER / IMPERSONASI
      ========================================================================= */}
      {isSuperAdmin && (
        <Card className="p-4 sm:p-5 border-2 border-amber-400/70 dark:border-amber-500/50 bg-gradient-to-r from-amber-50/60 via-white to-amber-50/30 dark:from-amber-950/30 dark:via-slate-900 dark:to-amber-950/20 space-y-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-sm">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                    Mode Impersonasi (Login Sebagai Pengguna)
                  </h4>
                  <Badge variant="warning" className="text-[10px]">Akses Admin</Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Masuk ke akun peran lain untuk memantau tampilan dan menguji akses secara langsung:
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <button
              onClick={() => handleImpersonateRole('guru')}
              className="p-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 hover:border-teal-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group"
            >
              <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950 text-teal-600 flex items-center justify-center font-bold shrink-0 group-hover:scale-105 transition-transform">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">Pak Budi (Guru)</div>
                <div className="text-[11px] text-slate-500 truncate">Fitur Mengajar & Absensi</div>
              </div>
              <LogIn className="w-3.5 h-3.5 text-teal-600 ml-auto shrink-0 opacity-60 group-hover:opacity-100" />
            </button>

            <button
              onClick={() => handleImpersonateRole('kepsek')}
              className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 hover:border-amber-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group"
            >
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-600 flex items-center justify-center font-bold shrink-0 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">Dr. Hj. Siti (Kepsek)</div>
                <div className="text-[11px] text-slate-500 truncate">Monitoring & Rekap Dinas</div>
              </div>
              <LogIn className="w-3.5 h-3.5 text-amber-600 ml-auto shrink-0 opacity-60 group-hover:opacity-100" />
            </button>

            <button
              onClick={() => handleImpersonateRole('operator')}
              className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 hover:border-indigo-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group"
            >
              <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 flex items-center justify-center font-bold shrink-0 group-hover:scale-105 transition-transform">
                <Building className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">Hendra (Operator)</div>
                <div className="text-[11px] text-slate-500 truncate">Master Siswa & Rombel</div>
              </div>
              <LogIn className="w-3.5 h-3.5 text-indigo-600 ml-auto shrink-0 opacity-60 group-hover:opacity-100" />
            </button>
          </div>
        </Card>
      )}

      {/* =========================================================================
          TAB 1: DASHBOARD KEPALA SEKOLAH
      ========================================================================= */}
      {effectiveTab === 'kepsek' && (
        <div className="space-y-6">
          {/* Kartu Ringkasan Eksekutif Real-Time */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="p-4 border-l-4 border-l-brand-500">
              <span className="text-xs text-slate-500 font-bold block uppercase">Kehadiran Siswa</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-slate-900 dark:text-white">{avgAttendance}%</span>
                <span className={`text-xs font-bold ${Number(avgAttendance) >= 80 ? 'text-emerald-600' : Number(avgAttendance) > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                  {Number(avgAttendance) >= 90 ? 'Sangat Baik' : Number(avgAttendance) >= 75 ? 'Baik' : Number(avgAttendance) > 0 ? 'Perlu Perhatian' : 'Belum Ada Data'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{totalHadirSekolah} dari {totalSiswaSekolah} siswa hadir</p>
            </Card>

            <Card className="p-4 border-l-4 border-l-teal-500">
              <span className="text-xs text-slate-500 font-bold block uppercase">Jurnal Terisi</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-slate-900 dark:text-white">{jurnalTerisi}</span>
                <span className="text-xs text-slate-400 font-medium">/ {realClassMonitoring.length} Kelas</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {realClassMonitoring.length - jurnalTerisi} kelas belum mengisi jurnal hari ini
              </p>
            </Card>

            <Card className="p-4 border-l-4 border-l-indigo-500">
              <span className="text-xs text-slate-500 font-bold block uppercase">Guru Aktif</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-slate-900 dark:text-white">{guruList.length}</span>
                <span className="text-xs text-indigo-600 font-bold">Pengampu</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Terdaftar di database sekolah</p>
            </Card>

            <Card className="p-4 border-l-4 border-l-amber-500">
              <span className="text-xs text-slate-500 font-bold block uppercase">Rombel Kelas</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-slate-900 dark:text-white">{realClassMonitoring.length}</span>
                <span className="text-xs text-amber-600 font-bold">Kelas</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{totalSiswaSekolah} total siswa terdata</p>
            </Card>
          </div>

          {/* Tabel Monitoring Kelas Real-Time */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                  Monitoring Kehadiran Siswa & Kelas Hari Ini
                </h3>
                <p className="text-xs text-slate-500">
                  Data real kehadiran terhitung otomatis dari input absensi akun guru di masing-masing rombel
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => navigate('/rekap?tab=absensi')} className="text-xs">
                <Download className="w-3.5 h-3.5 mr-1" /> Unduh Rekap Dinas
              </Button>
            </div>

            <Card className="overflow-hidden p-0 border border-slate-200 dark:border-slate-800">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Guru Pengampu</th>
                      <th className="py-3 px-4 text-center">Kehadiran</th>
                      <th className="py-3 px-4 text-center">% Hadir</th>
                      <th className="py-3 px-4 text-center">Jurnal Hari Ini</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {realClassMonitoring.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          Belum ada data rombel kelas terdaftar di database.
                        </td>
                      </tr>
                    ) : (
                      realClassMonitoring.map((row) => (
                        <tr key={row.kelasId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                            <div>{row.kelas}</div>
                            {row.sessionTanggal && !row.isRecordedToday && (
                              <span className="text-[10px] text-slate-400 font-normal">
                                Terakhir: {row.sessionTanggal}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                            {row.guru}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {row.hasSession ? (
                              <div>
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {row.hadir} / {row.total}
                                </span>
                                {(row.sakit > 0 || row.izin > 0 || row.alfa > 0) && (
                                  <div className="text-[10px] text-slate-400">
                                    {[
                                      row.sakit > 0 ? `S:${row.sakit}` : null,
                                      row.izin > 0 ? `I:${row.izin}` : null,
                                      row.alfa > 0 ? `A:${row.alfa}` : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' ')}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">
                                0 / {row.total} (Belum Absen)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {row.hasSession ? (
                              <span
                                className={`inline-block font-bold px-2 py-0.5 rounded-full text-[11px] ${
                                  row.pct >= 95
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : row.pct >= 80
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                }`}
                              >
                                {row.pct}%
                              </span>
                            ) : (
                              <span className="inline-block font-medium px-2 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-400">
                                0%
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {row.jurnal ? (
                              <Badge variant="success" className="text-[10px]">
                                Sudah Diisi
                              </Badge>
                            ) : (
                              <Badge variant="warning" className="text-[10px]">
                                Belum Diisi
                              </Badge>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => navigate(`/rekap?tab=absensi&kelasId=${row.kelasId}`)}
                            >
                              Detail <ChevronRight className="w-3 h-3 ml-0.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Tabel Supervisi & Monitoring Guru Pengampu */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-teal-600" />
                  <span>Monitoring & Supervisi Guru Pengampu ({filteredGuruKepsek.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Pantau administrasi mengajar, absensi rombel, dan rekapitulasi penilaian setiap guru secara real-time
                </p>
              </div>

              {/* Pencarian Guru Pengampu untuk Kepala Sekolah */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari guru, NIP, mapel, kelas..."
                  value={searchGuruKepsek}
                  onChange={(e) => setSearchGuruKepsek(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                />
                {searchGuruKepsek && (
                  <button
                    type="button"
                    onClick={() => setSearchGuruKepsek('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <Card className="overflow-hidden p-0 border border-slate-200 dark:border-slate-800">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Nama Guru</th>
                      <th className="py-3 px-4">NIP</th>
                      <th className="py-3 px-4">Mata Pelajaran</th>
                      <th className="py-3 px-4">Kelas Diampu</th>
                      <th className="py-3 px-4 text-center">Kehadiran Rombel</th>
                      <th className="py-3 px-4 text-center">Jurnal Hari Ini</th>
                      <th className="py-3 px-4 text-right">Supervisi & Rekapitulasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredGuruKepsek.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Tidak ditemukan guru pengampu yang cocok dengan pencarian "{searchGuruKepsek}"
                        </td>
                      </tr>
                    ) : (
                      filteredGuruKepsek.map((guru) => {
                      const guruClasses = realClassMonitoring.filter((c) => {
                        if (!guru.kelas) return false;
                        const kLabel = c.kelas.toLowerCase();
                        return (
                          guru.kelas.toLowerCase().includes(kLabel) ||
                          guru.kelas.toLowerCase().includes(c.kelasId.toLowerCase()) ||
                          guru.id === c.guruId
                        );
                      });

                      const guruHadir = guruClasses.reduce((acc, c) => acc + c.hadir, 0);
                      const guruTotal = guruClasses.reduce((acc, c) => acc + c.total, 0);
                      const guruPct =
                        guruTotal > 0 && guruClasses.some((c) => c.hasSession)
                          ? ((guruHadir / guruTotal) * 100).toFixed(1)
                          : null;

                      const hasJurnalToday = jurnalList.some(
                        (j) =>
                          j.tanggal === todayStr &&
                          (j.mapel.toLowerCase() === guru.mapel.toLowerCase() ||
                            guruClasses.some((c) => c.kelasId === j.kelasId))
                      );

                      return (
                        <tr key={guru.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                            <div>{guru.nama}</div>
                            <div className="text-[11px] text-slate-400 font-mono font-normal">
                              {guru.nip ? `NIP. ${guru.nip}` : 'NIP: -'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-teal-700 dark:text-teal-300">
                            {guru.mapel}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            {guru.kelas}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {guruPct !== null ? (
                              <span
                                className={`inline-block font-bold px-2 py-0.5 rounded-full text-[11px] ${
                                  Number(guruPct) >= 90
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                              >
                                {guruPct}% ({guruHadir}/{guruTotal})
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Belum Ada Sesi</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {hasJurnalToday ? (
                              <Badge variant="success" className="text-[10px]">
                                Jurnal Terisi
                              </Badge>
                            ) : (
                              <Badge variant="warning" className="text-[10px]">
                                Belum Mengisi
                              </Badge>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => navigate(`/rekap?guruId=${guru.id}&tab=absensi`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-100 dark:hover:bg-brand-900/60 transition-colors cursor-pointer"
                                title={`Monitoring rekap absensi kelas ${guru.nama}`}
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Absensi</span>
                              </button>
                              <button
                                onClick={() => navigate(`/rekap?guruId=${guru.id}&tab=nilai`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
                                title={`Monitoring rekap nilai siswa dari ${guru.nama}`}
                              >
                                <Award className="w-3 h-3" />
                                <span>Nilai</span>
                              </button>
                              <button
                                onClick={() => navigate(`/rekap?guruId=${guru.id}&tab=jurnal`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors cursor-pointer"
                                title={`Monitoring agenda jurnal tatap muka ${guru.nama}`}
                              >
                                <BookOpen className="w-3 h-3" />
                                <span>Jurnal</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: PORTAL OPERATOR SEKOLAH
      ========================================================================= */}
      {!isKepsek && effectiveTab === 'operator' && (
        <div className="space-y-6">
          {/* =========================================================================
              1. MENU OPERATOR UTAMA: TAMBAH GURU, KOP SEKOLAH & PENGESAHAN, MASTER SISWA
          ========================================================================= */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building className="w-5 h-5 text-brand-600" />
                  <span>Menu Administrasi Utama Operator Sekolah</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Kelola kop resmi sekolah & pengesahan, master data siswa, serta kurikulum mata pelajaran
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              {/* IKON 1: KOP SEKOLAH & PENGESAHAN */}
              <button
                type="button"
                onClick={() => setShowKopModal(true)}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-amber-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-amber-500 group-hover:text-white transition-all shadow-sm">
                  <Building className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors leading-tight">
                  Kop & Pengesahan
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Logo & Pengesahan
                </span>
              </button>

              {/* IKON 2: MASTER SISWA */}
              <button
                type="button"
                onClick={() => navigate('/siswa')}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-brand-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/70 text-brand-600 dark:text-brand-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-brand-500 group-hover:text-white transition-all shadow-sm">
                  <Users className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-tight">
                  Master Siswa
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Data Siswa ({siswaList.length})
                </span>
              </button>

              {/* IKON 3: MASTER KELAS (EDIT KELAS) */}
              <button
                type="button"
                onClick={() => setShowKelasListModal(true)}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-indigo-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm">
                  <School className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-tight">
                  Master Kelas
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Kelola & Edit ({kelasList.length})
                </span>
              </button>

              {/* IKON 4: MASTER MATA PELAJARAN */}
              <button
                type="button"
                onClick={() => setShowMapelListModal(true)}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-teal-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-teal-500 group-hover:text-white transition-all shadow-sm">
                  <BookOpen className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors leading-tight">
                  Master Mapel
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  {mapelList.length} Mata Pelajaran
                </span>
              </button>
            </div>
          </div>

          {/* =========================================================================
              2. SEKSI FITUR REKAPITULASI (REKAP ABSENSI, REKAP NILAI, REKAP JURNAL)
          ========================================================================= */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                  <span>Pusat Rekapitulasi & Laporan Sekolah</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Akses langsung dan ekspor dokumen laporan absensi, nilai, serta jurnal seluruh kelas
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:gap-5">
              {/* IKON 1: REKAP ABSENSI */}
              <button
                type="button"
                onClick={() => navigate('/rekap?tab=absensi')}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-brand-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/70 text-brand-600 dark:text-brand-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-brand-500 group-hover:text-white transition-all shadow-sm">
                  <UserCheck className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-tight">
                  Rekap Absensi
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Format Dinas
                </span>
              </button>

              {/* IKON 2: REKAP NILAI */}
              <button
                type="button"
                onClick={() => navigate('/rekap?tab=nilai')}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-amber-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-amber-500 group-hover:text-white transition-all shadow-sm">
                  <Award className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors leading-tight">
                  Rekap Nilai
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Leger & Nilai Akhir
                </span>
              </button>

              {/* IKON 3: REKAP JURNAL */}
              <button
                type="button"
                onClick={() => navigate('/rekap?tab=jurnal')}
                className="flex flex-col items-center justify-center p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-teal-500/60 hover:shadow-md hover:-translate-y-0.5 active:scale-95 transition-all group text-center cursor-pointer"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-2 sm:mb-3 group-hover:scale-110 group-hover:bg-teal-500 group-hover:text-white transition-all shadow-sm">
                  <BookOpen className="w-6 h-6 sm:w-7 sm:h-7" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors leading-tight">
                  Rekap Jurnal
                </span>
                <span className="hidden sm:inline-block text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Agenda Pembelajaran
                </span>
              </button>
            </div>
          </div>

          {/* =========================================================================
              3. TABEL RINGKAS GURU TERDAFTAR
          ========================================================================= */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-teal-600" />
                  <span>Daftar Guru Pengampu ({filteredGuruOperator.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Guru yang terdaftar mengajar di {kopSekolah || currentTenant.namaSekolah}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Pencarian Guru Pengampu untuk Operator */}
                <div className="relative w-full sm:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari nama, NIP, mapel, email..."
                    value={searchGuruOperator}
                    onChange={(e) => setSearchGuruOperator(e.target.value)}
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                  />
                  {searchGuruOperator && (
                    <button
                      type="button"
                      onClick={() => setSearchGuruOperator('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <Button
                  size="sm"
                  variant="primary"
                  className="text-xs shrink-0"
                  onClick={() => {
                    setFormError(null);
                    setShowAddGuruModal(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" /> Tambah Guru Baru
                </Button>
              </div>
            </div>

            {/* Tabel Cuplikan Guru */}
            <Card className="overflow-hidden p-0 border border-slate-200 dark:border-slate-800">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Nama Guru</th>
                      <th className="py-3 px-4">NIP</th>
                      <th className="py-3 px-4">Mata Pelajaran</th>
                      <th className="py-3 px-4">Kelas Diampu</th>
                      <th className="py-3 px-4">Email Akun</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredGuruOperator.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Tidak ditemukan guru pengampu yang cocok dengan pencarian "{searchGuruOperator}"
                        </td>
                      </tr>
                    ) : (
                      filteredGuruOperator.map((guru) => (
                      <tr key={guru.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {guru.nama}
                        </td>
                        <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                          {guru.nip || '-'}
                        </td>
                        <td className="py-3 px-4 font-semibold text-teal-700 dark:text-teal-300">
                          {guru.mapel}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {guru.kelas}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {guru.email}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge variant="success" className="text-[10px]">
                            {guru.status}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {(isSuperAdmin || isOperator) && (
                              <>
                                <button
                                  onClick={() => handleOpenEditGuru(guru)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                                  title={`Edit data & akun ${guru.nama}`}
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  onClick={() => handleImpersonateGuru(guru)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
                                  title={`Login sebagai ${guru.nama}`}
                                >
                                  <LogIn className="w-3 h-3" />
                                  <span>Login as Guru</span>
                                </button>
                                <button
                                  onClick={() => navigate(`/rekap?guruId=${guru.id}`)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
                                  title={`Buka rekap nilai, absen, & jurnal ${guru.nama}`}
                                >
                                  <FileSpreadsheet className="w-3 h-3" />
                                  <span>Rekap</span>
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => handleHapusGuru(guru.id, guru.nama)}
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                              title="Hapus Guru"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>

              {guruList.length > 5 && (
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 border-t text-center">
                  <button
                    onClick={() => setShowGuruListModal(true)}
                    className="text-xs text-brand-600 dark:text-brand-400 font-bold hover:underline"
                  >
                    Lihat seluruh {guruList.length} guru...
                  </button>
                </div>
              )}
            </Card>
          </div>

          {/* =========================================================================
              4. MANAJEMEN AKUN KEPALA SEKOLAH (ROLE: KEPSEK)
          ========================================================================= */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <span>Akun Kepala Sekolah ({akunList.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Daftarkan akun login dengan hak akses (role) Kepala Sekolah untuk monitoring &amp; supervisi
                </p>
              </div>

              <Button
                size="sm"
                variant="primary"
                className="text-xs shrink-0"
                onClick={() => {
                  setKepsekFormError(null);
                  setKepsekFormSuccess(null);
                  setShowAddKepsekModal(true);
                }}
              >
                <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Tambah Akun Kepala Sekolah
              </Button>
            </div>

            <Card className="overflow-hidden p-0 border border-slate-200 dark:border-slate-800">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Nama Kepala Sekolah</th>
                      <th className="py-3 px-4">NIP</th>
                      <th className="py-3 px-4">Email Login</th>
                      <th className="py-3 px-4 text-center">Role</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {akunList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Belum ada akun Kepala Sekolah terdaftar. Klik &quot;Tambah Akun Kepala Sekolah&quot; untuk membuat.
                        </td>
                      </tr>
                    ) : (
                      akunList.map((akun) => (
                        <tr key={akun.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">{akun.namaLengkap}</div>
                            {akun.telepon && (
                              <div className="text-[11px] text-slate-400">{akun.telepon}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                            {akun.nip || '-'}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-medium">
                            {akun.email}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <Badge variant="brand" className="text-[10px]">
                              Kepala Sekolah
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <Badge
                              variant={akun.status === 'Aktif' ? 'success' : 'neutral'}
                              className="text-[10px]"
                            >
                              {akun.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() => handleOpenEditKepsek(akun)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                                title={`Edit akun ${akun.namaLengkap}`}
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                onClick={() => handleImpersonateKepsek(akun)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
                                title={`Pratinjau / Masuk sebagai ${akun.namaLengkap}`}
                              >
                                <LogIn className="w-3 h-3" />
                                <span>Masuk Kepsek</span>
                              </button>
                              <button
                                onClick={() => handleHapusKepsek(akun.id, akun.namaLengkap)}
                                className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                                title="Hapus Akun"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 3: PAKET & LANGGANAN SAAS (HANYA UNTUK SUPERADMIN)
      ========================================================================= */}
      {isSuperAdmin && effectiveTab === 'billing' && (
        <div className="space-y-6">
          <div className="text-center max-w-lg mx-auto space-y-1">
            <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Pilihan Paket Langganan Esduta Gate SaaS
            </h3>
            <p className="text-xs text-slate-500">
              Pilih paket sesuai kebutuhan Anda: guru mandiri atau institusi sekolah.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
            {/* Paket 1: Guru Mandiri */}
            <Card className="p-5 space-y-4 relative flex flex-col justify-between border-slate-200 dark:border-slate-800">
              <div className="space-y-3">
                <Badge variant="neutral">Guru Individu</Badge>
                <div>
                  <h4 className="font-extrabold text-lg text-slate-900 dark:text-white">
                    Paket Guru Pro
                  </h4>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-2xl font-black text-brand-600">Rp99.000</span>
                    <span className="text-xs text-slate-400">/ tahun</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Auto Cloud Backup (Penyimpanan Aman)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Sinkronisasi Multi-Perangkat (HP & Laptop)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Ekspor Dokumen PDF/Excel Tanpa Watermark</span>
                  </li>
                </ul>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowPaymentModal('Guru Pro (Rp99.000)')}
                className="w-full justify-center"
              >
                Pilih Paket Guru Pro
              </Button>
            </Card>

            {/* Paket 2: Sekolah Starter */}
            <Card className="p-5 space-y-4 relative flex flex-col justify-between border-2 border-brand-500 shadow-lg shadow-brand-500/10">
              <div className="absolute -top-3 right-4">
                <Badge variant="brand" className="font-extrabold">PALING LARIS</Badge>
              </div>

              <div className="space-y-3">
                <Badge variant="brand">Sekolah / Madrasah</Badge>
                <div>
                  <h4 className="font-extrabold text-lg text-slate-900 dark:text-white">
                    Sekolah Dasar / Menengah
                  </h4>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-2xl font-black text-brand-600">Rp1.200.000</span>
                    <span className="text-xs text-slate-400">/ tahun</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Semua fitur Guru Pro untuk <strong>s/d 25 Guru</strong></span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span><strong>Dashboard Kepala Sekolah</strong> (Monitoring Live)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span><strong>Portal Operator</strong> (Master siswa & guru)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Kop Sekolah & Pengesahan Otomatis</span>
                  </li>
                </ul>
              </div>

              <Button
                size="sm"
                variant="primary"
                onClick={() => setShowPaymentModal('Sekolah Dasar / Menengah (Rp1.200.000)')}
                className="w-full justify-center"
              >
                Perpanjang / Langganan
              </Button>
            </Card>

            {/* Paket 3: Yayasan */}
            <Card className="p-5 space-y-4 relative flex flex-col justify-between border-slate-200 dark:border-slate-800">
              <div className="space-y-3">
                <Badge variant="neutral">Yayasan Pendidikan</Badge>
                <div>
                  <h4 className="font-extrabold text-lg text-slate-900 dark:text-white">
                    Enterprise Yayasan
                  </h4>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">Hubungi Kami</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Multi-Sekolah dalam 1 Akun Yayasan</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Unlimited Guru & Rombel Siswa</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Integrasi API Database Dapodik / Kemenag</span>
                  </li>
                </ul>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => alert('Silakan hubungi WhatsApp resmi Esduta Gate Enterprise: 0812-XXXX-XXXX')}
                className="w-full justify-center"
              >
                Konsultasi Yayasan
              </Button>
            </Card>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 4: STATUS & PENGATURAN DATABASE SERVER (AAPANEL / MYSQL - KHUSUS ADMIN)
      ========================================================================= */}
      {isSuperAdmin && effectiveTab === 'database' && (
        <div className="space-y-6">
          {/* Header Tab Database */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
                <Database className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    Pusat Database Server aaPanel & MySQL
                  </h3>
                  <Badge variant={dbTestResult?.mysqlConnected ? 'success' : 'neutral'}>
                    {dbTestResult?.mysqlConnected ? 'MySQL Terhubung' : 'Server Online'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Aplikasi terhubung langsung ke backend server & database MySQL di VPS aaPanel Anda. Seluruh browser, laptop, dan HP membaca database yang sama.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  setDbTesting(true);
                  setDbTestResult(null);
                  const res = await apiClient.checkHealth();
                  setDbTestResult(res);
                  setDbTesting(false);
                }}
                disabled={dbTesting}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${dbTesting ? 'animate-spin' : ''}`} />
                {dbTesting ? 'Memeriksa...' : 'Cek Status Server & DB'}
              </Button>

              <Button
                variant="primary"
                size="sm"
                onClick={async () => {
                  setDbMigrating(true);
                  setDbMigrateResult(null);
                  try {
                    const allRecords = await genericRepo.exportAll();
                    if (allRecords.length === 0) {
                      setDbMigrateResult('Tidak ada data lokal yang perlu diunggah.');
                      return;
                    }
                    const res = await fetch('/api/records/bulk', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ records: allRecords }),
                    });
                    if (res.ok) {
                      const data = await res.json();
                      setDbMigrateResult(`Sukses! ${data.count || allRecords.length} data lokal berhasil diunggah ke MySQL aaPanel.`);
                    } else {
                      setDbMigrateResult('Gagal mengunggah data ke server aaPanel.');
                    }
                  } catch (e: unknown) {
                    setDbMigrateResult(`Gagal: ${e instanceof Error ? e.message : 'Koneksi error'}`);
                  } finally {
                    setDbMigrating(false);
                  }
                }}
                disabled={dbMigrating}
                title="Unggah seluruh data lokal dari browser ini ke database server MySQL aaPanel"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5" />
                {dbMigrating ? 'Mengunggah...' : 'Unggah Data Lokal ke MySQL'}
              </Button>
            </div>
          </div>

          {/* Alert Hasil Uji Koneksi Server */}
          {dbTestResult && (
            <div
              className={`p-4 rounded-2xl border text-sm flex items-start gap-3 ${
                dbTestResult.status === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {dbTestResult.status === 'ok' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-600" />
                )}
              </div>
              <div className="space-y-1">
                <span className="font-extrabold block">
                  {dbTestResult.status === 'ok' ? 'Server aaPanel Terhubung!' : 'Server Belum Terjangkau'}
                </span>
                <p className="text-xs">
                  {dbTestResult.status === 'ok'
                    ? `Backend: ${dbTestResult.server || 'Express Node.js'} | Database: ${dbTestResult.database || 'MySQL'} (${dbTestResult.mysqlConnected ? 'Koneksi MySQL Aktif' : 'Penyimpanan File Aktif'})`
                    : `Gagal menghubungi server: ${dbTestResult.error || 'Pastikan node server.js sudah dijalankan di aaPanel.'}`}
                </p>
              </div>
            </div>
          )}

          {dbMigrateResult && (
            <div className="p-4 rounded-2xl border bg-brand-50 dark:bg-brand-950/40 border-brand-200 dark:border-brand-800 text-brand-900 dark:text-brand-200 text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-600 shrink-0" />
              <span>{dbMigrateResult}</span>
            </div>
          )}

          {/* Grid: Panduan aaPanel & Skrip SQL Schema MySQL */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Card 1: Panduan Deployment aaPanel */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-brand-600" />
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    Panduan Submit & Deploy di aaPanel
                  </h4>
                </div>
                <Badge variant="brand" className="text-[10px]">
                  aaPanel Ready
                </Badge>
              </div>

              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <strong className="text-slate-900 dark:text-white block font-bold">
                    Langkah 1: Buat Database MySQL di aaPanel
                  </strong>
                  <p>Buka menu <strong>Database</strong> di aaPanel &gt; klik <strong>Add Database</strong> (contoh Nama: <code>bisa_absen</code>). Simpan nama user dan password database.</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <strong className="text-slate-900 dark:text-white block font-bold">
                    Langkah 2: Buat File .env
                  </strong>
                  <p>Di folder aplikasi pada server aaPanel, buat file <code>.env</code>:</p>
                  <pre className="p-2 bg-slate-900 text-teal-300 rounded font-mono text-[10px] overflow-x-auto mt-1">
{`PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=bisa_absen
DB_PASSWORD=password_database_anda
DB_NAME=bisa_absen`}
                  </pre>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <strong className="text-slate-900 dark:text-white block font-bold">
                    Langkah 3: Jalankan di aaPanel Node Project Manager
                  </strong>
                  <p>Buka menu <strong>Node Project</strong> di aaPanel &gt; <strong>Add Node Project</strong>:</p>
                  <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11px]">
                    <li>Run opt: <code>server.js</code> atau <code>npm start</code></li>
                    <li>Port: <code>3000</code></li>
                    <li>Domain: Masukkan domain/subdomain Anda (otomatis di-reverse proxy oleh aaPanel)</li>
                  </ul>
                </div>
              </div>
            </Card>

            {/* Card 2: Skrip SQL Schema MySQL aaPanel */}
            <Card className="p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-teal-600" />
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Skrip SQL Schema MySQL (aaPanel)
                    </h4>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(DATABASE_SQL_SCHEMA);
                      setDbCopied(true);
                      setTimeout(() => setDbCopied(false), 3000);
                    }}
                    className="text-xs"
                  >
                    {dbCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                        Tersalin!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 mr-1" />
                        Salin SQL MySQL
                      </>
                    )}
                  </Button>
                </div>

                <p className="text-xs text-slate-500">
                  Import skrip ini lewat <strong>phpMyAdmin</strong> di aaPanel atau biarkan <code>server.js</code> membuatnya secara otomatis saat pertama kali dijalankan.
                </p>

                <div className="relative">
                  <pre className="p-3 bg-slate-900 text-slate-200 rounded-xl text-[11px] font-mono max-h-56 overflow-y-auto leading-relaxed border border-slate-800">
                    {DATABASE_SQL_SCHEMA}
                  </pre>
                </div>
              </div>

              <div className="pt-2 border-t flex items-center justify-between text-xs text-slate-500">
                <span>Tabel MySQL: records, tenants</span>
                <span className="font-semibold text-teal-600 dark:text-teal-400">Tersimpan di: database/schema_mysql.sql</span>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 1: FORMULIR TAMBAH GURU BARU
      ========================================================================= */}
      {showAddGuruModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-lg p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-600 flex items-center justify-center font-bold">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Tambah Guru Baru
                  </h3>
                  <p className="text-xs text-slate-500">
                    Daftarkan guru pengampu ke {kopSekolah || currentTenant.namaSekolah}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddGuruModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {formError}
              </div>
            )}

            {formSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{formSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanGuru} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama Lengkap & Gelar <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Budi Santoso, S.Pd."
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    NIP / NUPTK
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 198503152010012015"
                    value={formNip}
                    onChange={(e) => setFormNip(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Email Akun Guru <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="email"
                    placeholder="budi@sekolah.sch.id"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Mata Pelajaran <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="portal-add-mapel-options"
                  placeholder="Contoh: Matematika"
                  value={formMapel}
                  onChange={(e) => setFormMapel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  required
                />
                <datalist id="portal-add-mapel-options">
                  {mapelList.map((m) => (
                    <option key={m.id} value={m.nama}>
                      {m.kode ? `${m.nama} (${m.kode})` : m.nama}
                    </option>
                  ))}
                </datalist>
              </div>

              {/* Pemilihan Kelas yang Diampu Terhubung ke Master Kelas */}
              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <School className="w-3.5 h-3.5 text-teal-600" />
                    Kelas yang Diampu <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[10px] text-teal-600 dark:text-teal-400 font-semibold">
                    Klik kelas untuk memilih
                  </span>
                </div>

                {kelasList.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Daftar Master Kelas ({kelasList.length} kelas):</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setFormKelas(kelasList.map((k) => k.label).join(', '))}
                          className="text-[10px] font-bold text-teal-600 hover:underline"
                        >
                          Pilih Semua
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setFormKelas('')}
                          className="text-[10px] text-slate-500 hover:underline"
                        >
                          Bersihkan
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                      {kelasList.map((k) => {
                        const isSelected = isClassSelected(formKelas, k.label);
                        return (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => setFormKelas(toggleClassInString(formKelas, k.label))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                              isSelected
                                ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:text-teal-600'
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-3 h-3 text-white" />
                            ) : (
                              <Plus className="w-3 h-3 text-slate-400" />
                            )}
                            {k.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-[11px] flex items-center justify-between">
                    <span>Belum ada data Master Kelas di sekolah ini.</span>
                    <button
                      type="button"
                      onClick={() => setShowKelasListModal(true)}
                      className="font-bold underline text-amber-900 dark:text-amber-200 hover:text-amber-700 ml-2 whitespace-nowrap"
                    >
                      + Buat Master Kelas
                    </button>
                  </div>
                )}

                <Input
                  type="text"
                  placeholder="Contoh: Kelas 7A, Kelas 8B"
                  value={formKelas}
                  onChange={(e) => setFormKelas(e.target.value)}
                  className="w-full text-xs"
                  required
                  helperText="Daftar kelas terpilih otomatis sinkron (dapat juga disesuaikan manual)."
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nomor HP / WhatsApp
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 081234567890"
                  value={formTelepon}
                  onChange={(e) => setFormTelepon(e.target.value)}
                  className="w-full text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddGuruModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Plus className="w-4 h-4 mr-1" /> Simpan Guru
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: KELOLA SELURUH DAFTAR GURU
      ========================================================================= */}
      {showGuruListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-3xl p-6 space-y-4 text-left relative max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-950 text-brand-600 flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Daftar Guru Pengampu
                  </h3>
                  <p className="text-xs text-slate-500">
                    Total {guruList.length} guru di {kopSekolah || currentTenant.namaSekolah}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuruListModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 border rounded-xl border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase font-bold sticky top-0 border-b">
                  <tr>
                    <th className="py-2.5 px-3">No</th>
                    <th className="py-2.5 px-3">Nama Guru</th>
                    <th className="py-2.5 px-3">NIP</th>
                    <th className="py-2.5 px-3">Mapel</th>
                    <th className="py-2.5 px-3">Kelas</th>
                    <th className="py-2.5 px-3">Email & HP</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {guruList.map((guru, index) => (
                    <tr key={guru.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-3 text-slate-400 font-mono">{index + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                        {guru.nama}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">
                        {guru.nip || '-'}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-teal-700 dark:text-teal-300">
                        {guru.mapel}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {guru.kelas}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                        <div>{guru.email}</div>
                        {guru.telepon && <div className="text-slate-400">{guru.telepon}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {(isSuperAdmin || isOperator) && (
                            <>
                              <button
                                onClick={() => handleOpenEditGuru(guru)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                                title={`Edit data & akun ${guru.nama}`}
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                onClick={() => handleImpersonateGuru(guru)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
                                title={`Login sebagai ${guru.nama}`}
                              >
                                <LogIn className="w-3 h-3" />
                                <span>Login</span>
                              </button>
                              <button
                                onClick={() => {
                                  setShowGuruListModal(false);
                                  navigate(`/rekap?guruId=${guru.id}`);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
                                title={`Buka rekap nilai, absen, & jurnal ${guru.nama}`}
                              >
                                <FileSpreadsheet className="w-3 h-3" />
                                <span>Rekap</span>
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleHapusGuru(guru.id, guru.nama)}
                            className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                            title="Hapus Guru"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setShowGuruListModal(false)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: EDIT DATA & AKUN GURU PENGAMPU
      ========================================================================= */}
      {showEditGuruModal && editingGuru && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-lg p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Edit Data & Akun Guru
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbarui profil, mata pelajaran, dan rombel mengajar
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowEditGuruModal(false);
                  setEditingGuru(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {editError}
              </div>
            )}

            {editSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{editSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanEditGuru} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama Lengkap & Gelar <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Budi Santoso, S.Pd."
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  className="w-full text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    NIP / NUPTK
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 198503152010012015"
                    value={editNip}
                    onChange={(e) => setEditNip(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Email Akun Guru <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="email"
                    placeholder="budi@sekolah.sch.id"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Mata Pelajaran <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="portal-edit-mapel-options"
                  placeholder="Contoh: Matematika"
                  value={editMapel}
                  onChange={(e) => setEditMapel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  required
                />
                <datalist id="portal-edit-mapel-options">
                  {mapelList.map((m) => (
                    <option key={m.id} value={m.nama}>
                      {m.kode ? `${m.nama} (${m.kode})` : m.nama}
                    </option>
                  ))}
                </datalist>
              </div>

              {/* Pemilihan Kelas yang Diampu Terhubung ke Master Kelas */}
              <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <School className="w-3.5 h-3.5 text-blue-600" />
                    Kelas yang Diampu <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">
                    Klik kelas untuk memilih
                  </span>
                </div>

                {kelasList.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Daftar Master Kelas ({kelasList.length} kelas):</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditKelas(kelasList.map((k) => k.label).join(', '))}
                          className="text-[10px] font-bold text-blue-600 hover:underline"
                        >
                          Pilih Semua
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setEditKelas('')}
                          className="text-[10px] text-slate-500 hover:underline"
                        >
                          Bersihkan
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                      {kelasList.map((k) => {
                        const isSelected = isClassSelected(editKelas, k.label);
                        return (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => setEditKelas(toggleClassInString(editKelas, k.label))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                              isSelected
                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600'
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-3 h-3 text-white" />
                            ) : (
                              <Plus className="w-3 h-3 text-slate-400" />
                            )}
                            {k.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-[11px] flex items-center justify-between">
                    <span>Belum ada data Master Kelas di sekolah ini.</span>
                    <button
                      type="button"
                      onClick={() => setShowKelasListModal(true)}
                      className="font-bold underline text-amber-900 dark:text-amber-200 hover:text-amber-700 ml-2 whitespace-nowrap"
                    >
                      + Buat Master Kelas
                    </button>
                  </div>
                )}

                <Input
                  type="text"
                  placeholder="Contoh: Kelas 7A, Kelas 8B"
                  value={editKelas}
                  onChange={(e) => setEditKelas(e.target.value)}
                  className="w-full text-xs"
                  required
                  helperText="Daftar kelas terpilih otomatis sinkron (dapat juga disesuaikan manual)."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nomor HP / WhatsApp
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 081234567890"
                    value={editTelepon}
                    onChange={(e) => setEditTelepon(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Status Akun
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'Aktif' | 'Cuti' | 'Nonaktif')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowEditGuruModal(false);
                    setEditingGuru(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Check className="w-4 h-4 mr-1" /> Simpan Perubahan
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: TAMBAH MATA PELAJARAN BARU
      ========================================================================= */}
      {showAddMapelModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-md p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Tambah Mata Pelajaran Baru
                  </h3>
                  <p className="text-xs text-slate-500">
                    Daftarkan kurikulum mata pelajaran resmi sekolah
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddMapelModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {mapelError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {mapelError}
              </div>
            )}

            {mapelSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{mapelSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanMapel} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama Mata Pelajaran <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Pendidikan Agama Islam, Fisika"
                  value={mapelNama}
                  onChange={(e) => setMapelNama(e.target.value)}
                  className="w-full text-xs font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kode Singkatan (Opsional)
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: PAI, FIS"
                    value={mapelKode}
                    onChange={(e) => setMapelKode(e.target.value)}
                    className="w-full text-xs font-mono uppercase"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kelompok Mapel
                  </label>
                  <select
                    value={mapelKelompok}
                    onChange={(e) => setMapelKelompok(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200"
                  >
                    <option value="Umum">Umum (Wajib)</option>
                    <option value="Peminatan">Peminatan</option>
                    <option value="Muatan Lokal">Muatan Lokal</option>
                    <option value="Ekstrakurikuler">Ekstrakurikuler</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddMapelModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Plus className="w-4 h-4 mr-1" /> Simpan Mata Pelajaran
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: DAFTAR & KELOLA MATA PELAJARAN
      ========================================================================= */}
      {showMapelListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-2xl p-6 space-y-4 text-left relative max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-600 flex items-center justify-center font-bold">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Master Mata Pelajaran
                  </h3>
                  <p className="text-xs text-slate-500">
                    Total {mapelList.length} mata pelajaran terdaftar di sekolah
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  className="text-xs"
                  onClick={() => {
                    setMapelError(null);
                    setShowAddMapelModal(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Mapel
                </Button>
                <button
                  onClick={() => setShowMapelListModal(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 border rounded-xl border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase font-bold sticky top-0 border-b">
                  <tr>
                    <th className="py-2.5 px-3 w-12">No</th>
                    <th className="py-2.5 px-3">Nama Mata Pelajaran</th>
                    <th className="py-2.5 px-3 w-20">Kode</th>
                    <th className="py-2.5 px-3 w-28">Kelompok</th>
                    <th className="py-2.5 px-3 text-right w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {mapelList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 italic">
                        Belum ada mata pelajaran. Silakan tambahkan mata pelajaran baru.
                      </td>
                    </tr>
                  ) : (
                    mapelList.map((m, index) => (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-3 text-slate-400 font-mono">{index + 1}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                          {m.nama}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-teal-600 dark:text-teal-400 text-[11px]">
                          {m.kode || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {m.kelompok || 'Umum'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEditMapel(m)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors"
                              title={`Edit ${m.nama}`}
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleHapusMapel(m.id, m.nama)}
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                              title="Hapus Mapel"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setShowMapelListModal(false)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: EDIT MATA PELAJARAN
      ========================================================================= */}
      {showEditMapelModal && editingMapel && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-md p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Edit Mata Pelajaran
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbarui nama, kode singkatan, atau kelompok mapel
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowEditMapelModal(false);
                  setEditingMapel(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editMapelError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {editMapelError}
              </div>
            )}

            {editMapelSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{editMapelSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanEditMapel} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama Mata Pelajaran <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Matematika"
                  value={editMapelNama}
                  onChange={(e) => setEditMapelNama(e.target.value)}
                  className="w-full text-xs font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kode Singkatan (Opsional)
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: MTK"
                    value={editMapelKode}
                    onChange={(e) => setEditMapelKode(e.target.value)}
                    className="w-full text-xs font-mono uppercase"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kelompok Mapel
                  </label>
                  <select
                    value={editMapelKelompok}
                    onChange={(e) => setEditMapelKelompok(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200"
                  >
                    <option value="Umum">Umum (Wajib)</option>
                    <option value="Peminatan">Peminatan</option>
                    <option value="Muatan Lokal">Muatan Lokal</option>
                    <option value="Ekstrakurikuler">Ekstrakurikuler</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowEditMapelModal(false);
                    setEditingMapel(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Check className="w-4 h-4 mr-1" /> Simpan Perubahan
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: DAFTAR & KELOLA KELAS / ROMBEL
      ========================================================================= */}
      {showKelasListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-2xl p-6 space-y-4 text-left relative max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 flex items-center justify-center font-bold">
                  <School className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Master Data Kelas & Rombel
                  </h3>
                  <p className="text-xs text-slate-500">
                    Total {kelasList.length} kelas terdaftar di sekolah
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                  onClick={() => {
                    setTambahKelasError(null);
                    setShowAddKelasModal(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Tambah Kelas
                </Button>
                <button
                  onClick={() => setShowKelasListModal(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 border rounded-xl border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 uppercase font-bold sticky top-0 border-b">
                  <tr>
                    <th className="py-2.5 px-3 w-12">No</th>
                    <th className="py-2.5 px-3">Nama / Rombel</th>
                    <th className="py-2.5 px-3 w-20">Tingkat</th>
                    <th className="py-2.5 px-3 w-28">Total Siswa</th>
                    <th className="py-2.5 px-3">Keterangan</th>
                    <th className="py-2.5 px-3 text-right w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {kelasList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400 italic">
                        Belum ada data kelas. Silakan tambahkan kelas baru.
                      </td>
                    </tr>
                  ) : (
                    kelasList.map((k, index) => {
                      const countSiswa = siswaList.filter(
                        (s) => s.kelasId === k.id || s.kelasId.trim().toLowerCase() === k.label.trim().toLowerCase()
                      ).length;

                      return (
                        <tr key={k.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-2.5 px-3 text-slate-400 font-mono">{index + 1}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                            Kelas {k.label.replace(/^kelas\s*/i, '')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {k.tingkat ? `Kelas ${k.tingkat}` : '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-bold text-[10px] border border-brand-200 dark:border-brand-800">
                              {countSiswa} Siswa
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 truncate max-w-[120px]">
                            {k.keterangan || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() => handleStartEditKelas(k)}
                              className="p-1.5 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 hover:bg-blue-100 transition-colors"
                              title="Edit Kelas"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleHapusKelas(k.id, k.label)}
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 hover:bg-rose-100 transition-colors"
                              title="Hapus Kelas"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-2 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setShowKelasListModal(false)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: TAMBAH KELAS BARU
      ========================================================================= */}
      {showAddKelasModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-md p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                  <School className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Tambah Kelas / Rombel Baru
                  </h3>
                  <p className="text-xs text-slate-500">
                    Daftarkan rombongan belajar baru di sekolah
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddKelasModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {tambahKelasError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {tambahKelasError}
              </div>
            )}

            {tambahKelasSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{tambahKelasSuccess}</span>
              </div>
            )}

            <form onSubmit={handleTambahKelas} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama / Label Kelas <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 7A, 8B, 9C"
                  value={tambahKelasLabel}
                  onChange={(e) => setTambahKelasLabel(e.target.value)}
                  className="w-full text-xs font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tingkat (Opsional)
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 7, 8, 9"
                    value={tambahKelasTingkat}
                    onChange={(e) => setTambahKelasTingkat(e.target.value)}
                    className="w-full text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Rombel (Opsional)
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: A, B, C"
                    value={tambahKelasRombel}
                    onChange={(e) => setTambahKelasRombel(e.target.value)}
                    className="w-full text-xs uppercase"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Keterangan / Ruang (Opsional)
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Ruang 102 / Wali Kelas: Ibu Ratna"
                  value={tambahKelasKeterangan}
                  onChange={(e) => setTambahKelasKeterangan(e.target.value)}
                  className="w-full text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddKelasModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Plus className="w-4 h-4 mr-1" /> Simpan Kelas
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: EDIT DATA KELAS
      ========================================================================= */}
      {showEditKelasModal && editingKelas && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-md p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Edit Data Kelas
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbarui nama label rombel, tingkat, atau keterangan kelas
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowEditKelasModal(false);
                  setEditingKelas(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editKelasError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {editKelasError}
              </div>
            )}

            {editKelasSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{editKelasSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditKelas} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama / Label Kelas <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 7A, 8B"
                  value={editKelasLabel}
                  onChange={(e) => setEditKelasLabel(e.target.value)}
                  className="w-full text-xs font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tingkat
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 7, 8, 9"
                    value={editKelasTingkat}
                    onChange={(e) => setEditKelasTingkat(e.target.value)}
                    className="w-full text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Rombel
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: A, B"
                    value={editKelasRombel}
                    onChange={(e) => setEditKelasRombel(e.target.value)}
                    className="w-full text-xs uppercase"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Keterangan / Ruang
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Ruang 102"
                  value={editKelasKeterangan}
                  onChange={(e) => setEditKelasKeterangan(e.target.value)}
                  className="w-full text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowEditKelasModal(false);
                    setEditingKelas(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Check className="w-4 h-4 mr-1" /> Simpan Perubahan
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: TAMBAH AKUN KEPALA SEKOLAH BARU
      ========================================================================= */}
      {showAddKepsekModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-lg p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Tambah Akun Kepala Sekolah
                  </h3>
                  <p className="text-xs text-slate-500">
                    Buat akun login dengan hak akses (role) Kepala Sekolah
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddKepsekModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {kepsekFormError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {kepsekFormError}
              </div>
            )}

            {kepsekFormSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{kepsekFormSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanKepsek} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Lengkap &amp; Gelar <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: Dr. H. Ahmad Fauzan, M.Pd."
                    value={kepsekNama}
                    onChange={(e) => setKepsekNama(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Panggilan
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: Pak Ahmad"
                    value={kepsekPanggilan}
                    onChange={(e) => setKepsekPanggilan(e.target.value)}
                    className="w-full text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    NIP / NUPTK
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 197208151998032004"
                    value={kepsekNip}
                    onChange={(e) => setKepsekNip(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nomor HP / WhatsApp
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 081122334455"
                    value={kepsekTelepon}
                    onChange={(e) => setKepsekTelepon(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Email Login <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="email"
                    placeholder="kepala@sekolah.sch.id"
                    value={kepsekEmail}
                    onChange={(e) => setKepsekEmail(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kata Sandi Login <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={kepsekShowPass ? 'text' : 'password'}
                      placeholder="Minimal 4 karakter"
                      value={kepsekPassword}
                      onChange={(e) => setKepsekPassword(e.target.value)}
                      className="w-full px-3 py-2.5 pr-9 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setKepsekShowPass(!kepsekShowPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {kepsekShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-900 dark:text-emerald-200">
                    Hak Akses (Role) Akun:
                  </span>
                  <Badge variant="brand" className="text-[10px]">
                    KEPALA SEKOLAH (KEPSEK)
                  </Badge>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-emerald-800 dark:text-emerald-300">
                  <input
                    type="checkbox"
                    checked={kepsekSyncKop}
                    onChange={(e) => setKepsekSyncKop(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span>
                    Terapkan Nama &amp; NIP ini ke Kop Pengesahan Laporan Sekolah
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddKepsekModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Check className="w-4 h-4 mr-1" /> Simpan Akun Kepala Sekolah
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL: EDIT AKUN KEPALA SEKOLAH
      ========================================================================= */}
      {showEditKepsekModal && editingKepsek && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-lg p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Edit Akun Kepala Sekolah
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbarui profil, kredensial login, atau status aktif akun
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowEditKepsekModal(false);
                  setEditingKepsek(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editKepsekError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {editKepsekError}
              </div>
            )}

            {editKepsekSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{editKepsekSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanEditKepsek} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Lengkap &amp; Gelar <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="text"
                    value={editKepsekNama}
                    onChange={(e) => setEditKepsekNama(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Panggilan
                  </label>
                  <Input
                    type="text"
                    value={editKepsekPanggilan}
                    onChange={(e) => setEditKepsekPanggilan(e.target.value)}
                    className="w-full text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    NIP / NUPTK
                  </label>
                  <Input
                    type="text"
                    value={editKepsekNip}
                    onChange={(e) => setEditKepsekNip(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nomor HP / WhatsApp
                  </label>
                  <Input
                    type="text"
                    value={editKepsekTelepon}
                    onChange={(e) => setEditKepsekTelepon(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Email Login <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="email"
                    value={editKepsekEmail}
                    onChange={(e) => setEditKepsekEmail(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kata Sandi Baru (Opsional)
                  </label>
                  <div className="relative">
                    <input
                      type={editKepsekShowPass ? 'text' : 'password'}
                      placeholder="Kosongkan jika tetap"
                      value={editKepsekPassword}
                      onChange={(e) => setEditKepsekPassword(e.target.value)}
                      className="w-full px-3 py-2.5 pr-9 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500"
                    />
                    <button
                      type="button"
                      onClick={() => setEditKepsekShowPass(!editKepsekShowPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {editKepsekShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Status Akun
                  </label>
                  <select
                    value={editKepsekStatus}
                    onChange={(e) => setEditKepsekStatus(e.target.value as 'Aktif' | 'Nonaktif')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300 pt-4">
                  <input
                    type="checkbox"
                    checked={editKepsekSyncKop}
                    onChange={(e) => setEditKepsekSyncKop(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <span>Sinkronkan ke Kop Pengesahan</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowEditKepsekModal(false);
                    setEditingKepsek(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <Check className="w-4 h-4 mr-1" /> Simpan Perubahan
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: PENGATURAN KOP SEKOLAH & PENGESAHAN DOKUMEN
      ========================================================================= */}
      {showKopModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-lg p-6 space-y-4 text-left relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 flex items-center justify-center font-bold">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Kop Sekolah & Pengesahan
                  </h3>
                  <p className="text-xs text-slate-500">
                    Konfigurasi kop surat resmi dan data Kepala Sekolah
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowKopModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {kopSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{kopSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSimpanKop} className="space-y-4">
              {/* UPLOAD LOGO RESMI SEKOLAH */}
              <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-brand-600" /> Logo Resmi Sekolah
                  </label>
                  {kopLogo && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="text-[11px] text-rose-500 hover:text-rose-600 font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Hapus Logo
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3.5 pt-1">
                  {kopLogo ? (
                    <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 flex items-center justify-center shrink-0 shadow-sm">
                      <img
                        src={kopLogo}
                        alt="Logo Sekolah"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-slate-400 shrink-0">
                      <Upload className="w-5 h-5 text-slate-400" />
                      <span className="text-[9px] mt-0.5">Belum ada</span>
                    </div>
                  )}

                  <div className="flex-1 space-y-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-xs font-bold hover:bg-brand-100 dark:hover:bg-brand-900/40 cursor-pointer transition-colors shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{kopLogo ? 'Ganti Logo' : 'Unggah Logo Sekolah'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                      Format PNG/JPG transparan disarankan (maks. 2MB). Ditampilkan otomatis pada lembar kop Pratinjau Dokumen Cetak dan unduhan PDF/Word.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nama Resmi Sekolah / Instansi <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: SMP Negeri 2 Tanjung"
                  value={kopSekolah}
                  onChange={(e) => setKopSekolah(e.target.value)}
                  className="w-full text-xs font-bold"
                  required
                />
                <span className="text-[11px] text-slate-400">
                  Dicetak pada baris utama kop dokumen resmi laporan absensi, nilai, dan jurnal.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tahun Pelajaran <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 2026/2027"
                    value={kopTP}
                    onChange={(e) => setKopTP(e.target.value)}
                    className="w-full text-xs"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Semester Aktif
                  </label>
                  <select
                    value={kopSemester}
                    onChange={(e) => setKopSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="Ganjil">Semester Ganjil</option>
                    <option value="Genap">Semester Genap</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t space-y-3">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block uppercase tracking-wider">
                  Pejabat Penandatangan Dokumen (Kepala Sekolah)
                </span>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nama Lengkap Kepala Sekolah & Gelar
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: Dr. Hj. Siti Fatimah, M.Pd."
                    value={kopKepsek}
                    onChange={(e) => setKopKepsek(e.target.value)}
                    className="w-full text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    NIP Kepala Sekolah
                  </label>
                  <Input
                    type="text"
                    placeholder="Contoh: 197208151998032004"
                    value={kopNipKepsek}
                    onChange={(e) => setKopNipKepsek(e.target.value)}
                    className="w-full text-xs font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 border-t">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={kopTampilkanKredit}
                    onChange={(e) => setKopTampilkanKredit(e.target.checked)}
                    className="rounded text-brand-600 focus:ring-brand-500 w-4 h-4"
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Sertakan catatan kaki resmi aplikasi pada ekspor berkas dinas
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowKopModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Simpan Kop & Pengesahan
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: SIMULASI PEMBAYARAN QRIS / VA (HANYA UNTUK SUPERADMIN)
      ========================================================================= */}
      {showPaymentModal && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-md p-6 space-y-4 text-left relative">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-brand-600" />
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Pembayaran Instan QRIS & VA
                </h3>
              </div>
              <button
                onClick={() => setShowPaymentModal(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                Batal
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-xs text-slate-500">Paket yang dipilih:</span>
              <p className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                {showPaymentModal}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
              <div className="w-44 h-44 mx-auto bg-slate-100 rounded-xl flex flex-col items-center justify-center border-2 border-dashed border-slate-300">
                <QrCode className="w-24 h-24 text-slate-800 mb-1" />
                <span className="text-[10px] font-bold text-slate-500">QRIS STANDAR NASIONAL</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Scan dengan GoPay, OVO, ShopeePay, BCA Mobile, Livin Mandiri, atau BRImo
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Nomor Virtual Account Mandiri:</span>
                <span className="font-mono font-bold">88708 0812345678</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status Transaksi:</span>
                <span className="text-amber-600 font-bold">Menunggu Pembayaran</span>
              </div>
            </div>

            <Button
              variant="primary"
              className="w-full justify-center"
              onClick={() => {
                alert('Simulasi: Pembayaran berhasil diverifikasi! Lisensi Anda telah diperpanjang.');
                setShowPaymentModal(null);
              }}
            >
              Simulasi Cek Status Pembayaran
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
};
