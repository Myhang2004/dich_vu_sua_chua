import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateDeviceTypeInput, CreateProblemTypeInput, UpdateDeviceTypeInput, UpdateProblemTypeInput } from "./catalog.schema.js";

interface AuditContext { adminUserId: string; ipAddress: string | null; userAgentHash: string | null }

function serialize<T extends { id: bigint }>(item: T) { return { ...item, id: item.id.toString() }; }

function conflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError(409, "CATALOG_ITEM_ALREADY_EXISTS", "Danh mục này đã tồn tại");
  }
  throw error;
}

export async function listActiveDeviceTypes() {
  const items = await prisma.deviceType.findMany({
    where: { isActive: true },
    select: { id: true, name: true, description: true, iconUrl: true, inspectionFee: true },
    orderBy: { name: "asc" },
  });
  return items.map(serialize);
}

export async function listActiveProblemTypes(deviceTypeId: string) {
  const device = await prisma.deviceType.findFirst({ where: { id: BigInt(deviceTypeId), isActive: true }, select: { id: true } });
  if (!device) throw new AppError(404, "DEVICE_TYPE_NOT_FOUND", "Không tìm thấy loại thiết bị");
  const items = await prisma.problemType.findMany({
    where: { deviceTypeId: device.id, isActive: true },
    select: { id: true, deviceTypeId: true, name: true, description: true, estimatedDurationMinutes: true },
    orderBy: { name: "asc" },
  });
  return items.map((item) => ({ ...serialize(item), deviceTypeId: item.deviceTypeId.toString() }));
}

export async function listCatalogForAdmin() {
  const items = await prisma.deviceType.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, description: true, iconUrl: true, inspectionFee: true, isActive: true, createdAt: true,
      _count: { select: { serviceRequests: true } },
      problemTypes: {
        orderBy: { name: "asc" },
        select: {
          id: true, deviceTypeId: true, name: true, description: true,
          estimatedDurationMinutes: true, isActive: true,
          _count: { select: { serviceRequests: true } },
          requiredSkills: { select: { skill: { select: { id: true, name: true } } } },
        },
      },
    },
  });
  return items.map((device) => ({
    ...serialize(device),
    inspectionFee: device.inspectionFee.toString(),
    problemTypes: device.problemTypes.map((problem) => ({
      ...serialize(problem), deviceTypeId: problem.deviceTypeId.toString(),
      requiredSkills: problem.requiredSkills.map((mapping) => ({ id: mapping.skill.id.toString(), name: mapping.skill.name })),
    })),
  }));
}

async function audit(tx: Prisma.TransactionClient, context: AuditContext, action: string, resourceId: bigint) {
  await tx.securityAuditLog.create({ data: { userId: BigInt(context.adminUserId), eventType: "ADMIN_ACTION", success: true, ipAddress: context.ipAddress, userAgentHash: context.userAgentHash, metadata: { action, resourceId: resourceId.toString() } } });
}

export async function createDeviceType(input: CreateDeviceTypeInput, context: AuditContext) {
  try {
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.deviceType.create({ data: input, select: { id: true, name: true, description: true, iconUrl: true, inspectionFee: true, isActive: true } });
      await audit(tx, context, "DEVICE_TYPE_CREATED", created.id);
      return created;
    });
    return { ...serialize(item), inspectionFee: item.inspectionFee.toString() };
  } catch (error) { return conflict(error); }
}

export async function updateDeviceType(id: string, input: UpdateDeviceTypeInput, context: AuditContext) {
  try {
    const item = await prisma.$transaction(async (tx) => {
      const current = await tx.deviceType.findUnique({ where: { id: BigInt(id) }, select: { id: true } });
      if (!current) throw new AppError(404, "DEVICE_TYPE_NOT_FOUND", "Không tìm thấy loại thiết bị");
      const updated = await tx.deviceType.update({ where: { id: current.id }, data: input, select: { id: true, name: true, description: true, iconUrl: true, inspectionFee: true, isActive: true } });
      await audit(tx, context, "DEVICE_TYPE_UPDATED", updated.id);
      return updated;
    });
    return { ...serialize(item), inspectionFee: item.inspectionFee.toString() };
  } catch (error) { return conflict(error); }
}

export async function createProblemType(input: CreateProblemTypeInput, context: AuditContext) {
  try {
    const item = await prisma.$transaction(async (tx) => {
      const device = await tx.deviceType.findUnique({ where: { id: BigInt(input.deviceTypeId) }, select: { id: true } });
      if (!device) throw new AppError(404, "DEVICE_TYPE_NOT_FOUND", "Không tìm thấy loại thiết bị");
      const skillIds = input.requiredSkillIds.map(BigInt);
      if (skillIds.length && await tx.skill.count({ where: { id: { in: skillIds }, isActive: true } }) !== skillIds.length) throw new AppError(422, "INVALID_REQUIRED_SKILLS", "Có kỹ năng không tồn tại hoặc đã ngừng hoạt động");
      const created = await tx.problemType.create({ data: { deviceTypeId: device.id, name: input.name, description: input.description, estimatedDurationMinutes: input.estimatedDurationMinutes }, select: { id: true, deviceTypeId: true, name: true, description: true, estimatedDurationMinutes: true, isActive: true } });
      if (skillIds.length) await tx.problemRequiredSkill.createMany({ data: skillIds.map((skillId) => ({ problemTypeId: created.id, skillId, isRequired: true, importanceWeight: 1 })) });
      await audit(tx, context, "PROBLEM_TYPE_CREATED", created.id);
      return created;
    });
    return { ...serialize(item), deviceTypeId: item.deviceTypeId.toString() };
  } catch (error) { return conflict(error); }
}

export async function updateProblemType(id: string, input: UpdateProblemTypeInput, context: AuditContext) {
  try {
    const item = await prisma.$transaction(async (tx) => {
      const current = await tx.problemType.findUnique({ where: { id: BigInt(id) }, select: { id: true } });
      if (!current) throw new AppError(404, "PROBLEM_TYPE_NOT_FOUND", "Không tìm thấy loại sự cố");
      const { requiredSkillIds, ...data } = input;
      if (requiredSkillIds) {
        const skillIds = requiredSkillIds.map(BigInt);
        if (skillIds.length && await tx.skill.count({ where: { id: { in: skillIds }, isActive: true } }) !== skillIds.length) throw new AppError(422, "INVALID_REQUIRED_SKILLS", "Có kỹ năng không tồn tại hoặc đã ngừng hoạt động");
        await tx.problemRequiredSkill.deleteMany({ where: { problemTypeId: current.id } });
        if (skillIds.length) await tx.problemRequiredSkill.createMany({ data: skillIds.map((skillId) => ({ problemTypeId: current.id, skillId, isRequired: true, importanceWeight: 1 })) });
      }
      const updated = await tx.problemType.update({ where: { id: current.id }, data, select: { id: true, deviceTypeId: true, name: true, description: true, estimatedDurationMinutes: true, isActive: true } });
      await audit(tx, context, "PROBLEM_TYPE_UPDATED", updated.id);
      return updated;
    });
    return { ...serialize(item), deviceTypeId: item.deviceTypeId.toString() };
  } catch (error) { return conflict(error); }
}
