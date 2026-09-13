# DeltaScope MCP

[![npm version](https://img.shields.io/npm/v/delta-scope.svg)](https://www.npmjs.com/package/delta-scope) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

[中文](../README.md) · [日本語](README.ja.md) · **English**

A frontend dynamic debugging MCP for text-based models — enabling models without image input support to understand frontend dynamic behavior.

## Core Concepts

- **Initial static interface map** → `page_map` outputs page structure (landmarks / interactives / panels / overlays)
- **Incremental delta** → `timeline_get_delta` outputs semantic event timeline
- **Focus subscription tracking** → `focus_set` tracks only elements of interest, saving tokens

## Quick Start

**Users**: Simply configure `"command": "npx", "args": ["-y", "delta-scope@latest"]` in your MCP client. See [MCP Client Configuration](#mcp-client-configuration) below.

**Developers** (contributing):

```bash
git clone https://github.com/1deaaa/delta-scope-mcp.git delta-scope && cd delta-scope
npm install
npx playwright install chromium

# Run tests
npm test

# Type check
npm run typecheck

# Start service (local source development)
npm run start:dev
```

## MCP Client Configuration

DeltaScope is a stdio-transport MCP server. **No manual installation needed** — `npx` handles everything.

> `npx -y` automatically downloads delta-scope and its dependencies (including Playwright + Chromium). **First launch takes ~30s to download the browser; subsequent launches are instant.**

---

### A. Standard `mcpServers` JSON Format (Most Clients)

All the following clients use the same JSON structure — only the config file path differs:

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

| Client | Config File Path | Notes |
|--------|-----------------|-------|
| **Claude Desktop** | macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`<br>Windows: `%APPDATA%\Claude\claude_desktop_config.json` | Restart to apply |
| **Claude Code** | Project-level `.mcp.json` or `~/.claude.json` | Or CLI: `claude mcp add --transport stdio --scope project delta-scope -- npx -y delta-scope@latest` |
| **Cursor** | `.cursor/mcp.json` in project root | Check MCP panel for green status |
| **Windsurf** | macOS/Linux: `~/.codeium/windsurf/mcp_config.json`<br>Windows: `%APPDATA%\Codeium\Windsurf\mcp_config.json` | Settings → Cascade → MCP Servers |
| **Antigravity** | `~/.gemini/antigravity/mcp_config.json` | Managed via MCP Store panel |
| **Roo Code / ZooCode** | `.roo/mcp.json` in project root (Roo Code renamed to ZooCode) | Global config also supported |
| **Kiro** | `.kiro/settings/mcp.json` (project) or `~/.kiro/settings/mcp.json` (global) | Supports `disabled` / `autoApprove` fields |
| **KimiCode** | `~/.kimi/mcp.json` or `.kimi/mcp.json` (project) | Or CLI: `kimi mcp add` |
| **OpenClaw** | `~/.openclaw/openclaw.json` under `mcpServers` key | Or CLI: `openclaw mcp add` |
| **Trae** | Settings → MCP panel, paste standard JSON | Prefers npx / uvx |
| **ZCode** (Z.AI) | Settings → MCP panel | Standard `mcpServers` JSON |

---

### B. VS Code (Copilot / Continue / GitHub Copilot)

VS Code uses nested `mcp` → `servers` structure (**not** `"mcp.servers"` flat key):

`settings.json` or `.vscode/mcp.json`:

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

Or via CLI:

```bash
code --add-mcp '{"name":"delta-scope","command":"npx","args":["-y","delta-scope@latest"]}'
```

---

### C. OpenCode / KiloCode

OpenCode and KiloCode use `mcp` key (not `mcpServers`), configured in `opencode.json` (OpenCode) or `kilo.jsonc` (KiloCode):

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

| Client | Config File Path |
|--------|-----------------|
| **OpenCode** | `opencode.json` (project) or `~/.config/opencode/opencode.json` (global) |
| **KiloCode** | `kilo.jsonc` / `.kilo/kilo.jsonc` (project) or `~/.config/kilo/kilo.jsonc` (global) |

---

### D. Codex (OpenAI)

Codex uses **TOML** format, in `~/.codex/config.toml` (global) or `.codex/config.toml` (project):

```toml
[mcp_servers.delta-scope]
command = "npx"
args = ["-y", "delta-scope@latest"]
```

---

### E. HermesAgent (Nous Research)

HermesAgent uses **YAML** format, in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  delta-scope:
    command: "npx"
    args: ["-y", "delta-scope@latest"]
```

---

### Global Install (Optional, Faster Startup)

```bash
npm install -g delta-scope
```

Config simplifies to `"command": "delta-scope"` (no args needed).

### Verify Connection

| Client | Verification |
|--------|-------------|
| Claude Code | Type `/mcp` to see connected servers |
| Claude Desktop | After restart, check Settings → Developer → MCP |
| Cursor | Check MCP panel for green connection status |
| Windsurf | Settings → Cascade → MCP Servers |
| Kiro | Command palette: search "MCP" |
| KimiCode | Run `kimi mcp list` or type `/mcp` in session |
| OpenCode / KiloCode | Settings → MCP server list |
| Codex | Right-click gear icon to open config.toml |

---

### Developer: Local Source Debugging

Clone the source, point your MCP client at local code, changes take effect immediately.

#### 1. Clone & Install

```bash
git clone https://github.com/1deaaa/delta-scope-mcp.git delta-scope && cd delta-scope
npm install
npx playwright install chromium
```

#### 2. Configure MCP Client

**In-process development reload (recommended)** — run the source entry with `DELTA_SCOPE_DEV=1`:

```json
{
  "mcpServers": {
    "delta-scope-dev": {
      "command": "npx",
      "args": ["--no-install", "tsx", "/absolute/path/to/delta-scope/src/index.ts"],
      "env": { "DELTA_SCOPE_DEV": "1" },
      "cwd": "/absolute/path/to/delta-scope"
    }
  }
}
```

`cwd` is a host process-launch field, not an MCP protocol field, and some hosts may ignore it. Use an absolute source entry path and point `cwd` at the repository root when the host supports it. `--no-install` forces the local `tsx` installation, preventing an unrelated version from being downloaded during development.

The same stdio process updates tool callbacks, descriptions, and schemas and sends `tools/list_changed`; the service process does not restart and existing browser sessions remain available. However, `tools/list_changed` is only a server notification. Whether the host calls `tools/list` again and discards its cached tool schema is host-dependent. If a host keeps an old schema, the server cannot replace that host-side cache; unattended debugging requires a host with live tool-list refresh or an explicit host refresh mechanism.

Development reload covers the tool registration layer in `src/server/register-tools.ts` and `src/server/schemas.ts`. The browser inject bundle is rebuilt when the next page mount or recording initialization detects changed source. Stateful business modules such as `timeline/` and `map/` are not guaranteed to reload in the same process. The published `npx -y delta-scope` command is not a source hot-reload mode; upgrade the npm version and let the client restart the service.

**Build mode** — closer to production, requires manual `npm run build` after changes:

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

> Replace `/absolute/path/to/delta-scope` with your local clone path.

#### 3. Debug Workflow

```
Window 1 (delta-scope source):  Editor opens src/  ← AI edits code here
Window 2 (target test project): MCP connected → AI tests → finds issue → fix in window 1 → auto-applied
```

```bash
npm test             # Run tests
npm run typecheck    # Type check
```

---

## Workflow

```
1. session_create     → Create browser session
2. page_open          → Open target page
3. page_map           → Get page structure map
4. focus_set          → Set focus targets
5. timeline_start     → Start recording
6. page_action        → Execute action (click / hover / type / scroll / keydown)
7. timeline_stop      → Stop recording & compile
8. timeline_get_delta → Get semantic delta
9. timeline_get_anomalies → Get anomaly list
```

## MCP Tools (23)

| Tool | Description |
|------|-------------|
| `version` | Version info |
| `status` | Service status |
| `session_create` | Create isolated-mode Chromium session |
| `session_attach` | Attach to existing Chromium (CDP endpoint) |
| `session_list` | List active sessions |
| `session_close` | Close session |
| `page_open` | Open URL |
| `page_reload` | Reload page |
| `page_map` | Output page structure map |
| `element_search` | Multi-mode element search (semantic / selector / text / relation) |
| `element_inspect` | Element detail status (rect / visible / styles / animations) |
| `focus_set` | Set focus targets |
| `focus_add` | Add focus targets |
| `focus_clear` | Clear focus |
| `focus_preview` | Preview focus scope |
| `timeline_start` | Start timeline window (supports custom sampling rates) |
| `page_action` | Execute action |
| `timeline_stop` | Stop recording & compile |
| `timeline_sample` | Mid-point sampling |
| `timeline_get_delta` | Get semantic delta |
| `timeline_get_anomalies` | Get anomaly list |
| `timeline_get_keyframes` | Get keyframe index |
| `timeline_export_bundle` | Export full bundle |

## 8 Anomaly Detectors

1. **visibility_anomaly** — Element mounted but invisible for extended time
2. **geometry_anomaly** — rect size is 0 or position offset
3. **stacking_anomaly** — Focus element occluded by high z-index
4. **animation_mismatch** — Animation started but no style change
5. **layout_instability** — CLS > 0.1
6. **main_thread_jank** — longtask > 200ms
7. **scroll_linked_issue** — Element leaves viewport after scroll
8. **state_render_mismatch** — Post-action state inconsistent with render

## Tech Stack

- **MCP SDK**: `@modelcontextprotocol/sdk` ^1.12
- **Schema**: `zod` ^3.25
- **Browser Automation**: Playwright ^1.52 (Chromium)
- **DOM Incremental Recording**: rrweb ^1.1
- **Inject Bundler**: esbuild (IIFE)
- **Logging**: pino → stderr
- **Testing**: vitest

## Project Structure

```
src/
├── index.ts                    # Entry: stdio transport + graceful shutdown
├── server/
│   ├── create-server.ts        # McpServer instantiation
│   ├── schemas.ts              # Zod input/output schema
│   ├── register-tools.ts       # Unified 23-tool registration
│   ├── register-resources.ts   # Resource registration
│   └── sampling.ts             # Sampling capability negotiation
├── session/
│   ├── context.ts              # SessionContext data structure
│   ├── launch.ts               # Isolated-mode launch
│   ├── attach.ts               # CDP attach
│   └── session-manager.ts      # Session lifecycle manager
├── map/
│   ├── page-map.ts             # Page structure map generation
│   ├── accessibility-map.ts    # ARIA snapshot
│   ├── selector-engine.ts      # Multi-mode search
│   ├── dom-map.ts              # CDP DOMSnapshot
│   └── focus-engine.ts         # Focus engine
├── runtime/inject/
│   ├── bootstrap.ts            # Inject entry
│   ├── bridge.ts               # Page ↔ main process bridge
│   ├── rrweb-recorder.ts       # rrweb recording wrapper
│   ├── focus-observer.ts       # Focus attribute polling
│   ├── animations.ts           # Animation sampling
│   └── perf.ts                 # PerformanceObserver
├── cdp/
│   ├── session.ts              # CDPSession creation
│   ├── domsnapshot.ts          # DOMSnapshot API
│   ├── page.ts                 # Page layout metrics
│   ├── performance.ts          # Performance monitoring
│   ├── log.ts                  # Log domain collection
│   └── trace.ts                # Tracing domain
├── timeline/
│   ├── model.ts                # Window / RawEvent / SemanticEvent / Anomaly models
│   ├── compiler.ts             # Semantic delta compiler
│   ├── delta.ts                # Delta merge rules
│   ├── summary.ts              # Deterministic summary
│   └── anomalies/              # 8 anomaly detectors
├── artifacts/
│   ├── store.ts                # File system storage
│   ├── keyframes.ts            # Keyframe screenshots
│   └── bundle.ts               # Bundle export
├── resources/
│   ├── session-resource.ts     # Session resource
│   ├── timeline-resource.ts    # Timeline resource
│   └── anomaly-resource.ts    # Anomaly resource
└── utils/
    ├── logger.ts               # pino logger
    ├── ids.ts                  # Unique ID generation
    ├── time.ts                 # High-precision timestamp
    └── json.ts                 # JSON / NDJSON utilities
```

## Semantic Event Types (17)

| Type | Description |
|------|-------------|
| `node_mounted` | DOM node added |
| `node_unmounted` | DOM node removed |
| `visibility_changed` | Visibility change |
| `rect_changed` | Position/size change |
| `style_changed` | Style property change |
| `text_changed` | Text content change |
| `entered_viewport` | Element entered viewport |
| `scroll_changed` | Scroll position change |
| `animation_started` | Animation started |
| `animation_progressed` | Animation in progress |
| `animation_finished` | Animation finished |
| `layout_shift_detected` | Layout shift |
| `longtask_detected` | Long task |
| `overlay_appeared` | Overlay appeared |
| `overlap_detected` | Element overlap |
| `user_action` | User action (click/hover/type/scroll/keydown) |
| `stable` | Stable state |

## Sampling Configuration

`timeline_start` supports custom sampling frame rate:

```json
{
  "session_id": "sess_xxx",
  "sampling": {
    "fps": 30
  }
}
```

| Parameter | Default | Range | Description |
|-----------|---------|-------|-------------|
| `fps` | ~5fps animation | 1-60 | Target sampling rate (integer). 60 uses rAF where possible and records only observable changes; 1-59 uses timed sampling. Actual samples depend on display refresh, page visibility, page load, and animation type |

Omit to use low-overhead defaults (~5fps for animation; focus and scroll observers use their own defaults). Infinite CSS/WAAPI animations expose `progress` within the current iteration and `currentIteration` in the delta. `timeline_get_delta` returns compressed semantic key points. For raw per-sample data, call `timeline_export_bundle` and inspect `timeline.rawEvents`. Focusing the whole page or `body` can make the raw bundle grow quickly; production debugging should focus specific animation targets.

### Animation Tracking

DeltaScope tracks animations through two independent mechanisms:

| Mechanism | Semantic Events | Use Case | Principle |
|-----------|----------------|----------|-----------|
| Animation Observer | `animation_started` / `animation_progressed` / `animation_finished` | CSS transitions, CSS keyframes, and Web Animations API when exposed by the browser | Samples `playState`, `currentTime`, and target selectors via `document.getAnimations()`; raw samples remain in exported bundles while delta keeps key points and abnormal gaps |
| Focus Observer | `rect_changed` / `style_changed` | JS rAF/setInterval, or animation/painting not exposed by `document.getAnimations()` | Observes `getBoundingClientRect()` + `getComputedStyle()` on focused elements; add the target and fields with `focus_set` |

### SVG focus scope

Focusing an `<svg>` root expands only its first visible layer. Focusing an SVG drawing group observes the group transform and its parent/sibling context without recursively turning every `path`, `circle`, or `line` into a 60fps property target. Descendant animations remain eligible for the animation observer through the target containment filter. To inspect one primitive, focus that primitive directly or explicitly use `relation=children`.

### Production diagnostic boundary

DeltaScope records browser-observable DOM, geometry, style, animation, user-action, and performance events. `timeline_get_delta` returns compressed semantic changes; `timeline_get_keyframes` returns file indexes for start, action, and stop keyframes; `timeline_export_bundle` exports the complete raw sample set. For visual defects, compare `element_inspect` values such as `rect`, `styles`, and `animations` with the keyframe images. An empty `timeline_get_anomalies` result only means that no configured anomaly matched the recording window; it does not prove visual correctness.

> rrweb simultaneously records global DOM mutations (node add/remove, text changes, scroll, viewport resize) as a third data channel.

## Artifact Directory and Version Control

DeltaScope writes runtime output to `.deltascope/sessions/<session-id>/` under the launch directory (cwd): timelines, anomalies, keyframe screenshots, bundles, etc. File count and size grow quickly with recording.

**You must add it to your ignore rules to avoid a git tracking explosion:**

```gitignore
.deltascope/
```

> When using DeltaScope in your own project, add the line above to that project's `.gitignore`. This repository's `.gitignore` already ignores `.deltascope/` by default.

## License

[MIT](https://opensource.org/licenses/MIT) © 2025 1deaaa
