// Read-only diagnosis, authenticated recovery copy 3309 ONLY. Never prints privilege records.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
const work = 'D:/DATN/.cache/mysql-recovery-clone/1796365849271_60d5cab005';
const mariadb = createRequire('D:/DATN/backend/package.json')('mariadb');
const run = path.join(work, `privilege-diagnosis-${Date.now()}_${randomBytes(4).toString('hex')}`);
const report = { success: false, readOnly: true, port: 3309, main3306Connected: false,
  test3308Connected: false, migrationRun: false, repairRun: false, tables: [] };
let input, db;
const check = (condition, code) => { if (!condition) throw Error(code); };
try {
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) { const bytes = Buffer.from(chunk); size += bytes.length; check(size <= 8192, 'INPUT_TOO_LARGE'); chunks.push(bytes); }
  const bytes = Buffer.concat(chunks);
  try { input = JSON.parse(bytes.toString('utf8')); }
  finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
  check(typeof input.user === 'string' && /^[A-Za-z0-9_]+$/.test(input.user) && typeof input.password === 'string', 'INVALID_INPUT');
  db = await mariadb.createConnection({ host: '127.0.0.1', port: 3309, user: input.user,
    password: input.password, connectTimeout: 5000, socketTimeout: 30000, multipleStatements: false });
  const [identity] = await db.query('SELECT @@port AS port,@@datadir AS dir,VERSION() AS version,@@read_only AS readonly');
  check(Number(identity.port) === 3309 && identity.dir.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === `${work}/data`.toLowerCase()
    && identity.version.startsWith('10.4.32-MariaDB') && Number(identity.readonly) === 1, 'WRONG_RECOVERY_COPY');
  await db.query('SET SESSION TRANSACTION READ ONLY');
  for (const table of ['db', 'tables_priv', 'columns_priv', 'global_priv']) {
    const entry = { table, countReadable: false, checksumAvailable: false };
    report.tables.push(entry);
    const [metadata] = await db.query('SELECT ENGINE AS engine,TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?', ['mysql', table]);
    entry.engine = metadata?.engine; entry.type = metadata?.type;
    await db.query(`SELECT COUNT(*) AS n FROM mysql.\`${table}\``);
    entry.countReadable = true;
    const [sum] = await db.query(`CHECKSUM TABLE mysql.\`${table}\` EXTENDED`);
    const warnings = await db.query('SHOW WARNINGS');
    entry.checksumFields = Object.keys(sum ?? {});
    entry.checksumValue = sum?.Checksum === undefined ? 'FIELD_NOT_RETURNED'
      : sum.Checksum === null ? null : String(sum.Checksum);
    entry.checksumAvailable = sum?.Checksum !== null && sum?.Checksum !== undefined;
    entry.warnings = warnings.map(warning => ({ level: warning.Level, code: Number(warning.Code),
      category: /crash|corrupt|checksum|Aria/i.test(warning.Message) ? 'POSSIBLE_TABLE_CORRUPTION'
        : /read.only|read only/i.test(warning.Message) ? 'READ_ONLY_RESTRICTION'
        : /support|storage engine/i.test(warning.Message) ? 'ENGINE_LIMITATION'
        : /exist/i.test(warning.Message) ? 'OBJECT_NOT_AVAILABLE' : 'REQUIRES_REVIEW' }));
    if (warnings.length) break;
    // COUNT(*) alone may use engine metadata. Read a non-indexed field across all rows.
    // Only aggregate values leave the server; no user, password or privilege records are returned.
    const scanExpression = { db: 'OCTET_LENGTH(Select_priv)', tables_priv: 'OCTET_LENGTH(Table_priv)',
      columns_priv: 'OCTET_LENGTH(Column_priv)', global_priv: 'JSON_VALID(Priv)' }[table];
    const [scan] = await db.query(`SELECT COUNT(*) AS scanned,SUM(${scanExpression}) AS validated FROM mysql.\`${table}\``);
    entry.fullScanReadable = true;
    entry.rowsScanned = String(scan.scanned);
  }
  report.success = true;
} catch (error) {
  report.code = /^[A-Z][A-Z0-9_]+$/.test(error?.message ?? '') ? error.message : 'PRIVILEGE_DIAGNOSIS_FAILED';
  if (Number.isInteger(error?.errno)) report.databaseErrorNumber = error.errno;
  // Only the engine's diagnostic phrase; never persist SQL text or connection credentials.
  const engineError = String(error?.sqlMessage ?? '').match(/Got error\s+(\d+)\s+["']([^"'\r\n]{1,180})["']\s+from storage engine\s+['"]?Aria/i);
  if (engineError) {
    report.ariaErrorNumber = Number(engineError[1]);
    report.ariaErrorMessage = engineError[2];
    report.storageEngineError = `Got error ${engineError[1]} "${engineError[2]}" from storage engine Aria`;
  }
  process.exitCode = 1;
} finally {
  if (input) input.password = '';
  await db?.end().catch(() => {});
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Audit:', path.join(run, 'result.json'));
  console.log(JSON.stringify(report, null, 2));
}
