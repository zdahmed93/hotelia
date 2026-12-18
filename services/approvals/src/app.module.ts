import { Inject, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import { ServiceKitModule, type JwtVerifier, type ServiceDatabase } from '@hotelia/service-kit';

export const SERVICE = 'approvals';
export const DATABASE = Symbol('DATABASE');

export interface AppModuleOptions {
  verifier: JwtVerifier;
  database: Pick<ServiceDatabase<Record<string, unknown>>, 'ping' | 'close'>;
}

/** Skeleton of the approvals service (pole 6, approvals 6.3, spec 001): health and authentication only. */
@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: AppModuleOptions['database']) {}

  static forRoot({ verifier, database }: AppModuleOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ServiceKitModule.forRoot({
          service: SERVICE,
          verifier,
          healthChecks: { database: () => database.ping() },
        }),
      ],
      providers: [{ provide: DATABASE, useValue: database }],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.database.close();
  }
}
