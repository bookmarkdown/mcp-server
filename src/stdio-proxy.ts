import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { parseHttpConfig } from './http-config.js';

const SERVER_NAME = 'bookmarkdown-mcp-server';
const PROBE_TIMEOUT_MS = 2000;
const FORWARD_TIMEOUT_MS = 120_000;

export interface StdioProxyOptions {
  env: NodeJS.ProcessEnv;
  stdin?: Readable;
  stdout?: Writable;
  onLog?: (message: string) => void;
  /** Per-request limit; a timeout fails that request only. */
  forwardTimeoutMs?: number;
}

export interface StdioProxySession {
  mcpUrl: string;
  /** Resolves with the exit code once stdin ends or the owning server stops. */
  closed: Promise<number>;
}

type JsonRpcId = string | number | null;

function post(url: string, token: string, body: string, signal: AbortSignal): Promise<Response> {
  return fetch(url, {
    method: 'POST', signal, body,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
  });
}

/** True only when the server on the local MCP port is BookMarkdown and accepts this machine's MCP token. */
async function probe(url: string, token: string): Promise<boolean> {
  try {
    const response = await post(url, token, JSON.stringify({
      jsonrpc: '2.0', id: 0, method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'bookmarkdown-stdio-proxy', version: '1.0.0' } },
    }), AbortSignal.timeout(PROBE_TIMEOUT_MS));
    if (!response.ok) return false;
    const body = await response.json() as { result?: { serverInfo?: { name?: unknown } } };
    return body.result?.serverInfo?.name === SERVER_NAME;
  } catch {
    return false;
  }
}

/**
 * When another BookMarkdown server on this machine already owns the ports
 * (for example the copy Claude Desktop starts for chat), forward stdio
 * JSON-RPC to its stateless HTTP `/mcp` endpoint instead of failing. Returns
 * undefined when the local port is not held by a BookMarkdown server that
 * accepts this machine's MCP token.
 */
export async function startStdioProxy(options: StdioProxyOptions): Promise<StdioProxySession | undefined> {
  const http = parseHttpConfig(options.env);
  const mcpUrl = `http://127.0.0.1:${http.port}/mcp`;
  if (!await probe(mcpUrl, http.token)) return undefined;

  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const controller = new AbortController();
  const inFlight = new Set<Promise<void>>();
  let exitCode = 0;
  let resolveClosed!: (code: number) => void;
  const closed = new Promise<number>((resolve) => { resolveClosed = resolve; });
  const lines = createInterface({ input: stdin, crlfDelay: Infinity });

  const write = (message: unknown) => { stdout.write(`${JSON.stringify(message)}\n`); };
  const fail = (id: JsonRpcId | undefined, message: string) => {
    if (id !== undefined) write({ jsonrpc: '2.0', id, error: { code: -32603, message } });
  };
  const stop = (code: number) => {
    exitCode = Math.max(exitCode, code);
    controller.abort();
    lines.close();
  };

  const forward = async (line: string) => {
    let id: JsonRpcId | undefined;
    try {
      const message = JSON.parse(line) as { id?: JsonRpcId };
      id = message && typeof message === 'object' && 'id' in message ? message.id : undefined;
    } catch {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    let response: Response;
    const timeout = AbortSignal.timeout(options.forwardTimeoutMs ?? FORWARD_TIMEOUT_MS);
    try {
      response = await post(mcpUrl, http.token, line, AbortSignal.any([controller.signal, timeout]));
    } catch {
      if (controller.signal.aborted) return;
      if (timeout.aborted) {
        fail(id, 'The BookMarkdown server did not answer in time.');
        return;
      }
      // The owning server is gone. Exit so the host can start a copy that owns the ports.
      fail(id, 'The BookMarkdown server that owns the local ports stopped. Restart the BookMarkdown extension in the host.');
      options.onLog?.(`BookMarkdown MCP server at ${mcpUrl} is no longer reachable; stopping the stdio forwarder.`);
      stop(1);
      return;
    }
    if (response.status === 202) return;
    if (response.status === 401) {
      // The owner restarted with a rotated token. Exit so the host starts a copy that reads the new settings.
      fail(id, 'The BookMarkdown server rejected the MCP token. Restart the BookMarkdown extension in the host.');
      options.onLog?.(`BookMarkdown MCP server at ${mcpUrl} rejected the MCP token; stopping the stdio forwarder.`);
      stop(1);
      return;
    }
    let body: unknown;
    try {
      body = response.ok ? await response.json() : undefined;
    } catch {
      body = undefined;
    }
    if (body === undefined) {
      fail(id, `BookMarkdown server returned HTTP ${response.status}.`);
      return;
    }
    write(body);
  };

  lines.on('line', (line) => {
    if (!line.trim()) return;
    const task = forward(line).finally(() => inFlight.delete(task));
    inFlight.add(task);
  });
  lines.once('close', () => {
    void Promise.allSettled([...inFlight]).then(() => resolveClosed(exitCode));
  });
  return { mcpUrl, closed };
}
