import { z } from 'zod';

/** Environment read by the db scripts (migrate, seed). */
export const dbEnvSchema = z.object({
  DATABASE_URL: z
    .string({ error: 'DATABASE_URL is not set (see .env.example)' })
    .trim()
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL must be a postgresql:// URL'),
  DEMO_PASSWORD: z
    .string()
    .trim()
    .min(8, 'DEMO_PASSWORD must be at least 8 characters')
    .default('hotelia-demo'),
});

export type DbEnv = z.infer<typeof dbEnvSchema>;

export function loadDbEnv(env: NodeJS.ProcessEnv = process.env): DbEnv {
  const result = dbEnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
