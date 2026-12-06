import { useLingui } from "@lingui/react/macro"

import { guideUrl } from "@/features/migrations/text"
import type { MigrationPresetId } from "@/lib/api"

type Guide = { steps: string[]; link: string; linkLabel: string }

export function useGuides() {
  const { t } = useLingui()
  const google = [
    t`Turn on 2-Step Verification for the Google account, if it is not on yet.`,
    t`Open App passwords in the Google account, name the password “Yuva” and create it.`,
    t`Copy the 16-character password and paste it below. Gmail's IMAP is always on.`,
  ]
  return {
    gmail: {
      steps: google,
      link: "https://myaccount.google.com/apppasswords",
      linkLabel: t`Open App passwords`,
    },
    google_workspace: {
      steps: [
        ...google,
        t`No App passwords page? Your admin must allow 2-Step Verification and IMAP in the Google Admin console.`,
      ],
      link: "https://myaccount.google.com/apppasswords",
      linkLabel: t`Open App passwords`,
    },
    microsoft: {
      steps: [t`Outlook.com and Microsoft 365 accept no passwords. Yuva connects with “Sign in with Microsoft”.`],
      link: guideUrl("migrate-microsoft"),
      linkLabel: t`Read the guide`,
    },
    yandex: {
      steps: [
        t`In Yandex Mail settings, under Mail clients, allow access over IMAP with app passwords.`,
        t`In Yandex ID, open Security › App passwords and create a password for Mail, named “Yuva”.`,
        t`Copy it and paste it below.`,
      ],
      link: "https://id.yandex.com/security/app-passwords",
      linkLabel: t`Open App passwords`,
    },
    icloud: {
      steps: [
        t`Sign in to your Apple Account and open Sign-In and Security › App-Specific Passwords.`,
        t`Generate a password named “Yuva” and paste it below.`,
        t`The user name is your iCloud address without @icloud.com.`,
      ],
      link: "https://account.apple.com",
      linkLabel: t`Open your Apple Account`,
    },
    zoho: {
      steps: [
        t`In Zoho Mail, open Settings › Mail accounts › IMAP access and turn IMAP on.`,
        t`With two-factor sign-in, create an app password in Zoho Accounts › Security › App passwords; otherwise your password works.`,
        t`Pick the server of your data centre under Server settings.`,
      ],
      link: "https://accounts.zoho.com",
      linkLabel: t`Open Zoho Accounts`,
    },
    yahoo: {
      steps: [
        t`Open Account security in your Yahoo account.`,
        t`Choose “Generate app password”, name it “Yuva” and create it.`,
        t`Copy it and paste it below.`,
      ],
      link: "https://login.yahoo.com/account/security",
      linkLabel: t`Open Account security`,
    },
    fastmail: {
      steps: [
        t`In Fastmail, open Settings › Privacy & Security › Manage app passwords.`,
        t`Create a new app password with access to mail over IMAP, named “Yuva”.`,
        t`Copy it and paste it below.`,
      ],
      link: "https://app.fastmail.com/settings/security",
      linkLabel: t`Open Privacy & Security`,
    },
    gmx: {
      steps: [
        t`In GMX, open E-mail settings › POP3 & IMAP and allow access over IMAP.`,
        t`Use your GMX password, or an app password if two-factor sign-in is on.`,
        t`Pick the server for your address under Server settings: gmx.net, gmx.com or mail.com.`,
      ],
      link: guideUrl("migrate-gmx"),
      linkLabel: t`Read the guide`,
    },
    imap: {
      steps: [
        t`Find the IMAP server of your mail in your provider's help or your mail app's account settings: a host, port 993 with TLS or 143 with STARTTLS.`,
        t`Use the mailbox's user name and password, or an app password if your provider offers them.`,
      ],
      link: guideUrl("migrate-imap"),
      linkLabel: t`Read the guide`,
    },
    takeout: {
      steps: [
        t`Open Google Takeout, choose “Deselect all”, then select only Mail.`,
        t`Export once as a .zip file. Google mails you a link when it is ready; for a large mailbox that can take a day or more.`,
        t`Download and unzip it, then upload the .mbox file from the Takeout › Mail folder. The .mbox file inside the .zip is compressed and cannot be read from there.`,
      ],
      link: "https://takeout.google.com/settings/takeout/custom/gmail",
      linkLabel: t`Open Google Takeout`,
    },
    zendesk: {
      steps: [
        t`Sign in to Zendesk as an admin and open Admin Center › Apps and integrations › APIs › OAuth clients.`,
        t`Add an OAuth client named “Yuva”, as a confidential client, and enter the redirect URL below as its redirect URL.`,
        t`Save it and copy its identifier and the secret, which Zendesk shows only once.`,
        t`Paste them below with your subdomain. Yuva asks only for the scope read and accepts nothing more.`,
      ],
      link: guideUrl("migrate-zendesk"),
      linkLabel: t`Read the guide`,
    },
    helpscout: {
      steps: [
        t`In Help Scout, open Your Profile › My Apps and choose Create App.`,
        t`Name it “Yuva” and enter the redirect URL below as its redirection URL.`,
        t`Create it, then copy its App ID and App Secret and paste them below.`,
        t`Sign in as a user who sees every mailbox you want to move.`,
      ],
      link: guideUrl("migrate-helpscout"),
      linkLabel: t`Read the guide`,
    },
    chatwoot: {
      steps: [
        t`In Chatwoot, open Profile Settings (your avatar, bottom left), scroll to Access Token and copy it. Use an administrator: an agent's token is refused.`,
        t`Find the account number in Chatwoot's address: the number after /app/accounts/.`,
        t`Enter the address of your Chatwoot, the account number and the token below. Reset the token in Chatwoot when the migration is done.`,
      ],
      link: guideUrl("migrate-chatwoot"),
      linkLabel: t`Read the guide`,
    },
    front: {
      steps: [
        t`In Front, open Settings › Developers › API tokens and choose Create API token. Name it “Yuva”.`,
        t`Choose the feature Access resources, the namespaces Global resources and Shared resources (add Private resources only if personal inboxes should move), and the permission Read only.`,
        t`Create it, then copy the token, which Front shows only once, and paste it below.`,
      ],
      link: guideUrl("migrate-front"),
      linkLabel: t`Read the guide`,
    },
    freshdesk: {
      steps: [
        t`Sign in to Freshdesk as an admin, open your profile picture at the top right and choose Profile settings.`,
        t`Copy the key under “Your API Key”. A Freshdesk key cannot be limited to reading; Yuva's connection only sends read requests.`,
        t`Paste it below with your subdomain, the acme of acme.freshdesk.com.`,
      ],
      link: guideUrl("migrate-freshdesk"),
      linkLabel: t`Read the guide`,
    },
    intercom: {
      steps: [
        t`In Intercom, open Settings › Integrations › Developer Hub, choose New app and name it “Yuva”. Create it in your own workspace.`,
        t`Under Configure › Authentication, turn on only the read permissions: read conversations, read users and companies, read admins and read tags.`,
        t`Copy the access token from the same page and paste it below with your workspace's region. Delete the app when the migration is done.`,
      ],
      link: guideUrl("migrate-intercom"),
      linkLabel: t`Read the guide`,
    },
    crisp: {
      steps: [
        t`In Crisp, open Settings › Workspace Settings › Advanced configuration › API Token and generate a token. Paste its identifier and key below, with the website ID from the address of your Crisp dashboard, after /website/.`,
      ],
      link: guideUrl("migrate-crisp"),
      linkLabel: t`Read the guide`,
    },
    file: {
      steps: [
        t`Thunderbird, Apple Mail and most mail apps export a folder as an .mbox file: upload that file.`,
        t`Folders of .eml files, a Maildir or Proton Mail's export: put the folder in a .zip and upload it. Its folders become labels.`,
        t`Outlook's .pst files are not read; convert them to .mbox first.`,
      ],
      link: guideUrl("migrate-files"),
      linkLabel: t`Read the guide`,
    },
  } satisfies Record<MigrationPresetId, Guide>
}

export function useMicrosoftAppSteps() {
  const { t } = useLingui()
  return (personal: boolean) => [
    t`Open the Microsoft Entra admin center or the Azure portal, go to App registrations and choose New registration. Name it “Yuva”.`,
    personal
      ? t`Under Supported account types, choose personal Microsoft accounts only, for Outlook.com, Hotmail and Live.`
      : t`Under Supported account types, choose accounts in this organizational directory only for your organization's mailboxes, or any organizational directory and personal accounts if you are not sure.`,
    t`Under Redirect URI, choose Web and enter the redirect URL below.`,
    t`In Certificates & secrets, add a new client secret and copy its Value, which is shown only once.`,
    t`In API permissions, add a permission: APIs my organization uses › Office 365 Exchange Online › Delegated permissions › IMAP.AccessAsUser.All. Add offline_access from Microsoft Graph too.`,
    t`Copy the Application (client) ID from Overview and paste it below with the secret. For an app limited to your organization, also enter its Directory (tenant) ID.`,
  ]
}
