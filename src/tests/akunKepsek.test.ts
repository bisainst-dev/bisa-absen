import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { GenericRecord } from '../types/database';
import { akunRepo, AkunSekolahSchema, type AkunSekolahData } from '../features/portal/akunRepository';
import { authService } from '../services/auth/authService';
import { useAuthStore } from '../stores/useAuthStore';

const memoryStore = new Map<string, GenericRecord>();

vi.mock('../db/dexie', () => ({
  genericRepo: {
    findByKind: vi.fn(async (kind: string, includeDeleted = false) => {
      const items: GenericRecord[] = [];
      memoryStore.forEach((rec) => {
        if (rec.kind === kind && (includeDeleted || rec.deleted === 0)) {
          items.push(rec);
        }
      });
      return items;
    }),
    getById: vi.fn(async (id: string) => {
      return memoryStore.get(id);
    }),
    upsert: vi.fn(async (kind: string, id: string, data: unknown) => {
      const rec: GenericRecord = {
        id,
        kind,
        data: data as Record<string, unknown>,
        updatedAt: Date.now(),
        deleted: 0,
        dirty: 0,
      };
      memoryStore.set(id, rec);
      return rec;
    }),
    softDelete: vi.fn(async (id: string) => {
      const rec = memoryStore.get(id);
      if (rec) {
        memoryStore.set(id, { ...rec, deleted: 1, updatedAt: Date.now() });
      }
    }),
  },
}));

describe('Manajemen Akun Kepala Sekolah (Portal Operator)', () => {
  beforeEach(() => {
    memoryStore.clear();
    useAuthStore.getState().logout();
  });

  it('memvalidasi skema AkunSekolahSchema dengan benar', () => {
    const valid = AkunSekolahSchema.safeParse({
      id: 'akun-1',
      namaLengkap: 'Dr. Ahmad Fauzan, M.Pd.',
      email: 'ahmad.fauzan@smpn2.sch.id',
      peran: 'kepsek',
      status: 'Aktif',
    });
    expect(valid.success).toBe(true);

    const invalidEmail = AkunSekolahSchema.safeParse({
      id: 'akun-2',
      namaLengkap: 'Nama Test',
      email: 'bukan-email',
    });
    expect(invalidEmail.success).toBe(false);
  });

  it('dapat membuat akun Kepala Sekolah baru dan login dengan email bebas + password yang dibuat', async () => {
    const created: AkunSekolahData = await akunRepo.create({
      namaLengkap: 'Dr. H. Ridwan Kamil, M.Pd.',
      namaPanggilan: 'Pak Ridwan',
      nip: '197501012000031002',
      email: 'ridwan@smpn2.sch.id', // sengaja tidak mengandung kata 'kepsek'
      password: 'rahasia123',
      peran: 'kepsek',
      telepon: '081234567890',
      status: 'Aktif',
    });

    expect(created.peran).toBe('kepsek');
    expect(created.email).toBe('ridwan@smpn2.sch.id');

    // Login dengan password salah harus ditolak
    await expect(
      authService.loginWithEmail('ridwan@smpn2.sch.id', 'salah')
    ).rejects.toThrow('Kata sandi');

    // Login dengan password benar harus masuk sebagai kepsek
    const loggedIn = await authService.loginWithEmail('ridwan@smpn2.sch.id', 'rahasia123');
    expect(loggedIn.peran).toBe('kepsek');
    expect(loggedIn.namaLengkap).toBe('Dr. H. Ridwan Kamil, M.Pd.');
    expect(useAuthStore.getState().user?.peran).toBe('kepsek');
  });

  it('menolak pembuatan akun jika email sudah terdaftar dan menolak login jika status Nonaktif', async () => {
    const created = await akunRepo.create({
      namaLengkap: 'Dra. Hj. Aminah, M.Pd.',
      email: 'aminah@smpn2.sch.id',
      password: 'pass1234',
      peran: 'kepsek',
      status: 'Aktif',
    });

    await expect(
      akunRepo.create({
        namaLengkap: 'Duplikat',
        email: 'aminah@smpn2.sch.id',
        password: 'pass9999',
        peran: 'kepsek',
        status: 'Aktif',
      })
    ).rejects.toThrow('sudah terdaftar');

    await akunRepo.update(created.id, { status: 'Nonaktif' });
    await expect(
      authService.loginWithEmail('aminah@smpn2.sch.id', 'pass1234')
    ).rejects.toThrow('Nonaktif');
  });
});
