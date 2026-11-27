import { createMcpHandler, hostHeaderValidationResponse, localhostAllowedHostnames, localhostAllowedOrigins,
  originValidationResponse } from '@modelcontextprotocol/server';
import registry from '../../server.json';
import { createGuideServer } from './server';

const endpoint = new URL(registry.remotes[0].url);
const hosts = [endpoint.hostname, ...localhostAllowedHostnames()];
const origins = [endpoint.hostname, ...localhostAllowedOrigins()];
const mcp = createMcpHandler(createGuideServer, { maxRequestBodySize: 262_144 });
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

function withMcpHeaders(response: Response) {
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

export default {
  async fetch(request: Request, env: { MCP_REGISTRY_PROOF?: string } = {}) {
    const path = new URL(request.url).pathname;
    const denied = hostHeaderValidationResponse(request, hosts) ?? originValidationResponse(request, origins);
    if (denied) return withMcpHeaders(denied);
    if (path === '/.well-known/mcp-registry-auth' && env.MCP_REGISTRY_PROOF && ['GET', 'HEAD'].includes(request.method)) {
      return new Response(request.method === 'HEAD' ? null : env.MCP_REGISTRY_PROOF + '\n', {
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (path !== endpoint.pathname) return new Response('Not found', { status: 404, headers });
    return withMcpHeaders(await mcp.fetch(request));
  },
};
