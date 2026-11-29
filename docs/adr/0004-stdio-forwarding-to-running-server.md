---
title: Later stdio copies forward to the running server
description: When the ports are already held by a BookMarkdown server that accepts this machine's MCP token, `stdio` forwards JSON-RPC to its HTTP `/mcp` endpoint instead of failing
status: accepted
ms.date: 2026-11-30
ms.topic: architecture
---

## Context

[ADR 0003](0003-mcpb-stdio-entry.md) runs the full daemon inside `stdio` and fails on a port conflict. Claude Desktop (Windows, 6.28899.6.0) starts one copy of the bundle for chat and another for Cowork and Code sessions (its shared pool). With fixed ports only the first copy can run, so Cowork and Code sessions had no BookMarkdown tools. Those sessions are the main use case.

## Decision

When `stdio` cannot start because a port is in use, it probes `http://127.0.0.1:<BOOKMARKDOWN_MCP_PORT>/mcp` with an `initialize` request authorized by the MCP token from the same settings file or environment.

* **Forward only to BookMarkdown.** The copy forwards only when the probe returns HTTP 200 with `serverInfo.name` `bookmarkdown-mcp-server` within 2 seconds. Otherwise it exits with the original startup error, as before.
* **Plain JSON-RPC relay.** Each stdin line is sent as one POST to the stateless JSON endpoint; responses are written to stdout as one line each, and `202` responses (notifications) write nothing. The owning server performs all authentication, schema, limit and capability checks, so the forwarder has no tool logic of its own and does not start a bridge, management page or HTTP listener.
* **Owner loss ends the forwarder.** If the owning server cannot be reached, or rejects the MCP token because it restarted with a rotated one, the pending request gets a JSON-RPC error and the forwarder exits with status 1, so the host can start a copy that owns the ports or reads the new settings. A request that exceeds the 120-second forwarding limit fails alone and the forwarder keeps running. Requests are never resent.
* **Lifecycle.** The forwarder exits with status 0 when stdin closes, after in-flight requests finish.
* The owner may be any BookMarkdown server on the machine, including a separately started `daemon`, so running a daemon and the bundle together no longer fails.

## Consequences

* The token is sent only in the `Authorization` header to the loopback port, as every HTTP MCP host already does; it never appears in arguments, URLs or logs.
* Concurrent requests from all copies share the owner's limits (`maxPendingRequests`, timeouts), as for any HTTP client.
* A port held by an unrelated program still fails, after the 2-second probe.

## Verification

`tests/stdio.test.mjs` covers forwarding `initialize`, `tools/list`, a tool call and a notification through a second copy; clean stdout and exit on stdin close while the owner keeps running; exit with an error once the owner stops; and no forwarding when the token is rejected or the port is held by a non-BookMarkdown listener. `tests/stdio-proxy.test.mjs` covers a timed-out request failing alone and exit when the token is rejected after a restart. On Windows with Claude Desktop 6.28899.6.0, the shared-pool copy of 0.6.2 forwarded (`negotiated protocol version: 2025-11-25`, 21 tools) and a Code session called `devices.list` and `browser.countOpenWindows`.
