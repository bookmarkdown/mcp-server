# AGENTS.md

所有 AI coding agent 的唯一規範來源；`CLAUDE.md` 與 `.github/copilot-instructions.md` 只指向本檔。

## 專案範圍

BookMarkdown MCP daemon：MCP host 透過本機或區網 Streamable HTTP `/mcp` 呼叫；sibling repo 的 browser extension 以 WebSocket client 連入。

* 不在本 repo 實作或修改 extension（manifest、service worker、options UI、權限），也不新增假 MV3 extension；WebSocket 行為用一般 Node.js client 測試
* Chrome、extension 與指定 MCP host 的真實整合未驗證前，不宣稱跨專案相容
* 除非使用者明確要求，不發布 npm、不 commit、不 push、不修改 sibling repo

## 指令

```text
npm ci                  # Node.js 22.23.3+（.nvmrc），npm + package-lock.json
npm test                # 先 build 再執行 node:test
npm run typecheck
npm run build
npm run dev -- daemon   # development 模式
npm run pack:mcpb       # 產生 build/mcpb/*.mcpb
```

先跑能檢查該行為的窄測試，再依風險跑完整 test、typecheck、build；不宣稱未執行的檢查已通過。CI 在 Ubuntu、Windows、macOS 驗證，但不代表真實 extension／MCP host 互通。

## 架構與安全不變條件

* MCP transport：SDK v2 `NodeStreamableHTTPServerTransport`，每個 POST 獨立 server／transport、無狀態 JSON；每次請求驗證 Bearer、Host、Origin，不提供 CORS
* stdout 不輸出協定訊息；診斷與錯誤寫 stderr
* HTTP 與 WebSocket 預設 loopback；區網開關只接受 loopback／RFC1918 peers 與私有 Host，TLS 選配；port 占用或設定失效時啟動失敗並清理，不掃描替代 port
* CLI 只接受 `daemon` 與 `stdio`（MCPB 桌面安裝包用，同一行程內跑完整 daemon，[ADR 0003](docs/adr/0003-mcpb-stdio-entry.md)；port 已由 BookMarkdown server 占用時改為轉送到它的 HTTP `/mcp`，[ADR 0004](docs/adr/0004-stdio-forwarding-to-running-server.md)）；不從 `NODE_ENV` 推斷 runtime mode。設定檔首次建立兩組獨立 token（agent、extension），ENV 優先；設定頁僅限本機，保存後重啟生效
* WebSocket Origin 必須符合 `chrome-extension://[a-p]{32}` 且 hello ID 等於 Origin ID，並通過 pairing token；production 有設 `BOOKMARKDOWN_EXTENSION_IDS` 時才檢查清單。Origin 不是認證
* Token 不得出現在 transport URL、命令列參數、log、MCP 回覆或 source control。唯一例外是本機管理頁經 CSRF 保護的[一鍵配對](docs/settings.md#one-click-extension-pairing)，只在 extension URL fragment 帶入 bridge token
* 所有訊息、參數、回覆驗證 schema；維持 payload、連線、instance、pending request 與 timeout 上限；只接受 allowlist 操作
* request／response 以唯一 ID 關聯且限定原連線；逾時、斷線、取消、shutdown 時清除 pending state；副作用操作結果不明時不自動重送
* 所有 agent 共用 instances 與工具權限，沒有每個 agent 的隔離
* 變更 wire format 前，先核對兩側實作與 [browser-integration](docs/browser-integration.md)

## MCP 工具邊界

以 `src/tools/catalog.ts` 為準（21 個）：

* 裝置與分頁：`devices.list`、`browser.countOpenTabs`、`browser.countOpenWindows`、`browser.listTabs`、`browser.searchTabs`，以及 `browser.openTab`、`browser.closeTab`、`browser.moveTab`（只移到不同的一般視窗）
* 頁面內容：`browser.readTabContent` 是唯一回傳頁面文字的工具，有界、分段（[ADR 0002](docs/adr/0002-bounded-tab-content-reading.md)）
* 查詢：`tags.search`、`bookmarks.search`
* Library 寫入：`bookmarks.create`／`update`／`delete`／`replaceTags`／`setTagMembership`、`tags.create`／`createPath`／`update`／`delete`；`tags.previewDelete` 為唯讀預覽

Extension 負責排除 incognito，server 無法驗證。標題、URL 與頁面文字可能敏感：絕不記錄 payload，錯誤訊息不含 token、敏感 URL 或頁面內容。不新增 SQL、任意 browser operation、上列以外的寫入或跨裝置 tab transfer；新能力需要產品需求、授權邊界、協定與測試。

## 文件與決策

格式與責任分工見 [documentation-conventions](docs/documentation-conventions.md)。

* `docs/adr/`：架構決策；`docs/proposals/`：未定案方案；`docs/todo.md`：集中待辦
* `docs/features.md` 隨工具變更同步；README 只在安裝、設定或使用流程改變時更新
* npm 最新版可能落後 source（`npm view @bookmarkdown/mcp-server version`）；未發布功能不得寫成 npm 已提供。版本由 changesets 管理，對外變更要附 `.changeset/*.md`
* 文件只寫現況：不寫「已移除」「不再」「舊版」「改為」這類變更敘述；刪除功能或內容時直接刪掉相關句子，不留說明。歷史由 git log、CHANGELOG 與被取代的 ADR 保存。例外：防止風險的不變條件可以寫成禁止事項（例如「token 不得出現在 URL」）
* 個人或工具專屬的進度紀錄不放在本 repo

## Skills

`.agents/skills/`（Claude Code 經 `.claude/skills` symlink 讀取）：`mcp-live-testing`、`frontend-design`、`grilling`。只在任務明確符合或使用者要求時使用。

## 溝通

* 使用正體中文，簡潔回答重點；技術研究內容以英文為主
* 若 `docs/todo.md` 或進行中的計畫與使用者最新決定衝突，以最新決定為準
