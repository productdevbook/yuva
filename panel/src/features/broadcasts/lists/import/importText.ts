import { useLingui } from "@lingui/react/macro"

import type { REFUSALS } from "@/features/broadcasts/importQueries"
import type { ListImportField, ListImportState } from "@/lib/api"

export function useImportText() {
  const { t } = useLingui()
  return {
    state: {
      validating: t`Checking the file`,
      ready: t`Ready to import`,
      importing: t`Importing`,
      done: t`Done`,
      failed: t`Failed`,
      cancelled: t`Cancelled`,
    } satisfies Record<ListImportState, string>,
    field: {
      email: t`E-mail address`,
      name: t`Full name`,
      first_name: t`First name`,
      last_name: t`Last name`,
      locale: t`Language`,
      external_id: t`External id`,
      tags: t`People tags`,
      attribute: t`Attribute`,
      skip: t`Skip this column`,
    } satisfies Record<ListImportField, string>,
    refusal: {
      invalid_email: t`Not a valid e-mail address`,
      no_mail_domain: t`The domain takes no mail`,
      role_address: t`Role addresses such as postmaster@ or noreply@`,
      duplicate: t`Already earlier in the file`,
      suppressed: t`Bounced or reported as spam before`,
      opted_out: t`Unsubscribed from everything or asked to be forgotten`,
      unsubscribed: t`Unsubscribed from this list`,
    } satisfies Record<(typeof REFUSALS)[number], string>,
    encoding: {
      "utf-8": "UTF-8",
      "utf-16le": "UTF-16",
      "utf-16be": "UTF-16",
      "windows-1254": t`Windows-1254 (Turkish Excel)`,
      "windows-1252": t`Windows-1252 (Western Excel)`,
    },
    delimiter: { comma: t`commas`, semicolon: t`semicolons`, tab: t`tabs` },
  }
}
