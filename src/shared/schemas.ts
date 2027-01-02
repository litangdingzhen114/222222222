import { z } from 'zod';

const jobKindSchema = z.coerce.number().int().min(0).max(4);
const roomSchema = z.coerce.number().int().min(0).max(2);
const sizeSchema = z.coerce.number().int().min(32).max(62);
const durationSchema = z.coerce.number().int().min(10).max(30);
const frameStyleSchema = z.enum(['walnut', 'gold', 'ebony', 'none']);
const presetSchema = z.enum(['studio', 'macro', 'clean']);
const dependsOnSchema = z.array(z.coerce.number().int().positive()).max(20);

export const createJobSchema = z.object({
  title: z.string().trim().min(1, '任务名称不能为空').max(32, '任务名称最多 32 字'),
  kind: jobKindSchema.default(0),
  room: roomSchema.default(0),
  size: sizeSchema.default(50),
  duration: durationSchema.default(15),
  callout: z.string().trim().min(1).max(12).default('麦秆为羽'),
  frameStyle: frameStyleSchema.default('walnut'),
  preset: presetSchema.default('studio'),
  note: z.string().trim().max(240).optional(),
  dependsOn: dependsOnSchema.default([]),
  runNow: z.boolean().optional(),
});

export const updateJobSchema = z.object({
  title: z.string().trim().min(1, '任务名称不能为空').max(32, '任务名称最多 32 字').optional(),
  kind: jobKindSchema.optional(),
  room: roomSchema.optional(),
  size: sizeSchema.optional(),
  duration: durationSchema.optional(),
  callout: z.string().trim().min(1).max(12).optional(),
  frameStyle: frameStyleSchema.optional(),
  preset: presetSchema.optional(),
  note: z.string().trim().max(240).optional(),
  dependsOn: dependsOnSchema.optional(),
  runNow: z.boolean().optional(),
});

export const rejectJobSchema = z.object({
  reason: z.string().trim().max(120).optional().default(''),
  rerun: z.boolean().optional().default(false),
});

export const orchestratorModeSchema = z.object({
  autoSchedule: z.boolean(),
});

export const artworkUploadSchema = z.object({
  filename: z.string().trim().min(1).max(120).default('custom.png'),
  dataUrl: z
    .string()
    .regex(/^data:image\/[a-zA-Z0-9.+-]+;base64,.+$/, '仅支持有效的 Base64 图片格式'),
});

const coreRoiSchema = z
  .object({
    left: z.number(),
    top: z.number(),
    width: z.number().positive(),
    height: z.number().positive(),
  })
  .nullable()
  .optional();

export const renderRequestSchema = z.object({
  job: z.object({
    id: z.coerce.number().int().positive(),
    title: z.string().trim().min(1).max(64).default('未命名任务'),
    kind: jobKindSchema,
    room: roomSchema.optional().default(0),
    size: sizeSchema.optional().default(50),
    duration: durationSchema.optional().default(15),
    callout: z.string().trim().max(12).optional().default('麦秆为羽'),
    frameStyle: frameStyleSchema.optional().default('walnut'),
    preset: presetSchema.optional().default('studio'),
    note: z.string().trim().max(240).optional().default(''),
  }),
  artworkDataUrl: z.string().nullable().optional(),
  artworkTitle: z.string().trim().max(40).optional().default('鹤舞朝阳'),
  referenceDataUrl: z.string().nullable().optional(),
  referenceCoreRoi: coreRoiSchema,
  referenceTitle: z.string().trim().max(40).optional().default('最新成品'),
});

export const exportRequestSchema = z.object({
  project: z.string().trim().max(40).optional().default('鹤舞朝阳'),
  items: z
    .array(
      z.object({
        id: z.coerce.number().int().optional(),
        title: z.string().optional(),
        filename: z.string().min(1).max(120),
        url: z.string().min(1),
        qa: z.unknown().optional(),
        workflow: z.string().nullable().optional(),
      }),
    )
    .min(1, '暂无可导出的已采用成品'),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export type RejectJobInput = z.infer<typeof rejectJobSchema>;
export type RenderRequestInput = z.infer<typeof renderRequestSchema>;
export type ExportRequestInput = z.infer<typeof exportRequestSchema>;
