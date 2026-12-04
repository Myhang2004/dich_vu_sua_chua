// Exact locations approved for the local main MariaDB deployment.
// Neither test/recovery directories nor arbitrary paths are accepted.
export function isApprovedMainDatabaseDirectory(value: string): boolean {
  const directory = value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
  return directory === 'c:/xampp/mysql/data' || directory === 'd:/fixlinkdata/mariadb-main/data';
}
