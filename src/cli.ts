#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startDaemon } from './daemon/service.js';
import type { RuntimeMode } from './config.js';
import { SettingsStore } from './settings.js';
import { startStdio } from './stdio.js';
import { startStdioProxy } from './stdio-proxy.js';
import { PACKAGE_VERSION } from './version.js';

export async function runCli(
  runtimeMode: RuntimeMode = 'production',
): Promise<void> {
  try {
    const [requestedMode, ...extraArguments] = process.argv.slice(2);
    const mode = requestedMode ?? 'daemon';
    if (
      (mode !== 'daemon' && mode !== 'stdio') ||
      extraArguments.length > 0
    ) {
      throw new Error(
        'Usage: bookmarkdown-mcp-server [daemon|stdio] (defaults to daemon).',
      );
    }

    // Desktop hosts run the server with their own bundled Node.js; log which one.
    console.error(`BookMarkdown MCP server ${PACKAGE_VERSION} (${mode}) on Node.js ${process.version} (${process.execPath})`);
    const settings = await SettingsStore.load();
    if (mode === 'stdio') {
      const env = settings.effectiveEnv();
      const onLog = (message: string) => console.error(message);
      let session;
      try {
        session = await startStdio({ env, settings, runtimeMode, onLog });
      } catch (error) {
        // Hosts such as Claude Desktop start more than one copy; later copies forward to the one that owns the ports.
        const proxy = isPortInUse(error) ? await startStdioProxy({ env, onLog }) : undefined;
        if (!proxy) throw error;
        console.error(`BookMarkdown MCP server already runs on this machine; forwarding stdio to ${proxy.mcpUrl}.`);
        process.exit(await proxy.closed);
      }
      console.error(`BookMarkdown MCP server running on stdio. Pair the extension from the settings page: ${session.daemon.managementUrl}`);
      // A host-managed process can keep the event loop alive after stdin closes; exit once shutdown is done.
      void session.closed.then(() => setImmediate(() => process.exit()));
      return;
    }
    const result = await startDaemon({
      env: settings.effectiveEnv(), settings,
      runtimeMode,
      onLog: (message) => console.error(message),
    });
    console.error(
      `BookMarkdown daemon listening on ${result.daemon.mcpUrl} and ${result.daemon.webSocketUrl}.\n` +
      `Open the settings page in your browser: ${new URL('/', result.daemon.mcpUrl).href}`,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown startup error.';
    process.exitCode = 1;
    // Exit explicitly: hosts such as Claude Desktop run the server in a process
    // whose event loop stays alive, and wait for initialize until they time out.
    const exit = () => process.exit(1);
    setTimeout(exit, 1000).unref();
    process.stderr.write(`BookMarkdown MCP server failed to start: ${message}\n`, exit);
  }
}

function isPortInUse(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'EADDRINUSE') return true;
  return error instanceof Error && /EADDRINUSE|already in use/.test(error.message);
}

function isExecutedFile(): boolean {
  const entrypoint = process.argv[1];
  if (!entrypoint) {
    return false;
  }

  try {
    return realpathSync(entrypoint) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isExecutedFile()) {
  void runCli('production');
}
