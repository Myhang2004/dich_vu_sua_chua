import {z} from 'zod';
export const incidentInputSchema=z.object({
  deviceTypeId:z.string().regex(/^[1-9]\d{0,18}$/),
  description:z.string().trim().min(3).max(2000),
}).strict();
export const incidentOutputSchema=z.object({
  deviceMatch:z.enum(['MATCH','MISMATCH','UNCLEAR']),
  observations:z.array(z.string().trim().min(1).max(500)).max(4),
  suggestions:z.array(z.object({problemTypeId:z.string().regex(/^[1-9]\d{0,18}$/),explanation:z.string().trim().min(1).max(500)}).strict()).max(3),
  questions:z.array(z.string().trim().min(1).max(300)).max(3),
  limitation:z.string().trim().min(1).max(600),
}).strict();
export type IncidentOutput=z.infer<typeof incidentOutputSchema>;
export interface IncidentImage {mimeType:string;bytes:Buffer}
export interface IncidentCatalog {deviceId:string;deviceName:string;problems:Array<{id:string;name:string;description:string|null}>}
