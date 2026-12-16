import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { RetentionSweeper } from './privacy/infrastructure/schedule/retention-sweeper.js';
import type { Env } from './shared/infrastructure/config/env.schema.js';
import { setupDocs } from './shared/infrastructure/docs/docs.setup.js';
import { configureHttp } from './shared/infrastructure/http/configure-http.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  configureHttp(app, config);
  setupDocs(app);
  await app.listen(config.get('PORT', { infer: true }));
  // La pasada diaria de borrado por plazo corre solo en el servidor HTTP: ningún comando la arranca.
  app.get(RetentionSweeper).start();
}
await bootstrap();
