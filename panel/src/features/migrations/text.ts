import { useLingui } from "@lingui/react/macro"

import type {
  MigrationFileFormat,
  MigrationFolderKind,
  MigrationPresetId,
  MigrationSource,
  MigrationState,
  MigrationTestCode,
  MigrationTestStep,
} from "@/lib/api"

const DOCS = "https://github.com/productdevbook/yuva/blob/main/docs"

export const TEST_STEPS: MigrationTestStep["step"][] = ["resolve", "connect", "tls", "greeting", "sign_in", "folders"]

export const NEVER_READ: MigrationFolderKind[] = ["spam", "trash", "drafts", "other"]

export function isHelpdesk(source: MigrationSource | undefined) {
  return source !== undefined && source !== "imap" && source !== "file"
}

const TLDISH = /^[a-z]{2,3}(\.[a-z]{2,3})?$/

export function isPersonalMicrosoft(address: string) {
  const domain = address.split("@")[1]?.toLowerCase() ?? ""
  const [first = "", ...rest] = domain.split(".")
  return domain === "msn.com" || (["outlook", "hotmail", "live"].includes(first) && TLDISH.test(rest.join(".")))
}

export function guideUrl(slug: string) {
  return `${DOCS}/${slug}.md`
}

export function usePresetName() {
  const { t } = useLingui()
  const names: Partial<Record<MigrationPresetId, string>> = {
    microsoft: t`Outlook.com and Microsoft 365`,
    imap: t`Other IMAP server`,
    file: t`Export file`,
  }
  return (id: MigrationPresetId, name: string) => names[id] ?? name
}

export function useMigrationText() {
  const { t } = useLingui()
  return {
    state: {
      draft: t({ message: "Draft", context: "migration state" }),
      connected: t`Connected`,
      scanning: t`Scanning`,
      ready: t`Ready`,
      copying: t`Copying`,
      paused: t`Paused`,
      needs_attention: t`Needs attention`,
      syncing: t`Syncing`,
      completed: t`Completed`,
      cancelled: t`Cancelled`,
      removing: t`Removing history`,
      removed: t`History removed`,
    } satisfies Record<MigrationState, string>,
    step: {
      resolve: t`Find the server`,
      connect: t`Connect`,
      tls: t`Encryption`,
      greeting: t`Server answers`,
      sign_in: t`Sign in`,
      folders: t`Read the folders`,
    } satisfies Record<MigrationTestStep["step"], string>,
    folderKind: {
      inbox: t`Inbox`,
      sent: t`Sent mail`,
      archive: t({ message: "Archive", context: "mail folder kind" }),
      all: t`All mail`,
      user: t`Your folder`,
      label: t`Label`,
      spam: t`Spam, never imported`,
      trash: t`Trash, never imported`,
      drafts: t`Drafts, never imported`,
      other: t`Never imported`,
    } satisfies Record<MigrationFolderKind, string>,
  }
}

export function useTestCodeText() {
  const { t } = useLingui()
  return (code: MigrationTestCode, provider: string, host: string) =>
    ({
      dns_failed: t`${host} does not resolve. Check the server's name.`,
      address_not_allowed: t`${host} is on a private or local network, which this server does not connect to.`,
      connect_failed: t`Nothing answers on that port of ${host}. Check the port and that IMAP is on.`,
      tls_failed: t`The server's certificate is not valid for ${host}. If it is your own server with its own certificate, you can trust it below.`,
      not_imap: t`The server answered, but not as an IMAP server. Check the host and port.`,
      starttls_unavailable: t`The server offers no STARTTLS. Use TLS on port 993 instead.`,
      auth_failed: t`${provider} did not accept the user name or password. Check both, or create a new app password.`,
      app_password_required: t`${provider} wants an app password, not your account's password. Create one with the steps above.`,
      imap_disabled: t`IMAP is off for this mailbox. Turn it on in ${provider}'s settings, then test again.`,
      basic_auth_disabled: t`${provider} accepts no passwords over IMAP. This mailbox connects only with “Sign in with Microsoft”: go back and pick Outlook.com and Microsoft 365.`,
      web_login_required: t`${provider} wants you to sign in once in the browser. Sign in to your mail on the web, then test again.`,
      too_many_connections: t`The mailbox has too many connections open. Close a mail app or wait a few minutes, then test again.`,
      throttled: t`${provider} limits this account for now. Wait a while, then test again.`,
      no_folders: t`The mailbox lists no folders.`,
      examine_failed: t`The inbox could not be opened read-only.`,
      timeout: t`The test ran out of its 20 seconds. The server may be slow; try again.`,
      unexpected_answer: t`The server gave an answer Yuva did not expect. The details below show it.`,
      not_admin: t`The ${provider} user you signed in with is not an admin, and only admins can read every ticket. Sign in again as an admin.`,
      plan_has_no_api: t`This ${provider} account's plan has no API access, which Yuva reads through.`,
      subdomain_not_found: t`No ${provider} account has that subdomain. Check it in your address: acme in acme.zendesk.com.`,
      xoauth2_failed: t`The mailbox refused Microsoft's sign-in over IMAP. Usually IMAP is turned off for it: an admin turns it on in the Microsoft 365 admin center › Users › Active users › the mailbox › Mail › Manage email apps. Then sign in again.`,
      token_refresh_failed: t`Microsoft no longer accepts Yuva's sign-in: access was removed, the password changed, or it went unused too long. Sign in with Microsoft again.`,
      scope_too_broad: t`Microsoft's token grants more than reading mail over IMAP, so Yuva does not use it. Check the app's API permissions, then sign in again.`,
    })[code]
}

export function useFormatText() {
  const { t } = useLingui()
  return {
    takeout: t`Read as a Google Takeout file: Gmail's labels and threads come with it.`,
    mbox: t`Read as an mbox file.`,
    mbox_zip: t`Read as a zip of mbox files: each file becomes a label.`,
    eml_zip: t`Read as a zip of .eml files: its folders become labels.`,
    maildir_zip: t`Read as a zipped Maildir: its folders become labels.`,
  } satisfies Record<MigrationFileFormat, string>
}

export function useFormatName() {
  const { t } = useLingui()
  return {
    takeout: t`Google Takeout`,
    mbox: "mbox",
    mbox_zip: t`mbox files in a zip`,
    eml_zip: t`.eml files in a zip`,
    maildir_zip: t`Maildir in a zip`,
  } satisfies Record<MigrationFileFormat, string>
}

export function useItemErrorText() {
  const { t } = useLingui()
  const texts: Record<string, string> = {
    too_large: t`Larger than this server's limit for one message`,
    unparseable: t`The message could not be read`,
    gone: t`No longer in the mailbox`,
    failed: t`Failed five times`,
    blocked: t`From a blocked contact`,
    auth_failed: t`The mailbox refused the sign-in`,
    source_unreachable: t`The mail server could not be reached`,
    throttled: t`The provider asked to slow down`,
    folder_changed: t`The folder was recreated and read again`,
    hosted_limit: t`This server's limit was reached`,
    source_write_refused: t`Yuva held back a command that would have changed the mailbox`,
    token_refresh_failed: t`Microsoft no longer accepts the sign-in`,
    xoauth2_failed: t`The mailbox refused the sign-in over IMAP`,
  }
  return (code: string) => texts[code]
}
