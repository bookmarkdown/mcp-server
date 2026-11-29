# @bookmarkdown/mcp-server

## 0.7.1

### Patch Changes

- 9489f0a: `stdio` exits explicitly after stdin closes, even when the host keeps the event loop alive. The stdio forwarder fails only the affected request when it times out, and exits when the running server rejects its MCP token after a token rotation, so the host restarts it with the new settings.

## 0.7.0

### Minor Changes

- 447c790: Add a `stdio` CLI mode for MCP Bundle (`.mcpb`) desktop hosts such as Claude Desktop. It runs the full daemon (extension bridge, local settings page, HTTP endpoint) in the same process and serves MCP over stdin/stdout. `npm run pack:mcpb` builds the bundle. The `EXTENSION_NOT_CONNECTED` message now points to the local settings page for one-click pairing.

### Patch Changes

- 9e7c8c8: Log the package version, mode and Node.js runtime (version and executable path) to stderr at startup, so desktop hosts that run the bundle with their own Node.js show which runtime they use. Exit explicitly when startup fails, so a host that keeps the process alive sees the failure instead of waiting for initialize.
- 9e7c8c8: `stdio` forwards to an already running BookMarkdown server on the same machine (verified by its MCP token) instead of failing on the port conflict, so Claude Desktop's Cowork and Code sessions get the BookMarkdown tools.

## 0.6.0

### Minor Changes

- ff1da12: Add library write tools for saved bookmarks and tags through authenticated extension instances: bookmarks.create, bookmarks.update, bookmarks.delete, bookmarks.replaceTags, bookmarks.setTagMembership, tags.create, tags.createPath, tags.update and tags.delete, plus the read-only tags.previewDelete. bookmarks.create and bookmarks.update accept optional tagPaths (`::`-separated hierarchy paths) alongside tagIds; missing path segments are created and the leaf tags assigned in the same atomic transaction, which rolls back on failure. Mutations are never retried automatically.
- 6fc0542: Add browser.searchTabs and browser.readTabContent for filtered tab discovery and bounded page-text reading (the only tool that returns page content). tags.previewDelete now returns directChildNames and uncategorizedCount to match the companion extension.

## 0.5.0

### Minor Changes

- dd6d9fd: Add read-only tags.search and bookmarks.search tools for saved bookmark tag intersections. AI hosts can discover exact tag keywords and submit AND queries through authenticated extension instances, with bounded metadata and pagination.
  
  Keep denied WebSocket upgrades graceful on Windows, with bounded cleanup and explicit shutdown tracking, so clients reliably receive the HTTP denial status.

### Patch Changes

- dd6d9fd: Synchronize English and Traditional Chinese README release status and management-page descriptions with the 0.4.1 release. Add a Traditional Chinese settings guide, update language navigation, and distinguish source integration evidence from published-artifact verification.

## 0.4.2

### Patch Changes

- 7065b5f: Add explicit Chrome extension pairing and copy-link actions to the local management page. Prefill the user-provided extension ID, allow a browser-local override and selection of a running local/LAN WS endpoint, and create a CSRF-protected fragment handoff using only the currently active bridge token. The companion extension imports an unsaved draft, clears URL parameters and asks the user to test before explicitly saving and enabling.
  
  Restore the approved BMD logo colors in the management header and favicon: black on light backgrounds and white on dark backgrounds, independently of the page's accent color.

## 0.4.1

### Patch Changes

- 6aa1905: Add guided management setup with separate Agent/extension credentials, secret-free templates, adjacent feedback, running/pending token states and a browser-local reminder to update clients after restart. Add an explicit CSRF-protected connection check through HTTP initialize, tools/list and read-only tab counting without new MCP tools or browser mutations. Preserve the empty-device error contract and provide actionable pairing guidance.
  
  Document local/private LAN WS setup without mandatory TLS in the updated companion extension, its save-and-enable flow and bounded retry diagnostics. Separate the released 0.4.0 WS baseline from unreleased source UX, optional WSS, physical-device deployments and product-host verification boundaries.
  
  Keep in-flight HTTP replies in the shutdown drain until flushed; force-close HTTP sockets only after an expired drain with unfinished requests. Close rejected WebSocket upgrade sockets after their HTTP reply is flushed.

## 0.4.0

### Minor Changes

- acf3879: Create persistent per-user settings and random tokens on first CLI launch, expose a local settings and device-status page, and support optional multi-device LAN HTTP/WS without requiring TLS or preconfigured extension IDs.
- acf3879: Replace the stdio proxy and local IPC with a loopback MCP Streamable HTTP daemon endpoint. Agents connect directly to /mcp using BOOKMARKDOWN_MCP_TOKEN bearer authentication. Remove the proxy subcommand and BOOKMARKDOWN_IPC_PIPE_NAME; retain the extension WebSocket contract and browser tools. Update migration instructions and package smoke verification.

## 0.3.0

### Minor Changes

- 78e7620: Print extension connection instructions and credential-redacted lifecycle diagnostics to stderr, including probe success and handshake rejection hints. Add a proxy startup reminder while preserving MCP-only stdout.
- 78e7620: Support macOS installation and daemon/proxy IPC using a private per-user Unix domain socket under /tmp. Keep paths below the macOS socket limit and validate CLI, IPC permissions, lifecycle, routing, and clean package installation on macOS in GitHub Actions.

### Patch Changes

- ff1ac99: Add a step-by-step push and release workflow for maintainers.

## 0.2.1

### Patch Changes

- e45ff7c: Simplify releases around `main`, tighten publish validation, and document npm installation for Windows and Linux.
- c84d984: Run cross-platform CI explicitly for automated Version Packages pull requests.

## 0.2.0

### Minor Changes

- e5ae4c5: Add Linux local IPC support and TLS-protected private-LAN
  WebSocket bindings.

## 0.1.3

### Patch Changes

- Align the package version with the corrected npm release tag.

## 0.1.1

### Patch Changes

- 0787f81: Prepare the package for public npm distribution with reproducible builds and release metadata.
