import { createStudioApp, normalizeVercelRequest } from '../src/server/app.js';

const cloudApp = createStudioApp({ mode: 'cloud' });

async function dispatch(request: Request): Promise<Response> {
  return cloudApp.fetch(normalizeVercelRequest(request));
}

export async function GET(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function POST(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return dispatch(request);
}
