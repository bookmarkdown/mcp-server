---
title: MCPB bundle with an in-process stdio entry
description: Desktop hosts launch `bookmarkdown-mcp-server stdio`, which runs the full daemon in the same process and serves MCP over stdin/stdout
status: accepted
ms.date: 2026-11-29
ms.topic: architecture
---

## Context

Using the server requires Node.js, a terminal that keeps the daemon running, and copying a URL and Bearer token into the MCP host. Desktop hosts such as Claude Desktop can install an MCP Bundle (`.mcpb`): a zip with a `manifest.json` that the host launches as a stdio MCP server using its own Node.js runtime. This ADR replaces the former `docs/proposals/mcpb-desktop-bundle.md`.

## Decision

Add a `stdio` CLI mode (`bookmarkdown-mcp-server stdio`) and ship it as an `.mcpb` bundle.

* **In-process.** `stdio` starts the same daemon as `daemon` mode (WebSocket bridge, local management page, HTTP `/mcp`, settings file) and connects one MCP server to stdin/stdout through the SDK `StdioServerTransport`. Both transports use the same bridge-backed tool executor.
* **Port conflicts.** If another BookMarkdown server already holds the ports, `stdio` forwards to it ([ADR 0004](0004-stdio-forwarding-to-running-server.md)); any other conflict exits with an error, like `daemon`. A failed start calls `process.exit(1)` because a host-managed process can keep the event loop alive and the host would otherwise wait for initialize until it times out. It does not pick another port and does not forward to an existing daemon. Users run either the bundle or a separately started daemon on one machine.
* **Lifecycle follows the host.** The process stops when stdin closes or on SIGINT/SIGTERM, and exits explicitly after shutdown because a host-managed process can keep the event loop alive. Shutdown uses the daemon's drain-then-abort rules, so pending bridge requests are cleared and side-effecting operations are not retried.
* **No credentials in the manifest.** The manifest has no `user_config` token fields. Tokens stay in the per-user settings file created on first start; pairing uses the existing loopback management page and one-click pairing. The `EXTENSION_NOT_CONNECTED` message points to that page.
* **Bundle contents come from `npm pack`.** `npm run pack:mcpb` extracts the npm package, installs production dependencies, adds an icon and a generated manifest (version, tool list and Node.js requirement taken from `package.json` and the tool catalog), validates it and packs it with the pinned `@anthropic-ai/mcpb` CLI. The bundle therefore never contains local settings, tokens or development files.
* **Scope.** The bundle targets hosts that install `.mcpb` (Claude Desktop first). Other hosts keep using the HTTP daemon. The bundle is not described as a universal installer.

## Consequences

* stdout in `stdio` mode carries only JSON-RPC; startup messages and diagnostics go to stderr, as before.
* The bundle declares `node >=22.23.3`. Claude Desktop runs bundles with its built-in Node.js runtime, whose version is not documented. Both modes log the package version, mode, Node.js version and executable path to stderr at startup; Claude Desktop on Windows records server stderr in `%LOCALAPPDATA%\Claude\logs\main.log` with the `[UtilityProcess stderr]` prefix.
* Claude Desktop starts one copy of the bundle for conversations and another for Cowork and Code sessions (its shared pool). Because the ports are fixed, only the first copy runs the daemon; later copies forward to it ([ADR 0004](0004-stdio-forwarding-to-running-server.md)).
* All invariants in `AGENTS.md` (token separation, Origin and hello checks, schema validation, limits, no automatic retry) apply unchanged, because both modes share the daemon.
* Each `v*` tag builds the bundle in the `GitHub Release` workflow and attaches it to the GitHub Release for that tag. macOS verification remains open in [todo](../todo.md).

## Verification

`tests/stdio.test.mjs` covers initialize, the 21-tool list, a structured `EXTENSION_NOT_CONNECTED` tool error, the management page running in the same process, clean stdout, exit on stdin close with ports released, and failure on an occupied port. `npm run pack:mcpb` was run on Linux and the extracted bundle was started with the manifest's command from a different working directory. On Windows 11 with the MSIX build of Claude Desktop, the 0.6.0 bundle installed from Settings > Extensions and ran under Claude Desktop's built-in Node.js service; it reused the existing settings file and tokens, served the management page, and answered read-only tools over HTTP after the extension was enabled again. Its built-in Node.js was v24.22.3. The shared-pool copy failed with `EADDRINUSE`; before the explicit exit, it stayed alive and Claude Desktop reported a 60-second initialize timeout. With 0.6.2, Code sessions called tools through the forwarding copy ([ADR 0004](0004-stdio-forwarding-to-running-server.md)); see [browser integration](../browser-integration.md#狀態與驗證範圍).
