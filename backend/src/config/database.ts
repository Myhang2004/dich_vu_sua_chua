import { PrismaMariaDb } from "@prisma/adapter-mariadb";

import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "./env.js";
import { withServiceLifecycle } from "../shared/service-lifecycle.js";
import {paymentSessionOptions} from '../modules/payment/sandbox-payment-policy.js';

const databaseUrl = new URL(env.DATABASE_URL);

const databaseName = databaseUrl.pathname.replace(/^\//, "");

if (!databaseName) {
  throw new Error("DATABASE_URL chưa có tên database");
}

const adapter = new PrismaMariaDb({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || "3306"),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: databaseName,
  connectionLimit: env.DATABASE_CONNECTION_LIMIT,
  ...paymentSessionOptions(env),
});

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
  });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
}

export const prisma=basePrisma.$extends({query:{serviceRequest:{
  create({args,query}){args.data=withServiceLifecycle(args.data);return query(args)},
  update({args,query}){args.data=withServiceLifecycle(args.data);return query(args)},
  updateMany({args,query}){args.data=withServiceLifecycle(args.data);return query(args)},
  upsert({args,query}){args.create=withServiceLifecycle(args.create);args.update=withServiceLifecycle(args.update);return query(args)},
  createMany({args,query}){args.data=Array.isArray(args.data)?args.data.map(withServiceLifecycle):withServiceLifecycle(args.data);return query(args)},
}}}) as unknown as PrismaClient;
