import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Request, Response } from 'express';

type RequestWithId = Request & { id?: string };

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();
    const statusCode = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = exception instanceof HttpException
      ? exception.getResponse()
      : null;
    const message = typeof exceptionResponse === 'string'
      ? exceptionResponse
      : statusCode >= 500 ? 'Internal server error' : 'Request failed';
    const requestId = request.id
      ?? response.getHeader('x-request-id')?.toString()
      ?? 'unknown';

    if (statusCode >= 500) {
      this.logger.error({
        err: exception,
        requestId,
        method: request.method,
        url: request.url,
        statusCode,
      }, `${request.method} ${request.url} - ${statusCode}`);
    }

    response.status(statusCode).json({
      success: false,
      statusCode,
      error: {
        code: statusCode === 413 ? 'PAYLOAD_TOO_LARGE'
          : statusCode === 415 ? 'UNSUPPORTED_MEDIA_TYPE'
          : statusCode === 400 ? 'BAD_REQUEST'
          : statusCode === 404 ? 'NOT_FOUND'
          : statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_FAILED',
        message,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId,
    });
  }
}
