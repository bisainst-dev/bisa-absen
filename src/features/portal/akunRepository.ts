import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { genericRepo } from '../../db/dexie';

export const AkunSekolahSchema = z.object({
  id: z.string(),
  namaLengkap: z.string().min(1, 'Nama lengkap tidak boleh kosong'),
  namaPanggilan: z.string().optional().default(''),
  nip: z.string().optional().default(''),
  email: z.string().email('Format alamat email tidak valid'),
  password: z.string().optional().default(''),
  peran: z.enum(['kepsek', 'operator']).default('kepsek'),
  telepon: z.string().optional().default(''),
  status: z.enum(['Aktif', 'Nonaktif']).default('Aktif'),
  createdAt: z.number().default(() => Date.now()),
});

export type AkunSekolahData = z.infer<typeof AkunSekolahSchema>;
export type AkunSekolahInput = z.input<typeof AkunSekolahSchema>;

export const DEFAULT_AKUN_SEKOLAH: AkunSekolahData[] = [
  {
    id: 'usr-kepsek-siti',
    namaLengkap: 'Dr. Hj. Siti Fatimah, M.Pd.',
    namaPanggilan: 'Bu Siti',
    nip: '197208151998032004',
    email: 'kepsek@sekolah.sch.id',
    password: '',
    peran: 'kepsek',
    telepon: '081122334455',
    status: 'Aktif',
    createdAt: Date.now() - 30 * 86400000,
  },
];

export const akunRepo = {
  async getAll(): Promise<AkunSekolahData[]> {
    const allIncludingDeleted = await genericRepo.findByKind<AkunSekolahData>('akun', true);
    if (allIncludingDeleted.length === 0) {
      for (const item of DEFAULT_AKUN_SEKOLAH) {
        await genericRepo.upsert<AkunSekolahData>('akun', item.id, item);
      }
      return DEFAULT_AKUN_SEKOLAH;
    }

    return allIncludingDeleted
      .filter((r) => r.deleted === 0)
      .map((r) => AkunSekolahSchema.parse(r.data))
      .sort((a, b) => a.createdAt - b.createdAt);
  },

  async getByPeran(peran: 'kepsek' | 'operator'): Promise<AkunSekolahData[]> {
    const all = await this.getAll();
    return all.filter((a) => a.peran === peran);
  },

  async findByEmail(email: string): Promise<AkunSekolahData | undefined> {
    const target = email.trim().toLowerCase();
    if (!target) return undefined;
    const all = await this.getAll();
    return all.find((a) => a.email.trim().toLowerCase() === target);
  },

  async getById(id: string): Promise<AkunSekolahData | undefined> {
    const rec = await genericRepo.getById<AkunSekolahData>(id);
    if (!rec || rec.deleted === 1) return undefined;
    return AkunSekolahSchema.parse(rec.data);
  },

  async create(
    data: Omit<AkunSekolahInput, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ): Promise<AkunSekolahData> {
    const existing = await this.findByEmail(data.email);
    if (existing) {
      throw new Error(`Email "${data.email}" sudah terdaftar pada akun ${existing.namaLengkap}.`);
    }

    const id = data.id || `akun-${uuidv4()}`;
    const createdAt = data.createdAt || Date.now();
    const validated = AkunSekolahSchema.parse({
      ...data,
      email: data.email.trim().toLowerCase(),
      namaLengkap: data.namaLengkap.trim(),
      namaPanggilan:
        data.namaPanggilan?.trim() || data.namaLengkap.trim().split(' ')[0] || 'Pimpinan',
      id,
      createdAt,
    });
    await genericRepo.upsert<AkunSekolahData>('akun', id, validated);
    return validated;
  },

  async update(id: string, data: Partial<AkunSekolahData>): Promise<AkunSekolahData> {
    const existing = await this.getById(id);
    if (!existing) throw new Error('Data akun tidak ditemukan');

    if (data.email) {
      const normalized = data.email.trim().toLowerCase();
      const duplicate = await this.findByEmail(normalized);
      if (duplicate && duplicate.id !== id) {
        throw new Error(`Email "${data.email}" sudah digunakan oleh akun lain.`);
      }
      data = { ...data, email: normalized };
    }

    const merged = { ...existing, ...data };
    const validated = AkunSekolahSchema.parse(merged);
    await genericRepo.upsert<AkunSekolahData>('akun', id, validated);
    return validated;
  },

  async delete(id: string): Promise<void> {
    await genericRepo.softDelete(id);
  },
};
