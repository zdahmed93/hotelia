import { apiSchemas, type ApiSchemaName } from '@hotelia/shared';
import { applyDecorators, type INestApplication } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiResponse,
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { z } from 'zod';

/**
 * OpenAPI from the shared Zod schemas (no class DTOs, no decorator metadata needed): routes
 * reference named components, and the components are generated with z.toJSONSchema. This
 * document is the source of packages/api-client (pnpm api:generate).
 */

/** Request bodies are published as inputs (defaults optional), everything else as outputs. */
const INPUT_SCHEMAS: ReadonlySet<ApiSchemaName> = new Set(['LoginRequest', 'RefreshRequest']);

type ComponentSchemas = NonNullable<NonNullable<OpenAPIObject['components']>['schemas']>;

const ref = (name: ApiSchemaName) => ({ $ref: `#/components/schemas/${name}` });

export const ApiJsonBody = (name: ApiSchemaName) => ApiBody({ schema: ref(name), required: true });

export const ApiJsonResponse = (status: number, name: ApiSchemaName, description: string) =>
  ApiResponse({ status, description, schema: ref(name) });

export const ApiErrorResponses = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: ERROR_DESCRIPTIONS[status] ?? 'Error',
        schema: ref('ErrorResponse'),
      }),
    ),
  );

/** Marks a route as protected by the access token (Authorization: Bearer). */
export const ApiProtected = () => applyDecorators(ApiBearerAuth('bearer'), ApiErrorResponses(401));

const ERROR_DESCRIPTIONS: Readonly<Record<number, string>> = {
  400: 'Invalid request body',
  401: 'Missing, invalid or expired credentials',
  409: 'The same client refreshed this session a moment ago (another tab): retry once',
  403: 'Role not allowed',
  429: 'Too many attempts',
};

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Hotelia API')
    .setDescription('REST API shared by the Hotelia web and mobile apps (fictional data).')
    .setVersion('0.1.0')
    .setOpenAPIVersion('3.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'bearer')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components ??= {};
  // z.toJSONSchema emits JSON Schema 2020-12, which is what OpenAPI 3.1 schema objects are;
  // the two TypeScript types only differ nominally, hence the cast.
  document.components.schemas = Object.fromEntries(
    (Object.entries(apiSchemas) as [ApiSchemaName, z.ZodType][]).map(([name, schema]) => {
      const { $schema: _ignored, ...json } = z.toJSONSchema(schema, {
        io: INPUT_SCHEMAS.has(name) ? 'input' : 'output',
        target: 'draft-2020-12',
      });
      return [name, json];
    }),
  ) as ComponentSchemas;
  return document;
}
