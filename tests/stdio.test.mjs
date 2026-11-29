import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cliPath = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const projectRoot = fileURLToPath(new URL('..', import.meta.url));

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function within(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message())), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function startStdio(t, env) {
  const configDirectory = mkdtempSync(join(tmpdir(), 'bmd-stdio-'));
  t.after(() => rmSync(configDirectory, { recursive: true, force: true }));
  const child = spawn(process.execPath, [cliPath, 'stdio'], {
    cwd: projectRoot,
    env: { ...process.env, BOOKMARKDOWN_CONFIG_FILE: join(configDirectory, 'config.json'), ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const state = { stdout: '', stderr: '', messages: [], waiters: [] };
  child.stdout.on('data', (chunk) => {
    state.stdout += chunk.toString('utf8');
    let newline;
    while ((newline = state.stdout.indexOf('\n')) >= 0) {
      const line = state.stdout.slice(0, newline);
      state.stdout = state.stdout.slice(newline + 1);
      // Every stdout line must be a JSON-RPC message; anything else breaks the host.
      const message = JSON.parse(line);
      assert.equal(message.jsonrpc, '2.0');
      state.messages.push(message);
      for (const waiter of [...state.waiters]) waiter();
    }
  });
  child.stderr.on('data', (chunk) => { state.stderr += chunk.toString('utf8'); });
  const exited = new Promise((resolve) => child.once('close', (code, signal) => resolve({ code, signal })));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const response = (id) => within(new Promise((resolve) => {
    const check = () => {
      const found = state.messages.find((message) => message.id === id);
      if (found) { state.waiters.splice(state.waiters.indexOf(check), 1); resolve(found); }
    };
    state.waiters.push(check);
    check();
  }), 5000, () => `No response for request ${id}: ${state.stderr}`);
  const ready = within(new Promise((resolve, reject) => {
    child.stderr.on('data', () => { if (/running on stdio/.test(state.stderr)) resolve(); });
    child.once('close', () => reject(new Error(`stdio server exited early: ${state.stderr}`)));
  }), 5000, () => `stdio startup timed out: ${state.stderr}`);
  return { child, state, send, response, ready, exited };
}

test('stdio mode serves MCP on stdin/stdout, keeps the bridge running and exits when stdin closes', async (t) => {
  const httpPort = await freePort();
  const wsPort = await freePort();
  const session = startStdio(t, { BOOKMARKDOWN_MCP_PORT: String(httpPort), BOOKMARKDOWN_WS_PORT: String(wsPort) });
  await session.ready;
  assert.match(session.state.stderr, new RegExp(`settings page: http://127\\.0\\.0\\.1:${httpPort}/`));
  assert.ok(session.state.stderr.includes(`(stdio) on Node.js ${process.version} (${process.execPath})`), session.state.stderr);

  session.send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'stdio-test', version: '1.0.0' } } });
  const initialized = await session.response(1);
  assert.equal(initialized.result.serverInfo.name, 'bookmarkdown-mcp-server');
  session.send({ method: 'notifications/initialized' });

  session.send({ id: 2, method: 'tools/list' });
  const listed = await session.response(2);
  assert.equal(listed.result.tools.length, 21);

  session.send({ id: 3, method: 'tools/call', params: { name: 'devices.list', arguments: {} } });
  const devices = await session.response(3);
  // No extension is paired yet: the tool answers with a structured MCP error, not a crash.
  assert.equal(devices.result.isError, true, JSON.stringify(devices.result));
  assert.equal(JSON.parse(devices.result.content[0].text).error.code, 'EXTENSION_NOT_CONNECTED');

  // The daemon side (management page, extension WebSocket) runs in the same process.
  const page = await fetch(`http://127.0.0.1:${httpPort}/`);
  assert.equal(page.status, 200);
  await page.arrayBuffer();

  session.child.stdin.end();
  const exit = await within(session.exited, 5000, () => `stdio shutdown timed out: ${session.state.stderr}`);
  assert.equal(exit.code, 0);
  assert.equal(session.state.stdout, '');
  for (const port of [httpPort, wsPort]) {
    const rebound = createNetServer();
    await new Promise((resolve, reject) => { rebound.once('error', reject); rebound.listen(port, '127.0.0.1', resolve); });
    await new Promise((resolve) => rebound.close(resolve));
  }
});

test('stdio mode fails instead of picking another port when the daemon port is taken', async (t) => {
  const occupied = createNetServer();
  await new Promise((resolve) => occupied.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => occupied.close(resolve)));
  // The interval keeps the event loop alive, like a host-managed utility process.
  const keepAlive = `--import=data:text/javascript,${encodeURIComponent('setInterval(() => {}, 1000)')}`;
  const session = startStdio(t, { BOOKMARKDOWN_MCP_PORT: String(occupied.address().port), BOOKMARKDOWN_WS_PORT: String(await freePort()), NODE_OPTIONS: keepAlive });
  session.ready.catch(() => undefined);
  const exit = await within(session.exited, 5000, () => `stdio did not exit: ${session.state.stderr}`);
  assert.equal(exit.code, 1);
  assert.match(session.state.stderr, /BookMarkdown MCP server failed to start/);
  assert.equal(session.state.stdout, '');
  assert.equal(session.state.messages.length, 0);
});
