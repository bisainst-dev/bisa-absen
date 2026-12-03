import { describe, it, expect } from 'vitest';
import { getAssignedClassesForTeacher } from '../features/guru/guruHelper';
import type { KelasData } from '../features/siswa/kelasSchema';
import type { GuruData } from '../features/guru/guruSchema';
import type { UserAuthProfile } from '../types/saas';
import type { ProfilData } from '../features/profil/schema';

describe('getAssignedClassesForTeacher', () => {
  const mockClasses: KelasData[] = [
    { id: 'k1', label: '7A', tingkat: '7', rombel: 'A', keterangan: '' },
    { id: 'k2', label: '7B', tingkat: '7', rombel: 'B', keterangan: '' },
    { id: 'k3', label: '8A', tingkat: '8', rombel: 'A', keterangan: '' },
    { id: 'k4', label: '8B', tingkat: '8', rombel: 'B', keterangan: '' },
    { id: 'k5', label: '9A', tingkat: '9', rombel: 'A', keterangan: '' },
  ];

  const mockGuruList: GuruData[] = [
    {
      id: 'g1',
      nama: 'Ahmad Fauzi, S.Si.',
      nip: '198907222014021003',
      email: 'ahmad@sekolah.sch.id',
      mapel: 'IPA Terpadu',
      kelas: 'Kelas 8A, Kelas 9A',
      telepon: '',
      status: 'Aktif',
      createdAt: Date.now(),
    },
    {
      id: 'g2',
      nama: 'Budi Santoso, S.Pd.',
      nip: '198205122008011005',
      email: 'budi@sekolah.sch.id',
      mapel: 'Matematika',
      kelas: '7A, 7B',
      telepon: '',
      status: 'Aktif',
      createdAt: Date.now(),
    },
  ];

  it('hanya menampilkan kelas yang diinput operator untuk akun guru yang cocok emailnya', () => {
    const user: UserAuthProfile = {
      id: 'u1',
      email: 'ahmad@sekolah.sch.id',
      namaLengkap: 'Ahmad Fauzi, S.Si.',
      peran: 'guru',
    };

    const result = getAssignedClassesForTeacher(mockClasses, mockGuruList, user, null);
    expect(result.map((k) => k.label)).toEqual(['8A', '9A']);
  });

  it('mencocokkan kelas guru berdasarkan nama jika email belum terikat', () => {
    const user: UserAuthProfile = {
      id: 'u2',
      email: 'budi.guru@google.com',
      namaLengkap: 'Budi Santoso, S.Pd.',
      peran: 'guru',
    };

    const result = getAssignedClassesForTeacher(mockClasses, mockGuruList, user, null);
    expect(result.map((k) => k.label)).toEqual(['7A', '7B']);
  });

  it('menampilkan seluruh kelas jika login sebagai operator atau kepsek', () => {
    const userOps: UserAuthProfile = {
      id: 'u-ops',
      email: 'operator@sekolah.sch.id',
      namaLengkap: 'Operator Sekolah',
      peran: 'operator',
    };

    const result = getAssignedClassesForTeacher(mockClasses, mockGuruList, userOps, null);
    expect(result.length).toBe(5);
  });

  it('menggunakan profil.kelasDiampu jika matchedGuru tidak ditemukan', () => {
    const user: UserAuthProfile = {
      id: 'u-other',
      email: 'guru.baru@sekolah.sch.id',
      namaLengkap: 'Guru Baru',
      peran: 'guru',
    };

    const profil: Partial<ProfilData> = {
      namaGuru: 'Guru Baru',
      kelasDiampu: ['8B', '9A'],
    };

    const result = getAssignedClassesForTeacher(mockClasses, mockGuruList, user, profil as ProfilData);
    expect(result.map((k) => k.label)).toEqual(['8B', '9A']);
  });

  it('menambahkan entri kelas virtual jika operator menginput kelas yang belum ada di database', () => {
    const guruWithNewClass: GuruData[] = [
      {
        id: 'g3',
        nama: 'Guru Khusus',
        nip: '123',
        email: 'khusus@sekolah.sch.id',
        mapel: 'Seni',
        kelas: 'Kelas 9C',
        telepon: '',
        status: 'Aktif',
        createdAt: Date.now(),
      },
    ];

    const user: UserAuthProfile = {
      id: 'u3',
      email: 'khusus@sekolah.sch.id',
      namaLengkap: 'Guru Khusus',
      peran: 'guru',
    };

    const result = getAssignedClassesForTeacher(mockClasses, guruWithNewClass, user, null);
    expect(result.length).toBe(1);
    expect(result[0].label).toBe('9C');
  });
});
