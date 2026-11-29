import type { EventEmitter } from 'node:events';
import type { Readable, Writable } from 'node:stream';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { startDaemon, type DaemonStartOptions, type DaemonService } from './daemon/service.js';
import { createMcpServer } from './server.js';

type SignalTarget = Pick<EventEmitter, 'once' | 'off'>;

export interface StdioStartOptions extends DaemonStartOptions {
  stdin?: Readable;
  stdout?: Writable;
}

export interface StdioSession {
  daemon: DaemonService;
  /** Resolves after the MCP server and the daemon have both shut down. */
  closed: Promise<void>;
  close(): Promise<void>;
}

/**
 * MCP over stdio for desktop hosts that launch the server themselves (MCPB).
 * The same process also runs the daemon, so the extension bridge, the local
 * management page and the HTTP endpoint keep working. stdout carries only
 * JSON-RPC; all diagnostics go to `onLog` (stderr in the CLI).
 */
export async function startStdio(options: StdioStartOptions = {}): Promise<StdioSession> {
  const signalTarget: SignalTarget = options.signalTarget ?? process;
  const { daemon } = await startDaemon({ ...options, signalTarget });
  const server = createMcpServer(daemon.createToolExecutor());
  const transport = new StdioServerTransport(options.stdin ?? process.stdin, options.stdout ?? process.stdout);

  let closing: Promise<void> | undefined;
  let resolveClosed!: () => void;
  const closed = new Promise<void>((resolve) => { resolveClosed = resolve; });
  const close = () => {
    closing ??= (async () => {
      signalTarget.off('SIGINT', close);
      signalTarget.off('SIGTERM', close);
      const results = await Promise.allSettled([server.close(), daemon.close()]);
      resolveClosed();
      const errors = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (errors.length) throw new AggregateError(errors.map((r) => r.reason), 'Stdio shutdown was incomplete.');
    })();
    return closing;
  };
  signalTarget.once('SIGINT', close);
  signalTarget.once('SIGTERM', close);

  // The host ends the session by closing stdin; the transport then closes the server.
  server.server.onclose = () => { void close().catch(() => { process.exitCode = 1; }); };
  try {
    await server.connect(transport);
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
  return { daemon, closed, close };
}
