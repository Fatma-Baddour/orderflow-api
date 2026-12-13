import type { IncomingMessage, ServerResponse } from 'http';
import { getHandler } from '../dist/serverless';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const appHandler = await getHandler();
  return appHandler(req, res);
}
