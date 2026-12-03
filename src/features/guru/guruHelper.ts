import type { KelasData } from '../siswa/kelasSchema';
import type { GuruData } from './guruSchema';
import type { UserAuthProfile } from '../../types/saas';
import type { ProfilData } from '../profil/schema';

/**
 * Menyaring daftar kelas yang dapat diakses oleh akun guru sesuai
 * dengan data kelas yang diinputkan/ditetapkan oleh Operator Sekolah di Master Guru Pengampu.
 */
export function getAssignedClassesForTeacher(
  allClasses: KelasData[],
  allGuru: GuruData[],
  user: UserAuthProfile | null,
  profil: ProfilData | null
): KelasData[] {
  // Jika login sebagai operator, kepsek, atau superadmin, tampilkan seluruh kelas
  const isPrivileged = user?.peran === 'operator' || user?.peran === 'kepsek' || user?.peran === 'superadmin';
  if (isPrivileged) {
    return allClasses;
  }

  // Temukan data guru pengampu yang diinput oleh operator
  const matchedGuru = allGuru.find(
    (g) =>
      (user?.email && g.email.toLowerCase() === user.email.toLowerCase()) ||
      (user?.namaLengkap && g.nama.toLowerCase().includes(user.namaLengkap.toLowerCase())) ||
      (profil?.namaGuru && g.nama.toLowerCase().includes(profil.namaGuru.toLowerCase())) ||
      (profil?.nip && g.nip && profil.nip.replace(/\D/g, '') === g.nip.replace(/\D/g, ''))
  );

  let rawAssignedClasses: string[] = [];

  if (matchedGuru?.kelas) {
    rawAssignedClasses = matchedGuru.kelas.split(',').map((c) => c.trim()).filter(Boolean);
  } else if (profil?.kelasDiampu && profil.kelasDiampu.length > 0) {
    rawAssignedClasses = profil.kelasDiampu.flatMap((c) => c.split(',')).map((c) => c.trim()).filter(Boolean);
  }

  // Jika operator belum menetapkan kelas, kembalikan daftar kelas default
  if (rawAssignedClasses.length === 0) {
    return allClasses;
  }

  // Filter daftar kelas sesuai kelas yang diampu guru dari input operator
  const matched = allClasses.filter((k) => {
    const normLabel = k.label.trim().toLowerCase().replace(/^kelas\s*/i, '');
    const normId = k.id.trim().toLowerCase();
    return rawAssignedClasses.some((assigned) => {
      const normAssigned = assigned.trim().toLowerCase().replace(/^kelas\s*/i, '');
      return (
        normLabel === normAssigned ||
        normId === normAssigned ||
        normLabel.replace(/[\s\-_]/g, '') === normAssigned.replace(/[\s\-_]/g, '') ||
        k.label.trim().toLowerCase() === assigned.trim().toLowerCase()
      );
    });
  });

  // Jika ada nama kelas yang diinput operator belum tersimpan di database kelas, buatkan entri virtual agar tetap dapat dipilih
  rawAssignedClasses.forEach((assigned) => {
    const normAssigned = assigned.trim().toLowerCase().replace(/^kelas\s*/i, '');
    const alreadyIn = matched.some((k) => {
      const normLabel = k.label.trim().toLowerCase().replace(/^kelas\s*/i, '');
      return normLabel === normAssigned || k.id === assigned;
    });
    if (!alreadyIn) {
      matched.push({
        id: `virtual-${normAssigned}`,
        label: assigned.replace(/^kelas\s*/i, '').trim(),
        tingkat: '',
        rombel: '',
        keterangan: 'Kelas Diampu (Input Operator)',
      });
    }
  });

  return matched.length > 0 ? matched : allClasses;
}
