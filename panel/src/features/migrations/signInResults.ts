import { useLingui } from "@lingui/react/macro"

import type { MigrationSignInResult } from "@/lib/api"

const RESULTS: string[] = [
  "connected",
  "access_denied",
  "expired",
  "session_mismatch",
  "scope_too_broad",
  "not_admin",
  "plan_has_no_api",
  "subdomain_not_found",
  "account_mismatch",
  "token_failed",
  "source_unreachable",
  "consent_required",
  "admin_consent_required",
  "conditional_access",
  "xoauth2_failed",
  "admin_consented",
] satisfies MigrationSignInResult[]

export function isSignInResult(value: string | null): value is MigrationSignInResult {
  return value !== null && RESULTS.includes(value)
}

type SignInApp = "server" | "team"

export function useSignInResultText() {
  const { t } = useLingui()
  return (result: MigrationSignInResult, provider: string, microsoft?: SignInApp) => {
    if (microsoft) {
      const own = microsoft === "team"
      const texts: Partial<Record<MigrationSignInResult, { title: string; text: string }>> = {
        scope_too_broad: {
          title: t`Microsoft granted more than IMAP access`,
          text: own
            ? t`Yuva stored nothing. Give the app registration only the permissions IMAP.AccessAsUser.All and offline_access, then sign in again.`
            : t`Yuva stored nothing. Sign in again; if this keeps happening, tell the operator of this Yuva server.`,
        },
        account_mismatch: {
          title: t`Another account`,
          text: t`The Microsoft account you signed in with cannot open this mailbox, and Yuva stored nothing. Sign in with the mailbox's own account; use a private window if the browser keeps choosing the other one.`,
        },
        token_failed: {
          title: t`Microsoft refused the sign-in`,
          text: own
            ? t`Usually the client secret is wrong or expired, or the redirect URL is not a Web redirect URI of the app registration. Check both, then sign in again.`
            : t`Try again; if this keeps happening, tell the operator of this Yuva server.`,
        },
      }
      const text = texts[result]
      if (text) return text
    }
    return (
      {
        connected: {
          title: t`Signed in to ${provider}`,
          text: t`Yuva can read the account now. Next, choose what to bring.`,
        },
        access_denied: {
          title: t`The sign-in was declined`,
          text: t`${provider} did not give Yuva access. Sign in again and allow access on ${provider}'s page.`,
        },
        expired: {
          title: t`The sign-in expired`,
          text: t`A sign-in must come back within 10 minutes and works once. Sign in again.`,
        },
        session_mismatch: {
          title: t`The sign-in came back in another browser`,
          text: t`It must end in the browser of the member who started it. Start it again here and finish it in this browser.`,
        },
        scope_too_broad: {
          title: t`${provider} granted more than read access`,
          text: t`Yuva stored nothing. Make sure the OAuth client asks for nothing more than read, then sign in again.`,
        },
        not_admin: {
          title: t`Not an admin`,
          text: t`The ${provider} user you signed in with is not an admin, and only admins can read every ticket. Sign in again as an admin.`,
        },
        plan_has_no_api: {
          title: t`No API on this plan`,
          text: t`This ${provider} account's plan has no API access, which Yuva reads through. A plan with API access is needed to move.`,
        },
        subdomain_not_found: {
          title: t`Subdomain not found`,
          text: t`No ${provider} account has that subdomain. Check it in your address: acme in acme.zendesk.com.`,
        },
        account_mismatch: {
          title: t`Another account`,
          text: t`You signed in to another ${provider} account than the one this migration reads. Sign in to the same account to continue.`,
        },
        token_failed: {
          title: t`${provider} refused the sign-in`,
          text: t`Usually the client secret, or the redirect URL in the OAuth client, is wrong. Check both, then sign in again.`,
        },
        source_unreachable: {
          title: t`${provider} could not be reached`,
          text: t`Try again in a few minutes.`,
        },
        consent_required: {
          title: t`Microsoft wants your consent again`,
          text: t`Sign in again and accept on Microsoft's page.`,
        },
        admin_consent_required: {
          title: t`Your organization's admin must allow Yuva`,
          text: t`Your Microsoft 365 organization lets only an admin consent to apps. Send your admin the link below; once they accept, sign in again.`,
        },
        conditional_access: {
          title: t`Your organization blocked the sign-in`,
          text: t`A Conditional Access policy of your Microsoft 365 organization does not allow this sign-in. Ask your admin to allow it, or upload an export file of the mailbox instead.`,
        },
        xoauth2_failed: {
          title: t`The mailbox refused the sign-in over IMAP`,
          text: t`Microsoft signed you in, but the mailbox refused the token: usually IMAP is turned off for it. Ask your admin to turn it on in the Microsoft 365 admin center › Users › Active users › the mailbox › Mail › Manage email apps, then sign in again.`,
        },
        admin_consented: {
          title: t`Your admin allowed Yuva`,
          text: t`Sign in with Microsoft again to connect the mailbox.`,
        },
      } satisfies Record<MigrationSignInResult, { title: string; text: string }>
    )[result]
  }
}
