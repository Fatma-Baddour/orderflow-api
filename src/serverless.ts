import type { IncomingMessage, ServerResponse } from 'http';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

let handlerPromise: Promise<RequestHandler> | null = null;

export function getHandler(): Promise<RequestHandler> {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      const app = await NestFactory.create(AppModule);
      await configureApp(app);
      await app.init();
      return app.getHttpAdapter().getInstance() as RequestHandler;
    })();
  }
  return handlerPromise;
}
