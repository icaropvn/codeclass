const forwardedHeaders = [
  'accept',
  'content-type',
  'cookie',
  'origin',
  'stripe-signature',
];

function unavailable(status) {
  return Response.json(
    { message: 'API temporariamente indisponível.' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function onRequest({ request, env }) {
  const configuredOrigin = env.RENDER_API_ORIGIN;
  const clientIp = request.headers.get('cf-connecting-ip');
  if (
    !configuredOrigin ||
    !URL.canParse(configuredOrigin) ||
    !/^[a-f0-9]{64}$/.test(env.PAGES_PROXY_SECRET ?? '') ||
    !clientIp
  )
    return unavailable(503);

  const origin = new URL(configuredOrigin);
  if (origin.protocol !== 'https:' || origin.origin !== configuredOrigin)
    return unavailable(503);

  const url = new URL(request.url);
  origin.pathname = url.pathname;
  origin.search = url.search;
  const headers = new Headers();
  for (const name of forwardedHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set('x-codeclass-proxy-secret', env.PAGES_PROXY_SECRET);
  headers.set('x-codeclass-client-ip', clientIp);

  try {
    const upstream = await fetch(new Request(origin, request), {
      headers,
      redirect: 'manual',
      cache: 'no-store',
    });
    const response = new Response(upstream.body, upstream);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch {
    return unavailable(502);
  }
}
