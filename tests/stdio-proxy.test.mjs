import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { startStdioProxy } from '../dist/stdio-proxy.js';

const token = 'p'.repeat(48);

// A stand-in owner: answers the forwarding probe as BookMarkdown, then hands tool calls to `onCall`.
async function fakeOwner(t, onCall) {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const message = JSON.parse(body);
      if (message.method === 'initialize') {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-11-25', capabilities: {}, serverInfo: { name: 'bookmarkdown-mcp-server', version: 'test' } } }));
        return;
      }
      onCall(message, response);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  return server.address().port;
}

async function forwarder(port, options = {}) {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const lines = [];
  let buffer = '';
  stdout.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) { lines.push(JSON.parse(buffer.slice(0, newline))); buffer = buffer.slice(newline + 1); }
  });
  const session = await startStdioProxy({ env: { BOOKMARKDOWN_MCP_PORT: String(port), BOOKMARKDOWN_MCP_TOKEN: token }, stdin, stdout, ...options });
  assert.ok(session, 'probe accepts the fake owner');
  const send = (message) => stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const next = async (id) => {
    for (let i = 0; i < 200; i += 1) {
      const found = lines.find((line) => line.id === id);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`no response for ${id}`);
  };
  return { session, stdin, send, next };
}

test('a timed-out request fails alone and the forwarder keeps running', async (t) => {
  let calls = 0;
  const port = await fakeOwner(t, (message, response) => {
    calls += 1;
    if (calls === 1) return; // never answers
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { tools: [] } }));
  });
  const proxy = await forwarder(port, { forwardTimeoutMs: 200 });
  proxy.send({ id: 1, method: 'tools/call', params: { name: 'devices.list', arguments: {} } });
  assert.match((await proxy.next(1)).error.message, /did not answer in time/);
  proxy.send({ id: 2, method: 'tools/list', params: {} });
  assert.deepEqual((await proxy.next(2)).result, { tools: [] });
  proxy.stdin.end();
  assert.equal(await proxy.session.closed, 0);
});

test('a rejected token after a restart stops the forwarder', async (t) => {
  const port = await fakeOwner(t, (_message, response) => { response.writeHead(401); response.end(); });
  const proxy = await forwarder(port);
  proxy.send({ id: 'call', method: 'tools/list', params: {} });
  assert.match((await proxy.next('call')).error.message, /rejected the MCP token/);
  assert.equal(await proxy.session.closed, 1);
});
