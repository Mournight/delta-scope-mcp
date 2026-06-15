# DeltaScope MCP

[![npm version](https://img.shields.io/npm/v/delta-scope.svg)](https://www.npmjs.com/package/delta-scope) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

[中文](../README.md) · **日本語** · [English](README.en.md)

テキストモデル向けのフロントエンド動的デバッグ MCP — 画像入力をサポートしないモデルでもフロントエンドの動的挙動を理解できるようにします。

## コアコンセプト

- **初期静的インターフェースマップ** → `page_map` がページ構造を出力（landmarks / interactives / panels / overlays）
- **差分 delta** → `timeline_get_delta` が意味イベントタイムラインを出力
- **フォーカス追跡** → `focus_set` で関心要素のみ追跡、トークン節約

## クイックスタート

**ユーザー**: MCP クライアントに `"command": "npx", "args": ["-y", "delta-scope@latest"]` を設定するだけです。詳細は下記 [MCP クライアント設定](#mcp-クライアント設定) をご覧ください。

**開発者**（コントリビュート）：

```bash
git clone https://github.com/Mournight/delta-scope-mcp.git delta-scope && cd delta-scope
npm install
npx playwright install chromium

# テスト実行
npm test

# 型チェック
npm run typecheck

# サービス起動（開発モード）
npm start
```

## MCP クライアント設定

DeltaScope は stdio トランスポートの MCP サーバーです。**手動インストール不要**、`npx` が自動処理します。

> `npx -y` が delta-scope と依存関係（Playwright + Chromium 含む）を自動ダウンロードします。**初回起動時はブラウザダウンロードに約 30 秒、以降は即座に起動**します。

---

### A. 標準 `mcpServers` JSON 形式（大多数のクライアント）

以下のクライアントはすべて同じ JSON 構造を使用し、設定ファイルのパスのみ異なります：

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

| クライアント | 設定ファイルパス | 備考 |
|-------------|----------------|------|
| **Claude Desktop** | macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`<br>Windows: `%APPDATA%\Claude\claude_desktop_config.json` | 再起動で反映 |
| **Claude Code** | プロジェクト級 `.mcp.json` または `~/.claude.json` | CLI：`claude mcp add --transport stdio --scope project delta-scope -- npx -y delta-scope@latest` |
| **Cursor** | プロジェクトルート `.cursor/mcp.json` | MCP パネルで緑色状態を確認 |
| **Windsurf** | macOS/Linux: `~/.codeium/windsurf/mcp_config.json`<br>Windows: `%APPDATA%\Codeium\Windsurf\mcp_config.json` | Settings → Cascade → MCP Servers |
| **Antigravity** | `~/.gemini/antigravity/mcp_config.json` | MCP Store パネルで管理 |
| **Roo Code / ZooCode** | プロジェクト級 `.roo/mcp.json`（Roo Code は ZooCode に改名） | グローバル設定も対応 |
| **Kiro** | プロジェクト級 `.kiro/settings/mcp.json` またはグローバル `~/.kiro/settings/mcp.json` | `disabled` / `autoApprove` フィールド対応 |
| **KimiCode** | `~/.kimi/mcp.json` またはプロジェクト級 `.kimi/mcp.json` | CLI：`kimi mcp add` |
| **OpenClaw** | `~/.openclaw/openclaw.json` の `mcpServers` キー | CLI：`openclaw mcp add` |
| **Trae** | Settings → MCP パネルで追加、標準 JSON 貼り付け | npx / uvx 推奨 |
| **ZCode** (Z.AI) | Settings → MCP パネル | 標準 `mcpServers` JSON |

---

### B. VS Code (Copilot / Continue / GitHub Copilot)

VS Code はネストされた `mcp` → `servers` 構造を使用します（**`"mcp.servers"` のフラットキーではありません**）：

`settings.json` または `.vscode/mcp.json`：

```json
{
  "mcp": {
    "servers": {
      "delta-scope": {
        "command": "npx",
        "args": ["-y", "delta-scope@latest"]
      }
    }
  }
}
```

CLI で追加：

```bash
code --add-mcp '{"name":"delta-scope","command":"npx","args":["-y","delta-scope@latest"]}'
```

---

### C. OpenCode / KiloCode

OpenCode と KiloCode は `mcp` キー（`mcpServers` ではなく）を使用し、`opencode.json`（OpenCode）または `kilo.jsonc`（KiloCode）に設定します：

```json
{
  "mcp": {
    "delta-scope": {
      "type": "local",
      "command": ["npx", "-y", "delta-scope@latest"]
    }
  }
}
```

| クライアント | 設定ファイルパス |
|-------------|----------------|
| **OpenCode** | プロジェクト級 `opencode.json` またはグローバル `~/.config/opencode/opencode.json` |
| **KiloCode** | プロジェクト級 `kilo.jsonc` / `.kilo/kilo.jsonc` またはグローバル `~/.config/kilo/kilo.jsonc` |

---

### D. Codex (OpenAI)

Codex は **TOML** 形式を使用し、`~/.codex/config.toml`（グローバル）または `.codex/config.toml`（プロジェクト級）に設定します：

```toml
[mcp_servers.delta-scope]
command = "npx"
args = ["-y", "delta-scope@latest"]
```

---

### E. HermesAgent (Nous Research)

HermesAgent は **YAML** 形式を使用し、`~/.hermes/config.yaml` に設定します：

```yaml
mcp_servers:
  delta-scope:
    command: "npx"
    args: ["-y", "delta-scope@latest"]
```

---

### グローバルインストール（オプション、起動高速化）

```bash
npm install -g delta-scope
```

設定が `"command": "delta-scope"` に簡略化されます（args 不要）。

### 接続確認

| クライアント | 確認方法 |
|-------------|---------|
| Claude Code | `/mcp` を入力して接続済みサーバーを確認 |
| Claude Desktop | 再起動後、Settings → Developer → MCP を確認 |
| Cursor | MCP パネルの緑色接続状態を確認 |
| Windsurf | Settings → Cascade → MCP Servers |
| Kiro | コマンドパレットで "MCP" を検索 |
| KimiCode | `kimi mcp list` を実行またはセッションで `/mcp` を入力 |
| OpenCode / KiloCode | Settings → MCP サーバーリスト |
| Codex | 歯車アイコンを右クリックして config.toml を開く |

---

### 開発者：ローカルソースデバッグ

ソースをクローンし、MCP クライアントをローカルコードに接続、変更即座に反映。

#### 1. クローン＆インストール

```bash
git clone https://github.com/Mournight/delta-scope-mcp.git delta-scope && cd delta-scope
npm install
npx playwright install chromium
```

#### 2. MCP クライアント設定

**ホットリロード（開発推奨）** — `tsx --watch` でソース変更時に自動再起動：

```json
{
  "mcpServers": {
    "delta-scope-dev": {
      "command": "npx",
      "args": ["tsx", "--watch", "/absolute/path/to/delta-scope/src/index.ts"]
    }
  }
}
```

再起動後、クライアントは自動または手動で再接続（Cursor: パネルの再起動ボタン、Claude Code: `/mcp` → restart、VS Code / Kiro: 通常自動）。

**ビルドモード** — 本番に近い動作、変更後に手動 `npm run build` が必要：

```bash
npm run build
```

```json
{
  "mcpServers": {
    "delta-scope-dev": {
      "command": "node",
      "args": ["/absolute/path/to/delta-scope/dist/index.js"]
    }
  }
}
```

> `/absolute/path/to/delta-scope` はローカルクローンの絶対パスに置き換えてください。

#### 3. デバッグワークフロー

```
ウィンドウ 1（delta-scope ソース）:  エディタで src/ を開く  ← AI ここでコード修正
ウィンドウ 2（対象テストプロジェクト）: MCP 接続済 → AI テスト → 問題発見 → ウィンドウ 1 で修正 → 自動反映
```

```bash
npm test             # テスト実行
npm run typecheck    # 型チェック
```

---

## ワークフロー

```
1. session_create     → ブラウザセッション作成
2. page_open          → 対象ページを開く
3. page_map           → ページ構造マップを取得
4. focus_set          → フォーカス対象を設定
5. timeline_start     → 録画開始
6. page_action        → アクション実行（click / hover / type / scroll / keydown）
7. timeline_stop      → 録画停止＆コンパイル
8. timeline_get_delta → 意味差分を取得
9. timeline_get_anomalies → 異常リストを取得
```

## MCP ツール（23 個）

| ツール | 説明 |
|--------|------|
| `version` | バージョン情報 |
| `status` | サービス状態 |
| `session_create` | isolated モード Chromium セッション作成 |
| `session_attach` | 既存 Chromium にアタッチ（CDP エンドポイント） |
| `session_list` | アクティブセッション一覧 |
| `session_close` | セッション終了 |
| `page_open` | URL を開く |
| `page_reload` | ページリロード |
| `page_map` | ページ構造マップ出力 |
| `element_search` | マルチモード要素検索（semantic / selector / text / relation） |
| `element_inspect` | 要素詳細ステータス（rect / visible / styles / animations） |
| `focus_set` | フォーカス対象設定 |
| `focus_add` | フォーカス対象追加 |
| `focus_clear` | フォーカスクリア |
| `focus_preview` | フォーカス範囲プレビュー |
| `timeline_start` | タイムウィンドウ開始（カスタムサンプリングレート対応） |
| `page_action` | アクション実行 |
| `timeline_stop` | 録画停止＆コンパイル |
| `timeline_sample` | 中間サンプリング |
| `timeline_get_delta` | 意味差分取得 |
| `timeline_get_anomalies` | 異常リスト取得 |
| `timeline_get_keyframes` | キーフレームインデックス取得 |
| `timeline_export_bundle` | バンドルエクスポート |

## 8 種類の異常検出

1. **visibility_anomaly** — マウント後も長時間不可視
2. **geometry_anomaly** — rect サイズが 0 または位置ずれ
3. **stacking_anomaly** — 高 z-index に遮蔽
4. **animation_mismatch** — アニメーション起動してもスタイル変化なし
5. **layout_instability** — CLS > 0.1
6. **main_thread_jank** — longtask > 200ms
7. **scroll_linked_issue** — スクロール後要素が viewport 外へ
8. **state_render_mismatch** — アクション後の状態とレンダリング不一致

## 技術スタック

- **MCP SDK**: `@modelcontextprotocol/sdk` ^1.12
- **Schema**: `zod` ^3.25
- **ブラウザ自動化**: Playwright ^1.52 (Chromium)
- **DOM 差分録画**: rrweb ^1.1
- **インジェクトバンドル**: esbuild (IIFE)
- **ログ**: pino → stderr
- **テスト**: vitest

## プロジェクト構造

```
src/
├── index.ts                    # エントリ：stdio transport + graceful shutdown
├── server/
│   ├── create-server.ts        # McpServer インスタンス化
│   ├── schemas.ts              # Zod input/output schema
│   ├── register-tools.ts       # 23 ツール統一登録
│   ├── register-resources.ts   # resources 登録
│   └── sampling.ts             # Sampling 能力交渉
├── session/
│   ├── context.ts              # SessionContext データ構造
│   ├── launch.ts               # isolated モード起動
│   ├── attach.ts               # CDP アタッチ
│   └── session-manager.ts      # セッションライフサイクル管理
├── map/
│   ├── page-map.ts             # ページ構造マップ生成
│   ├── accessibility-map.ts    # ARIA スナップショット
│   ├── selector-engine.ts      # マルチモード検索
│   ├── dom-map.ts              # CDP DOMSnapshot
│   └── focus-engine.ts         # フォーカスエンジン
├── runtime/inject/
│   ├── bootstrap.ts            # インジェクトエントリ
│   ├── bridge.ts               # ページ↔メインプロセス通信ブリッジ
│   ├── rrweb-recorder.ts       # rrweb 録画ラッパー
│   ├── focus-observer.ts       # フォーカス属性ポーリング
│   ├── animations.ts           # アニメーションサンプリング
│   └── perf.ts                 # PerformanceObserver
├── cdp/
│   ├── session.ts              # CDPSession 作成
│   ├── domsnapshot.ts          # DOMSnapshot API
│   ├── page.ts                 # Page レイアウトメトリクス
│   ├── performance.ts         # Performance モニタリング
│   ├── log.ts                  # Log ドメインログ収集
│   └── trace.ts                # Tracing ドメイン
├── timeline/
│   ├── model.ts                # Window / RawEvent / SemanticEvent / Anomaly データモデル
│   ├── compiler.ts             # 意味 delta コンパイラ
│   ├── delta.ts                # Delta マージルール
│   ├── summary.ts              # Deterministic summary
│   └── anomalies/              # 8 種類の異常検出器
├── artifacts/
│   ├── store.ts                # ファイルシステムストレージ
│   ├── keyframes.ts            # キーフレームスクリーンショット
│   └── bundle.ts               # バンドルエクスポート
├── resources/
│   ├── session-resource.ts     # Session リソース
│   ├── timeline-resource.ts    # Timeline リソース
│   └── anomaly-resource.ts    # Anomaly リソース
└── utils/
    ├── logger.ts               # pino ロガー
    ├── ids.ts                  # ユニーク ID 生成
    ├── time.ts                 # 高精度タイムスタンプ
    └── json.ts                 # JSON / NDJSON ユーティリティ
```

## 意味イベントタイプ（17 種類）

| タイプ | 説明 |
|--------|------|
| `node_mounted` | DOM ノード追加 |
| `node_unmounted` | DOM ノード削除 |
| `visibility_changed` | 可視性変化 |
| `rect_changed` | 位置/サイズ変化 |
| `style_changed` | スタイル属性変化 |
| `text_changed` | テキスト内容変化 |
| `entered_viewport` | 要素がビューポートに入った |
| `scroll_changed` | スクロール位置変化 |
| `animation_started` | アニメーション開始 |
| `animation_progressed` | アニメーション進行中 |
| `animation_finished` | アニメーション終了 |
| `layout_shift_detected` | レイアウトシフト |
| `longtask_detected` | ロングタスク |
| `overlay_appeared` | オーバーレイ出現 |
| `overlap_detected` | 要素重複 |
| `user_action` | ユーザーアクション（click/hover/type/scroll/keydown） |
| `stable` | 安定状態 |

## サンプリング設定

`timeline_start` はカスタムフレームレートをサポート：

```json
{
  "session_id": "sess_xxx",
  "sampling": {
    "fps": 30
  }
}
```

| パラメータ | デフォルト | 範囲 | 説明 |
|-----------|-----------|------|------|
| `fps` | ~5fps | 1-60 | サンプリングフレームレート（整数）。高fpsでは rAF 逐フレーム+バッチ最適化が自動有効化 |

省略時はデフォルト値（約 5fps）を使用。

### アニメーション追跡メカニズム

DeltaScope は 2 つの独立したメカニズムでアニメーションを追跡：

| メカニズム | セマンティックイベント | 用途 | 原理 |
|-----------|---------------------|------|------|
| アニメーションオブザーバー | `animation_started` / `animation_progressed` / `animation_finished` | CSS transition、Web Animations API | `document.getAnimations()` で `playState` と `currentTime` をサンプリング |
| フォーカスオブザーバー | `rect_changed` / `style_changed` | CSS @keyframes アニメーション、JS rAF/setInterval | `getBoundingClientRect()` + `getComputedStyle()` でフォーカス要素をポーリング |

**41種のアニメーションシナリオを検証済み**（9カテゴリ）：

- CSS @keyframes：transform / opacity / size / color / borderRadius / boxShadow / gradient / filter / clipPath
- CSS transition：transform / opacity / color / size / shadow / borderRadius / multi-property
- CSS timing：steps() / cubic-bezier / alternate / reverse / multiple / stagger
- Web Animations API：rotate / translate / scale / opacity / multi-property / composite
- JS rAF ループ：textContent / style.transform / style.width / style.opacity
- setInterval：style.width
- SVG：`<animate>` / `<animateTransform>`

> rrweb はグローバル DOM 増分（ノード追加/削除、テキスト変更、スクロール、ビューポート変更）を第3のデータチャネルとして同時に記録。

## ライセンス

[MIT](https://opensource.org/licenses/MIT) © 2025 Mournight
