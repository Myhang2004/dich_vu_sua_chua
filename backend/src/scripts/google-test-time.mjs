// DATETIME(3) fixture parameters must be explicit UTC strings. The connector's
// text protocol formats Date objects using the Node process's local timezone.
export function googleTestSqlUtc(value) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw Error('INVALID_TEST_TIME');
  return value.toISOString().slice(0, 23).replace('T', ' ');
}
