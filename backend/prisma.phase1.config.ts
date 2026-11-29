// Offline schema tooling only. Never loads .env or connects to the application DB.
import {defineConfig} from 'prisma/config';
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {path: 'prisma/migrations'},
  datasource: {url: 'mysql://offline:offline@127.0.0.1:1/DO_NOT_CONNECT'},
});
