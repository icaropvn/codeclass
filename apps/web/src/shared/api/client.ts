import createClient from 'openapi-fetch';
import type { paths } from './schema';

export const api = createClient<paths>({
  baseUrl: '/',
  fetch: (request) =>
    fetch(request, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    }),
});

export function isAccessFailure(response: Response) {
  return (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 404
  );
}
