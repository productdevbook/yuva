import { site } from "#app/site/config"

const mcp = `${site.server}/mcp`

export const clients = [
  {
    id: "cc",
    name: "Claude Code",
    file: "Terminal · Claude Code",
    code: `claude mcp add --transport http yuva ${mcp}\nclaude mcp login yuva`,
  },
  {
    id: "claude",
    name: "Claude",
    file: "claude.ai · Claude Desktop",
    code: `Customize → Connectors → Add custom connector\n${mcp}`,
  },
  { id: "gpt", name: "ChatGPT", file: "ChatGPT", code: `Plugins → + → Add custom MCP server\n${mcp}` },
  { id: "cursor", name: "Cursor", file: ".cursor/mcp.json", code: `{"mcpServers": {"yuva": {"url": "${mcp}"}}}` },
  { id: "vscode", name: "VS Code", file: "VS Code", code: `MCP: Add Server → HTTP\n${mcp}` },
  {
    id: "gemini",
    name: "Gemini CLI",
    file: "Terminal · Gemini CLI",
    code: `gemini mcp add --transport http yuva ${mcp}\n/mcp auth yuva`,
  },
] as const

export type ClientId = (typeof clients)[number]["id"]

export const apiKeyHeader = '--header "Authorization: Bearer $YUVA_API_KEY"'
