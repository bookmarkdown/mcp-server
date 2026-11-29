---
"@bookmarkdown/mcp-server": patch
---

`stdio` forwards to an already running BookMarkdown server on the same machine (verified by its MCP token) instead of failing on the port conflict, so Claude Desktop's Cowork and Code sessions get the BookMarkdown tools.
