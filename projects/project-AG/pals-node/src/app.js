const http = require('node:http');
const crypto = require('node:crypto');
const { routes } = require('./routes');
const { ApiError } = require('./shared/errors');
const { errorBody, json, readJson } = require('./shared/http');

function compileRoute(route) {
  const parts = route.path.split('/').filter(Boolean);
  const names = [];
  const pattern = new RegExp(`^/${parts.map(part => {
    if (part.startsWith(':')) {
      names.push(part.slice(1));
      return '([^/]+)';
    }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/')}/?$`);
  return { ...route, pattern, names };
}

const compiledRoutes = routes.map(route => {
  const [method, path, action, status = 200] = route;
  return compileRoute({ method, path, action, status });
});

function resolveAction(services, action) {
  if (action === 'health') return () => ({ status: 'ready' });
  if (action === 'status') return () => ({ status: 'ready', service: 'pals-node' });
  if (action === 'appUpdates') return () => ({ updates: [] });
  const [moduleName, methodName] = action.split('.');
  const method = services[moduleName]?.[methodName];
  if (typeof method !== 'function') throw new Error(`Missing route handler: ${action}`);
  return method;
}

function timingEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createApp({ services, hostKey }) {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const route = compiledRoutes.find(candidate =>
        candidate.method === request.method && candidate.pattern.test(url.pathname));
      if (!route) {
        json(response, 404, { error: { code: 'not_found', message: 'Route not found.' } });
        return;
      }

      if (url.pathname.startsWith('/internal/v1/') && !timingEqual(hostKey, request.headers['x-pals-host-key'])) {
        throw new ApiError(401, 'host_untrusted', 'The host key is invalid.');
      }

      const match = url.pathname.match(route.pattern);
      const params = Object.fromEntries(route.names.map((name, index) => [name, decodeURIComponent(match[index + 1])]));
      const query = Object.fromEntries(url.searchParams);
      const body = request.method === 'GET' || request.method === 'DELETE'
        ? {}
        : await readJson(request);
      const authorization = request.headers.authorization;
      const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
      const sessionId = request.headers['x-pals-session'];
      const [tokenUser, sessionUser] = await Promise.all([
        bearer ? services.authentication.authenticate(bearer) : null,
        sessionId ? services.authentication.authenticateSession(sessionId) : null
      ]);
      const context = {
        user: tokenUser || sessionUser,
        headers: request.headers,
        params,
        query
      };
      const handler = resolveAction(services, route.action);
      const parameterValues = Object.values(params);
      let result;
      if (request.method === 'GET') {
        result = parameterValues.length
          ? await handler(context, ...parameterValues, query)
          : await handler(context, query);
      } else if (parameterValues.length) {
        result = await handler(context, ...parameterValues, body, query);
      } else {
        result = await handler(context, body, query);
      }
      json(response, route.status, result);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        console.error('Request failed:', { name: error.name, code: error.code });
      }
      json(response, error.status || 500, errorBody(error));
    }
  });
}

module.exports = { createApp };
