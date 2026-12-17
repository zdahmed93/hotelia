import { z } from 'zod';
import { parseBrokers } from './brokers.js';

/**
 * Common configuration of a service (spec 001, research R2), read from the single root .env:
 * `<PREFIX>_PORT` and `<PREFIX>_DATABASE_URL` (PREFIX = service name in upper snake case, e.g.
 * LLM_GATEWAY for llm-gateway), then the settings shared by every service. A service adds its own
 * variables through `extra`.
 */
export interface ServiceConfig<E extends z.ZodRawShape = Record<never, never>> {
  service: string;
  port: number;
  databaseUrl: string;
  jwksUrl: string;
  /** OTLP/HTTP endpoint of the trace collector; unset = tracing off. */
  otlpEndpoint: string | undefined;
  kafkaBrokers: string[];
  nodeEnv: string | undefined;
  extra: z.output<z.ZodObject<E>>;
}

export const envPrefix = (service: string): string => service.toUpperCase().replace(/-/g, '_');

const postgresUrl = (name: string) =>
  z
    .string({ error: `${name} is not set (see .env.example)` })
    .trim()
    .min(1, `${name} is not set (see .env.example)`)
    .refine((v) => /^postgres(ql)?:\/\//.test(v), `${name} must be a postgresql:// URL`);

export function loadServiceConfig<E extends z.ZodRawShape = Record<never, never>>(
  service: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
  extra?: E,
): ServiceConfig<E> {
  const prefix = envPrefix(service);
  const portName = `${prefix}_PORT`;
  const dbName = `${prefix}_DATABASE_URL`;
  const schema = z.object({
    [portName]: z.coerce
      .number({ error: `${portName} must be a port number` })
      .int()
      .min(1, `${portName} must be between 1 and 65535`)
      .max(65_535, `${portName} must be between 1 and 65535`),
    [dbName]: postgresUrl(dbName),
    JWT_PUBLIC_JWKS_URL: z
      .url({ error: 'JWT_PUBLIC_JWKS_URL must be the URL of the identity JWKS (see .env.example)' })
      .default('http://localhost:4010/.well-known/jwks.json'),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    KAFKA_BROKERS: z.string().trim().default('localhost:9092'),
    NODE_ENV: z.string().optional(),
  });
  const normalized = Object.fromEntries(
    Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ''),
  );
  const base = schema.safeParse(normalized);
  if (!base.success) {
    throw new Error(`Invalid configuration of ${service}:\n${z.prettifyError(base.error)}`);
  }
  const extraResult = z.object(extra ?? ({} as E)).safeParse(normalized);
  if (!extraResult.success) {
    throw new Error(`Invalid configuration of ${service}:\n${z.prettifyError(extraResult.error)}`);
  }
  const values = base.data as Record<string, unknown>;
  return {
    service,
    port: values[portName] as number,
    databaseUrl: values[dbName] as string,
    jwksUrl: values.JWT_PUBLIC_JWKS_URL as string,
    otlpEndpoint: values.OTEL_EXPORTER_OTLP_ENDPOINT as string | undefined,
    kafkaBrokers: parseBrokers(values.KAFKA_BROKERS as string),
    nodeEnv: values.NODE_ENV as string | undefined,
    extra: extraResult.data,
  };
}
