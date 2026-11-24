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

const REASONS: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
};

/** Every error leaves the API with the shared ErrorResponse shape; internals never leak. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (!(exception instanceof HttpException)) this.logger.error(exception);

    const raw = exception instanceof HttpException ? exception.getResponse() : undefined;
    const details = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const message =
      status === 500
        ? 'Internal server error'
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
