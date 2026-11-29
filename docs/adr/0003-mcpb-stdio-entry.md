---
title: MCPB bundle with an in-process stdio entry
description: Desktop hosts launch `bookmarkdown-mcp-server stdio`, which runs the full daemon in the same process and serves MCP over stdin/stdout
status: accepted
ms.date: 2026-11-29
ms.topic: architecture
---

## Context

Using the server requires Node.js, a terminal that keeps the daemon running, and copying a URL and Bearer token into the MCP host. Desktop hosts such as Claude Desktop can install an MCP Bundle (`.mcpb`): a zip with a `manifest.json` that the host launches as a stdio MCP server using its own Node.js runtime. The 0.4.0 release removed the earlier stdio proxy and local IPC in favour of a single HTTP daemon. This ADR replaces the former `docs/proposals/mcpb-desktop-bundle.md`.

## Decision

Add a `stdio` CLI mode (`bookmarkdown-mcp-server stdio`) and ship it as an `.mcpb` bundle.

* **In-process, not a proxy.** `stdio` starts the same daemon as `daemon` mode (WebSocket bridge, local management page, HTTP `/mcp`, settings file) and connects one MCP server to stdin/stdout through the SDK `StdioServerTransport`. Both transports use the same bridge-backed tool executor. No IPC or forwarding layer is reintroduced.
* **Port conflicts fail.** If another server already holds the HTTP or WebSocket port, `stdio` exits with an error, like `daemon`. It does not pick another port and does not forward to an existing daemon. Users run either the bundle or a separately started daemon on one machine.
* **Lifecycle follows the host.** The process stops when stdin closes or on SIGINT/SIGTERM. Shutdown uses the daemon's drain-then-abort rules, so pending bridge requests are cleared and side-effecting operations are not retried.
* **No credentials in the manifest.** The manifest has no `user_config` token fields. Tokens stay in the per-user settings file created on first start; pairing uses the existing loopback management page and one-click pairing. The `EXTENSION_NOT_CONNECTED` message points to that page.
* **Bundle contents come from `npm pack`.** `npm run pack:mcpb` extracts the npm package, installs production dependencies, adds an icon and a generated manifest (version, tool list and Node.js requirement taken from `package.json` and the tool catalog), validates it and packs it with the pinned `@anthropic-ai/mcpb` CLI. The bundle therefore never contains local settings, tokens or development files.
* **Scope.** The bundle targets hosts that install `.mcpb` (Claude Desktop first). Other hosts keep using the HTTP daemon. The bundle is not described as a universal installer.

## Consequences

* stdout in `stdio` mode carries only JSON-RPC; startup messages and diagnostics go to stderr, as before.
* The bundle declares `node >=22.23.3`. Claude Desktop runs bundles with its built-in Node.js runtime; its exact version is not documented, so real installation must confirm it before the bundle is called supported.
* All invariants in `AGENTS.md` (token separation, Origin and hello checks, schema validation, limits, no automatic retry) apply unchanged, because both modes share the daemon.
* Publishing `.mcpb` files (for example as GitHub Release assets) and real Claude Desktop plus Chrome extension verification remain open in [todo](../todo.md).

## Verification

`tests/stdio.test.mjs` covers initialize, the 21-tool list, a structured `EXTENSION_NOT_CONNECTED` tool error, the management page running in the same process, clean stdout, exit on stdin close with ports released, and failure on an occupied port. `npm run pack:mcpb` was run on Linux and the extracted bundle was started with the manifest's command from a different working directory.
