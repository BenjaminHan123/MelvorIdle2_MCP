import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';

export const id = z.string().min(1).max(100).regex(/^[a-z0-9][a-z0-9-]*$/);
export const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

export function ok(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

export function problem(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}
