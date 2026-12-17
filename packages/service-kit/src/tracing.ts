import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';

/**
 * OpenTelemetry of every service (constitution XI; spec 001, research R13): incoming HTTP
 * requests and outgoing fetch calls are traced, and the W3C `traceparent` is propagated, so one
 * question gives one trace across gateway → knowledge → llm-gateway (and Kafka through the event
 * envelope). Export: OTLP/HTTP to Jaeger locally, to CloudWatch / AgentCore Observability online.
 *
 * The only file allowed to import the OpenTelemetry SDK (ESLint). Call startTracing() at the very
 * top of main.ts, BEFORE importing the application, so that node:http is instrumented.
 * No request or response body is recorded: only methods, routes, statuses and durations
 * (personal data never reaches a trace).
 */

let sdk: NodeSDK | undefined;

export function startTracing(
  service: string,
  endpoint: string | undefined = process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
): void {
  if (sdk || !endpoint || process.env.OTEL_SDK_DISABLED === 'true') return;
  sdk = new NodeSDK({
    serviceName: service,
    traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, '')}/v1/traces` }),
    instrumentations: [
      new HttpInstrumentation({
        // Health checks would flood the traces.
        ignoreIncomingRequestHook: (request) => request.url?.startsWith('/health') ?? false,
      }),
      new UndiciInstrumentation(),
    ],
  });
  sdk.start();
  const stop = () => void shutdownTracing();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

/** Flushes the pending spans (end of scripts, shutdown). */
export async function shutdownTracing(): Promise<void> {
  const current = sdk;
  sdk = undefined;
  await current?.shutdown().catch(() => undefined);
}
