import type { Instrumentation } from 'next';

// Use route templates only. Never forward request URLs, headers, bodies or exception messages.
export const onRequestError: Instrumentation.onRequestError = (_error, request, context) => {
  console.error(JSON.stringify({ event: 'request_error', route: context.routePath,
    method: request.method, type: context.routeType, revision: process.env.VERCEL_GIT_COMMIT_SHA }));
};
