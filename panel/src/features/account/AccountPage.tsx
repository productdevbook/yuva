import { Trans, useLingui } from "@lingui/react/macro"
import { SettingsIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { MenuButton } from "@/components/MenuButton"
import { PreferenceItems } from "@/components/PreferenceItems"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Discussions, Notifications } from "@/features/account/AccountLists"
import { PersonGate } from "@/features/account/PersonGate"
import { useReaderAccount, useReaderNotifications, useUpdateReaderAccount } from "@/features/account/queries"
import { DeleteAccount } from "@/features/auth/DeleteAccount"
import { SignInPage } from "@/features/auth/SignInPage"
import { SwitchField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { PageTabs } from "@/features/settings/products/PageTabs"
import { useAddress } from "@/hooks/use-address"
import { useQueryParams } from "@/hooks/use-query"
import type { ReaderAccount } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSignOut } from "@/lib/session"

const Gate = lazy(() => import("@/app/Gate").then((m) => ({ default: m.Gate })))
const AppShell = lazy(() => import("@/app/AppShell").then((m) => ({ default: m.AppShell })))
const MemberAccount = lazy(() => import("@/features/account/MemberAccount").then((m) => ({ default: m.MemberAccount })))

const TABS = ["notifications", "discussions", "following", "settings"] as const

function Settings({ account }: { account: ReaderAccount }) {
  const update = useUpdateReaderAccount()
  const [name, setName] = useState(account.name)
  return (
    <>
      <SettingsPart title={<Trans>Profile</Trans>} text={account.email}>
        <SaveForm
          changed={name.trim() !== account.name}
          saving={update.isPending}
          error={update.error}
          onSave={() => update.mutate({ name: name.trim() })}
        >
          <TextField
            id="account-name"
            label={<Trans>Name</Trans>}
            hint={<Trans>Shown on your posts in every documentation site. Without one you show as “Reader”.</Trans>}
            maxLength={200}
            autoComplete="name"
            value={name}
            onChange={setName}
          />
          <SwitchField
            id="account-email"
            label={<Trans>E-mail me about the discussions I follow</Trans>}
            hint={
              <Trans>
                At most one e-mail per discussion every few minutes, with the new replies and answers. Notifications
                here stay on.
              </Trans>
            }
            checked={account.email_notifications}
            onChange={(on) => update.mutate({ email_notifications: on })}
          />
        </SaveForm>
      </SettingsPart>
      <SettingsPart
        title={<Trans>Delete your account</Trans>}
        text={
          account.member ? (
            <Trans>
              This also removes you from every workspace you belong to. Your posts stay, shown as from a deleted reader.
            </Trans>
          ) : (
            <Trans>Your posts stay, shown as from a deleted reader. Your follows, votes and notifications go.</Trans>
          )
        }
      >
        <DeleteAccount
          email={account.email}
          redirect="/account"
          description={
            account.member ? undefined : (
              <Trans>
                Your posts stay without your name, shown as from a deleted reader. Your sign-ins, passkeys, follows,
                votes and notifications go. This cannot be undone.
              </Trans>
            )
          }
        />
      </SettingsPart>
    </>
  )
}

function Account() {
  const { t } = useLingui()
  const signOut = useSignOut()
  const account = useReaderAccount()
  const unread = useReaderNotifications(true).data?.pages[0]?.unread ?? 0
  const { params, set } = useAddress()
  const tab = TABS.find((x) => x === params.get("tab")) ?? "notifications"
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 md:p-8">
      <Loaded query={account}>
        {(a) => (
          <>
            <header className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-40 flex-1 flex-col">
                <h1 className="truncate text-2xl font-medium tracking-tight">{a.name || t`Your account`}</h1>
                <span className="truncate text-sm text-muted-foreground">{a.email}</span>
              </div>
              {a.member && (
                <LinkButton variant="outline" to="/">
                  <Trans>Team panel</Trans>
                </LinkButton>
              )}
              <Button variant="ghost" onClick={() => void signOut()}>
                <Trans>Sign out</Trans>
              </Button>
              <MenuButton
                align="end"
                button={
                  <Button variant="ghost" size="icon" aria-label={t`Theme and language`}>
                    <SettingsIcon />
                  </Button>
                }
              >
                <PreferenceItems />
              </MenuButton>
            </header>
            <PageTabs
              label={t`Account`}
              value={tab}
              tabs={[
                ["notifications", unread > 0 ? `${t`Notifications`} ${unread}` : t`Notifications`],
                ["discussions", t`My discussions`],
                ["following", t`Following`],
                ["settings", t`Settings`],
              ]}
              onChange={(x) => set({ tab: x })}
            />
            {tab === "notifications" && <Notifications />}
            {(tab === "discussions" || tab === "following") && <Discussions key={tab} kind={tab} />}
            {tab === "settings" && <Settings key={a.person_id} account={a} />}
          </>
        )}
      </Loaded>
    </main>
  )
}

export function AccountPage() {
  const tab = useQueryParams().get("tab")
  return (
    <PersonGate
      signIn={
        <SignInPage
          reader={{
            title: <Trans>Your Yuva account</Trans>,
            description: (
              <Trans>
                Sign in or create an account with your e-mail address to follow the discussions you write in on
                documentation sites. We e-mail you a one-time code; no password.
              </Trans>
            ),
          }}
        />
      }
    >
      {(me) => (me.memberships.length > 0 && !tab ? <MemberPages /> : <Account />)}
    </PersonGate>
  )
}

function MemberPages() {
  const { rest } = useRoute("account-rest").params
  if (rest?.length) return null
  return (
    <Suspense fallback={null}>
      <Gate>
        <AppShell>
          <MemberAccount />
        </AppShell>
      </Gate>
    </Suspense>
  )
}
