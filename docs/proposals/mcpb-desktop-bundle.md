---
title: "MCPB 桌面端單擊安裝包規劃"
description: "將 BookMarkdown MCP Server 封裝為 .mcpb（MCP Bundle）以降低桌面 AI App 使用門檻的未定案規劃。"
ms.date: 2026-11-28
ms.topic: concept
status: proposed
---

> **Status:** `proposed`（未定案規劃，尚未實作）。目前正式 CLI 仍僅支援 `daemon` 模式（Streamable HTTP `/mcp`），不提供 `stdio` 入口或 `.mcpb` 產物；現行規格見[架構文件](../architecture.md)與[功能清單](../features.md)。

## 目標與背景

目前使用 BookMarkdown MCP Server 需要安裝 Node.js 22.23.3+、在終端機維持前景 `npx`／daemon 程序，並於兩端手動配置 URL 與 token。這套流程適合開發者與多 Agent／LAN 場景，但對「只使用桌面 AI App（例如 Claude Desktop）、沒有自備 API Key、也不習慣開終端機」的一般進階付費 AI 用戶門檻偏高。

本規劃目標是在**不重寫核心、不引入雲端中繼、維持 100% Local-first 隱私**的前提下，於本 repository 內直接產出可發佈於 GitHub Releases 的 `.mcpb`（MCP Bundle，原 `.dxt`）單擊安裝包，讓支援 `.mcpb` 的桌面 App 使用者可透過「下載 → 雙擊／拖入安裝 → 一鍵配對 Chrome 擴充」完成串接。

## 架構方向（薄包裝複用現有核心）

現有模組邊界已將工具契約、MCP server 註冊與 WebSocket bridge 分離，轉為 `.mcpb` 不需另開專案：

* **直接複用**：[server.ts](../../src/server.ts)（`createMcpServer`）、[tools/catalog.ts](../../src/tools/catalog.ts)（21 個工具契約）、[bridge/service.ts](../../src/bridge/service.ts)（`BridgeService` 與 WebSocket v2 契約）及 [settings.ts](../../src/settings.ts)（`SettingsStore`）。
* **新增薄 `stdio` 入口**：為 `.mcpb` 專屬模式接上 MCP SDK `StdioServerTransport`，維持 `stdout` 僅輸出 JSON-RPC、所有診斷日誌寫入 `stderr`；啟動時同步開啟本機 `ws://127.0.0.1:38471/` 接受 companion extension 連線。
* **配對體驗延續**：評估在 `.mcpb` 啟動時同步提供本機管理頁（僅限 loopback），沿用既有的[一鍵配對](../settings.zh-TW.md#一鍵套件配對)流程，避免使用者在桌面端與瀏覽器間手動複製 token。
* **封裝與發佈**：新增 MCPB `manifest.json`（`server.type: "node"`、icon、必要設定欄位）與打包腳本，將編譯後 `dist/` 與精簡 production 依賴打包為 `.mcpb` 並納入 release 產物。

## 待決事項與設計風險

正式實作前需先拍板以下項目，並以新 ADR 記錄跨工作階段決策（現行架構已移除舊版 stdio proxy）：

1. **與既有 HTTP `daemon` 的 Port 共存策略**：若使用者同時開啟 Claude Desktop（`.mcpb` 佔用 `38471`）又手動啟動 `daemon`（供 Codex 或其他 HTTP host 連線），需決定要「嚴格失敗並提示 port 占用（維持不掃描替代 port 原則）」，或允許 `.mcpb` 偵測到本機已有 daemon 時改採薄轉發模式。
2. **內建 Node.js Runtime 版本相容**：目前 `package.json` 要求 `node >= 22.23.3`，需確認目標桌面 App（如 Claude Desktop）內建 Node 版本，避免因 runtime 落差導致安裝後無法啟動。
3. **首次安裝後的配對引導**：雙擊裝完 `.mcpb` 時擴充套件尚未完成配對，需確認 `EXTENSION_NOT_CONNECTED` 錯誤訊息或引導文案能清楚提示使用者開啟本機管理頁完成一鍵連接。
4. **客戶端覆蓋邊界**：`.mcpb` 主要改善支援 MCP Bundle 的桌面端（優先為 Claude Desktop）；不支援 `.mcpb` 的工具（如 Codex、遠端網頁版 AI）仍由既有的 Streamable HTTP `daemon`（或日後另行評估的遠端中繼方案）覆蓋，不把 `.mcpb` 宣稱為全平台通用解。
5. **安全邊界維持**：不得因加入 `stdio` 或 `user_config` 而破壞既有 token 隔離、WebSocket Origin／hello 檢查、schema 驗證或「副作用操作不自動重送」等不變條件。

## 預計完成與驗證條件

* 補齊 ADR 定義 `.mcpb` 專屬 `stdio` 入口與 `daemon` 模式的邊界，且既有 HTTP daemon 契約與測試不受破壞。
* 完成 `manifest.json` schema 驗證與打包產物檢查（確認不含個人設定、token 或開發暫存檔）。
* 補上 Node.js `stdio` + WebSocket bridge contract 測試（確認 `stdout` 無協定外輸出，關閉時正確清理 listener 與 pending state）。
* 於真實桌面端（如 Claude Desktop）與真實 Chrome companion extension 完成雙擊安裝、一鍵配對、工具呼叫與退出清理的實機驗證並記錄環境版本。
