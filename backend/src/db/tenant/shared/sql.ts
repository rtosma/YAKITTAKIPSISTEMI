import { BadRequestError, NotFoundError } from '../../../utils/errors';

/**
 * updateVehicle/updateTank (ve kısmen updateDriver) aynı deseni tekrarlıyordu:
 * gelen `data`'dan izin verilen kolonlarla dinamik bir SET listesi kurup
 * `UPDATE <table> SET ... WHERE id=$n RETURNING *` çalıştırmak, satır yoksa
 * hata fırlatmak. Hangi alanların güncellenebilir olduğuna ve değerlerin
 * nasıl normalize edileceğine (örn. vehicles'taki "Atanmadı" sentinel
 * temizliği) hâlâ çağıran karar verir — burada yalnızca ortak SQL inşası var.
 */
export async function buildDynamicUpdate(
  client: import('pg').PoolClient,
  table: 'vehicles' | 'tanks' | 'drivers',
  id: string,
  fields: Array<{ column: string; value: unknown }>,
  notFoundMessage: string
): Promise<any> {
  if (fields.length === 0) {
    throw new BadRequestError('Güncellenecek alan bulunamadı.');
  }

  const setClauses = fields.map((f, idx) => `${f.column} = $${idx + 1}`);
  const values: unknown[] = fields.map((f) => f.value);
  values.push(id);

  const result = await client.query(
    `UPDATE ${table} SET ${setClauses.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values
  );
  // TEST-1003'ün DELETE'te bulduğu AYNI "sahte başarı/yanlış durum kodu"
  // sınıfı: satır 0 dönmesi (ID hiç yok YA DA RLS başka bir tenant'ın
  // satırını gizledi) önceden düz bir Error'a (→ 500 Internal Server Error,
  // yanlış statü kodu + günlüklerde gerçek bir sunucu çökmesiymiş gibi
  // "CRITICAL_UNHANDLED_EXCEPTION" gürültüsü) düşüyordu. Doğru durum bu bir
  // istemci hatası (404), bir sunucu hatası değil.
  if (result.rows.length === 0) throw new NotFoundError(notFoundMessage);
  return result.rows[0];
}

// Şoför/araç formlarının "atanmadı" durumu için kullandığı sentinel değerler —
// bunlardan biri gelirse ilişki NULL'a çekilir (bkz. createDriver/updateDriver).
export const UNASSIGNED_SENTINELS = new Set(['Atanmadı', 'Yok', '']);
