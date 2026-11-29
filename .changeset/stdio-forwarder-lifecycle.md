---
"@bookmarkdown/mcp-server": patch
---

`stdio` exits explicitly after stdin closes, even when the host keeps the event loop alive. The stdio forwarder fails only the affected request when it times out, and exits when the running server rejects its MCP token after a token rotation, so the host restarts it with the new settings.
