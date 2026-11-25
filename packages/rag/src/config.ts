import { z } from 'zod';

const ragEnvSchema = z.object({
  QDRANT_URL: z.url().default('http://localhost:6333'),
});
export type RagEnv = z.infer<typeof ragEnvSchema>;

export const loadRagEnv = (
  env: Readonly<Record<string, string | undefined>> = process.env,
): RagEnv => ragEnvSchema.parse(env);
