---
"@bookmarkdown/mcp-server": minor
---

Add a `stdio` CLI mode for MCP Bundle (`.mcpb`) desktop hosts such as Claude Desktop. It runs the full daemon (extension bridge, local settings page, HTTP endpoint) in the same process and serves MCP over stdin/stdout. `npm run pack:mcpb` builds the bundle. The `EXTENSION_NOT_CONNECTED` message now points to the local settings page for one-click pairing.
