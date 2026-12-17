import { Trans } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { CopyText } from "@/components/CopyText"
import { buttonVariants } from "@/components/ui/button"
import { LINKS, mcpUrl, setup, type AssistantId } from "@/features/settings/connections/assistants"
import { useSession } from "@/lib/session"

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      {...(href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}
      className={buttonVariants({ variant: "outline", className: "self-start" })}
    >
      {children}
    </a>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>
}

function Key() {
  const { canManage } = useSession()
  return canManage ? (
    <Trans>
      A client that cannot sign in can send an API key as <code>Authorization: Bearer</code>. Make one in{" "}
      <Link to="/settings/api-keys" className="underline">
        API keys
      </Link>
      .
    </Trans>
  ) : (
    <Trans>
      A client that cannot sign in can send an API key as <code>Authorization: Bearer</code>; an owner or admin makes
      one.
    </Trans>
  )
}

function stepsOf(id: AssistantId): React.ReactNode[] {
  const s = setup(mcpUrl())
  switch (id) {
    case "claude":
      return [
        <>
          <p>
            <Trans>
              In Claude, open <b>Customize › Connectors</b> and choose <b>Add custom connector</b>. It works for
              claude.ai and Claude Desktop alike.
            </Trans>
          </p>
          <Out href={LINKS.claudeConnectors}>
            <Trans>Open Claude connectors</Trans>
          </Out>
          <Hint>
            <Trans>
              On Team and Enterprise plans an owner adds it once in{" "}
              <a href={LINKS.claudeOrgConnectors} target="_blank" rel="noreferrer" className="underline">
                Organization settings › Connectors
              </a>
              ; members then find it under Connectors and click Connect.
            </Trans>
          </Hint>
        </>,
        <p key="2">
          <Trans>
            Name it Yuva, paste the server URL and leave authentication on signing in. If Claude asks how to identify
            itself, keep its published identity. Click <b>Add</b>, then <b>Connect</b>.
          </Trans>
        </p>,
      ]
    case "claude-code":
      return [
        <>
          <p>
            <Trans>Add the server in a terminal:</Trans>
          </p>
          <CopyText value={s.claudeCode.add} />
          <Hint>
            <Trans>
              It is added for you in the current project. Add <code>--scope user</code> for every project, or{" "}
              <code>--scope project</code> to share it in <code>.mcp.json</code>.
            </Trans>
          </Hint>
        </>,
        <>
          <p>
            <Trans>Sign in:</Trans>
          </p>
          <CopyText value={s.claudeCode.login} />
          <Hint>
            <Trans>
              Or run <code>/mcp</code> inside a session. On a machine without a browser, add <code>--no-browser</code>{" "}
              and open the printed link yourself.
            </Trans>
          </Hint>
        </>,
      ]
    case "codex":
      return [
        <>
          <p>
            <Trans>Add the server in a terminal:</Trans>
          </p>
          <CopyText value={s.codex.add} />
          <Hint>
            <Trans>
              It goes into <code>~/.codex/config.toml</code>, which the Codex CLI and IDE extension share.
            </Trans>
          </Hint>
        </>,
        <>
          <p>
            <Trans>Sign in:</Trans>
          </p>
          <CopyText value={s.codex.login} />
        </>,
      ]
    case "chatgpt":
      return [
        <>
          <p>
            <Trans>
              In ChatGPT on the web, open <b>Plugins</b>, select the plus button, then <b>Add custom MCP server</b>.
            </Trans>
          </p>
          <Out href={LINKS.chatgptPlugins}>
            <Trans>Open ChatGPT plugins</Trans>
          </Out>
          <Hint>
            <Trans>Your plan and workspace policies decide whether custom MCP servers are available.</Trans>
          </Hint>
        </>,
        <p key="2">
          <Trans>
            Name it Yuva. Under <b>Connection</b> choose <b>Public endpoint</b> and paste the server URL; choose OAuth
            for authentication.
          </Trans>
        </p>,
        <p key="3">
          <Trans>
            Confirm the warning and select <b>Create as a plugin</b>. ChatGPT registers itself with this server.
          </Trans>
        </p>,
      ]
    case "cursor":
      return [
        <>
          <p>
            <Trans>Install the server in Cursor; it opens and asks you to confirm.</Trans>
          </p>
          <Out href={s.cursor.install}>
            <Trans>Add to Cursor</Trans>
          </Out>
          <Hint>
            <Trans>
              Or put this in <code>~/.cursor/mcp.json</code> for every project, or in <code>.cursor/mcp.json</code> for
              one:
            </Trans>
          </Hint>
          <CopyText value={s.cursor.config} />
        </>,
        <p key="2">
          <Trans>
            In Cursor's MCP settings, sign in to <b>yuva</b> when it asks.
          </Trans>
        </p>,
      ]
    case "vscode":
      return [
        <>
          <p>
            <Trans>Install the server in VS Code; it opens the server's page, where you select Install.</Trans>
          </p>
          <Out href={s.vscode.install}>
            <Trans>Install in VS Code</Trans>
          </Out>
          <Hint>
            <Trans>
              Or run the command below, or put the configuration in <code>.vscode/mcp.json</code> (or run{" "}
              <b>MCP: Add Server</b>):
            </Trans>
          </Hint>
          <CopyText value={s.vscode.command} />
          <CopyText value={s.vscode.config} />
        </>,
        <p key="2">
          <Trans>Start the server. VS Code asks to sign in to Yuva and opens your browser.</Trans>
        </p>,
      ]
    case "other":
      return [
        <>
          <p>
            <Trans>
              Add a remote server with the Streamable HTTP transport and the server URL. Many clients take a
              configuration like this:
            </Trans>
          </p>
          <CopyText value={s.other.config} />
          <Hint>
            <Trans>
              For a client that only starts local programs, use the <code>yuva mcp stdio</code> bridge from the setup
              guide.
            </Trans>
          </Hint>
        </>,
        <>
          <p>
            <Trans>
              Sign in from the client. It finds everything from the URL: OAuth 2.1 with PKCE, registering itself
              automatically or with a Client ID Metadata Document.
            </Trans>
          </p>
          <Hint>
            <Key />
          </Hint>
        </>,
      ]
  }
}

export function AssistantSteps({ id, clientName }: { id: AssistantId; clientName: string }) {
  const workspace = useSession().membership.workspace.name
  const host = window.location.host
  const steps = [
    ...stepsOf(id),
    <p key="consent-1">
      <Trans>
        Your browser opens the consent page on <b>{host}</b>. Sign in with a code or a passkey if you are not signed in
        already.
      </Trans>
    </p>,
    <p key="consent-2">
      <Trans>
        Pick the workspace <b>{workspace}</b>, check the scopes and allow. You go back to {clientName}, and the
        connection shows up here.
      </Trans>
    </p>,
  ]
  return (
    <ol className="flex flex-col gap-4 text-sm">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3">
          <span
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium tabular-nums"
          >
            {i + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">{step}</div>
        </li>
      ))}
    </ol>
  )
}
