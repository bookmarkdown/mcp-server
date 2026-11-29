---
"@bookmarkdown/mcp-server": patch
---

Log the package version, mode and Node.js runtime (version and executable path) to stderr at startup, so desktop hosts that run the bundle with their own Node.js show which runtime they use. Exit explicitly when startup fails, so a host that keeps the process alive sees the failure instead of waiting for initialize.
