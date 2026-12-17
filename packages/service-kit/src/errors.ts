import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ErrorResponse } from '@hotelia/shared';
import type { Response } from 'express';

/**
 * Named throttlers send `Retry-After-<name>`; clients (and the HTTP spec) expect the standard
 * `Retry-After`, so the longest named value is copied there.
 */
function setStandardRetryAfter(response: Response): void {
  const seconds = Object.entries(response.getHeaders())
    .filter(([name]) => name.toLowerCase().startsWith('retry-after-'))
    .map(([, value]) => Number(value))
    .filter(Number.isFinite);
  if (seconds.length > 0) response.setHeader('Retry-After', String(Math.max(...seconds)));
}

const BODY_ERRORS: Readonly<Record<number, string>> = {
  400: 'Malformed JSON body',
  413: 'Request body too large',
  415: 'Unsupported content type',
};

/**
 * Errors thrown by the Express body parser are not HttpExceptions but carry a 4xx `status`
 * (malformed JSON, body too large): they are client errors, not 500s.
 */
function bodyParserStatus(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null || exception instanceof HttpException) {
    return undefined;
  }
  const status =
    (exception as { status?: unknown; statusCode?: unknown }).status ??
    (exception as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

const REASONS: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
};

/** Every error leaves a service with the shared ErrorResponse shape; internals never leak. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const clientError = bodyParserStatus(exception);
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (clientError ?? HttpStatus.INTERNAL_SERVER_ERROR);
    if (!(exception instanceof HttpException) && clientError === undefined) {
      this.logger.error(exception);
    }

    const raw = exception instanceof HttpException ? exception.getResponse() : undefined;
    const details = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const message =
      status === 500
        ? 'Internal server error'
        : clientError !== undefined
          ? (BODY_ERRORS[clientError] ?? REASONS[clientError] ?? 'Error')
          : typeof raw === 'string'
            ? raw
            : typeof details.message === 'string'
              ? details.message
              : (REASONS[status] ?? 'Error');

    const body: ErrorResponse = {
      statusCode: status,
      error: REASONS[status] ?? 'Error',
      message: status === 429 ? 'Too many attempts, try again later' : message,
      ...(Array.isArray(details.issues)
        ? { issues: details.issues as ErrorResponse['issues'] }
        : {}),
    };
    if (status === 429) setStandardRetryAfter(response);
    response.status(status).json(body);
  }
}
