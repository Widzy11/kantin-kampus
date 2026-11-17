export function toPostgres(sql) {
  let index = 0;
  return sql
    .replace(/\?/g, () => `$${++index}`)
    .replace(/DATE\(created_at\)\s*=\s*CURDATE\(\)/gi, 'created_at::date = CURRENT_DATE')
    .replace(/CURDATE\(\)/gi, 'CURRENT_DATE');
}
export function returningPrimaryKey(tableName) {
  return tableName.toLowerCase() === 't_sesi' ? 'id_sesi' : 'id';
}
