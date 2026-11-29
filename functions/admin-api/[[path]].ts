import {
  PagesContext,
  authorizeAdminRequest,
  handleCorsPreflight,
  jsonEdgeResponse,
  resolveUpstreamOrigin,
} from '../_lib/edgeHelpers';
import { withAdminAudit, type AdminAuditContext } from '../_lib/adminAudit';
import { handleAdminRealDataRoute } from '../_lib/adminRealDataRoutes';

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method === 'OPTIONS') {
    return handleCorsPreflight(context.request, context.env);
  }
  return withAdminAudit(context, (audit) => handleAdminApiAlias(context, audit));
}

async function handleAdminApiAlias(
  context: PagesContext,
  audit: AdminAuditContext
): Promise<Response> {
  const { request, env } = context;
  const incomingUrl = new URL(request.url);
  const path = incomingUrl.pathname.replace(/\/+$/, '');
  const upstreamOrigin = resolveUpstreamOrigin(env);

  const auth = await authorizeAdminRequest(request, env, upstreamOrigin);
  if (auth.actor) audit.actor = auth.actor;

  if (!auth.hasToken) {
    return jsonEdgeResponse(
      { error: 'Administrator authentication is required.' },
      401,
      request,
      undefined,
      env
    );
  }
  if (!auth.isAdmin) {
    return jsonEdgeResponse(
      { error: 'Administrator elevation is required.' },
      403,
      request,
      undefined,
      env
    );
  }

  if (path === '/admin-api/overview' && request.method === 'GET') {
    const response = await handleAdminRealDataRoute('/api/admin/overview', request, env, upstreamOrigin);
    if (response) return response;
  }

  return jsonEdgeResponse({ error: `Admin endpoint ${path} unavailable.` }, 404, request, undefined, env);
}
