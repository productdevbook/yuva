import { useLingui } from "@lingui/react/macro"

import { ApiError, type MigrationFileRefusal } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { MAX_MAIL_BYTES } from "@/lib/mailBody"

export function useErrorText() {
  const { t, i18n } = useLingui()
  return (err: unknown, designed = false): string => {
    if (!(err instanceof ApiError)) return t`Could not reach the server. Check your connection and try again.`
    if (err.code === "push_disabled") return t`This server does not send push notifications to phones.`
    if (err.code === "email_opted_out")
      return t`This person opted out of mail like this, so it cannot go out in a design. Send it without a design.`
    if (err.code === "sender_identity_missing")
      return t`A first mail in a design must carry the inbox’s legal name and postal address. Add them in the inbox settings.`
    if (err.code === "design_locale_unknown")
      return t`The design has no version in that language. Choose another language.`
    if (err.code === "design_unavailable")
      return t`This design is archived, no longer offered in conversations or belongs to another inbox. Remove it or choose another.`
    if (err.code === "design_not_emailed") return t`Only e-mailed messages can be sent in a design.`
    if (err.code === "design_one_recipient")
      return t`A mail in a design goes to one person: remove the other recipients and the Cc, or send it without the design.`
    if (err.code === "html_too_large")
      return t`The mail in this design is larger than 500 KB. Write less, or choose a lighter design.`
    if (err.code === "invalid_design") {
      const issue = (err.body as { errors?: { code: string }[] } | undefined)?.errors?.[0]?.code
      if (issue === "merge_field_unavailable")
        return t`This design uses a merge field that conversation mail does not have (the list name or the unsubscribe and preference links).`
      if (issue === "merge_field_empty")
        return t`A merge field in this design has no fallback and is empty for this person.`
      if (issue === "message_block_missing") return t`This design has no message block.`
      return t`This design cannot be used for this mail. Choose another design.`
    }
    if (designed && err.code === "rate_limited")
      return t`Too many first mails in a design for now: 20 an hour for you, 200 a day for the workspace. Try again later.`
    if (designed && err.code === "broadcasts_approval_required")
      return t`First mails in a design need the operator’s approval for broadcasts. Ask in the workspace settings, or send without a design.`
    if (designed && err.code === "broadcasts_suspended")
      return t`This workspace may not send first mails in a design for now.`
    if (err.code === "list_in_use")
      return t`A broadcast or triggered e-mail that is scheduled, running or paused still uses this list. Stop it or wait until it has finished, then delete the list.`
    if (err.code === "from_not_allowed") return err.detail ?? t`You cannot send from this address through this channel.`
    if (err.code === "slack_not_configured") return t`This server has no Slack app set up.`
    if (err.code === "slack_not_connected") return t`Slack is not connected to this workspace.`
    if (err.code === "slack_failed") return t`Slack refused the request or did not answer. Try again in a moment.`
    if (err.code === "slack_user_not_found") return t`Slack knows no user with this e-mail address.`
    if (err.code === "slack_user_taken") return t`Another member has already linked this Slack user.`
    if (err.code === "invalid_code") return t`This code is not right.`
    if (err.code === "code_expired") return t`This code has expired. Ask for a new one.`
    if (err.code === "email_undeliverable")
      return t`This e-mail address bounced or complained, so the reply was not sent. Clear it on the contact to send again.`
    if (err.code === "forward_too_large")
      return t`The files of the forwarded messages are larger than 20 MiB together. Forward without attachments.`
    if (err.code === "attachments_too_large") {
      const max = formatBytes(MAX_MAIL_BYTES, i18n.locale)
      return t`The files are larger than the ${max} a mail can carry. Remove some of them to send it.`
    }
    if (err.code === "ai_draft_sent" || err.code === "ai_draft_gone") {
      const kept = t`Your text is kept. Send again to send it as your own reply.`
      return err.code === "ai_draft_sent"
        ? `${t`A reply from this AI draft was already sent.`} ${kept}`
        : `${t`This AI draft was discarded or replaced.`} ${kept}`
    }
    if (err.code === "saved_file_gone")
      return t`A saved file no longer exists. Remove it, then insert the reply or macro again.`
    if (err.code === "no_recipient") return t`There is no address to send this to. Enter one under To.`
    if (err.code === "not_failed") return t`This mail is already on its way, so it was not sent a second time.`
    if (err.code === "not_retryable")
      return t`This mail cannot be sent again: it was written by Yuva itself, or its text was removed.`
    if (err.code === "participants_full") return t`A conversation can copy at most 100 people.`
    if (err.code === "email_not_configured")
      return t`This conversation's e-mail channel has no SMTP account, so the reply was not sent. Add one in the inbox settings.`
    if (err.code === "verification_code_invalid") return t`This code is wrong or has expired. Send a new code.`
    if (err.code === "email_verified") return t`This address is already proven.`
    if (err.code === "sso_session_scope" && err.detail) return err.detail
    if (err.code === "email_address_taken") return t`Another channel already receives mail at this address.`
    if (err.code === "purpose_mismatch")
      return err.detail
        ? t`This does not fit the inbox's purpose: ${err.detail}`
        : t`This does not fit the inbox's purpose.`
    if (err.code === "tracker_auth_failed")
      return t`The tracker refused the token. Check that it is valid and has access to issues.`
    if (err.code === "issue_not_found") return t`The tracker has no such issue, or the token cannot see it.`
    if (err.code === "tracker_rejected")
      return t`The tracker refused the request. Check the target and your permissions.`
    if (err.code === "merged") return t`This idea was merged into another one and takes no changes.`
    if (err.code === "no_published_text")
      return t`This thread has no published text to copy yet. Publish a post first, or write the article yourself.`
    if (err.code === "nothing_to_copy") return t`This thread has nothing to copy into an article.`
    if (err.code === "not_an_idea") return t`Only ideas can be merged or list their voters.`
    if (err.code === "too_many_links") return t`This issue or this item has as many links as allowed.`
    if (err.code === "tracker_unavailable") return t`The tracker could not be reached. Try again in a moment.`
    if (err.code === "sso_discovery_failed")
      return err.detail
        ? t`Yuva could not read the provider's discovery document: ${err.detail}`
        : t`Yuva could not read the provider's discovery document. Check the issuer URL.`
    if (err.code === "sso_not_ready")
      return t`Single sign-on is required only once a provider is connected and a domain is verified.`
    if (err.code === "domain_exists") return t`This domain is already in the list.`
    if (err.code === "domain_taken") return t`Another workspace on this server has already verified this domain.`
    if (err.code === "sso_domain_limit") return t`This workspace has as many domains as allowed.`
    if (err.code === "member_session_required") return t`Sign in as yourself to change this. API keys cannot.`
    if (err.code === "sso_unavailable")
      return t`Your organisation's identity provider could not be reached. Try again in a moment.`
    if (err.code === "webhook_disabled") return t`The endpoint is disabled. Enable it to send deliveries again.`
    if (err.code === "no_email_channel")
      return t`The other inbox has no e-mail channel, so this e-mail conversation cannot move there. Add an e-mail channel to it first.`
    if (err.code === "email_no_sender")
      return t`There is no address to send this conversation from. Enter a From address on the channel's domain, or set the channel's From address in the inbox settings.`
    if (err.code === "not_redactable") return t`Drafts and timeline events cannot be removed.`
    if (err.code === "team_taken") return t`Another team already has this name.`
    if (err.code === "team_limit") return t`A team holds at most 500 members and 100 inboxes.`
    if (err.code === "team_access") return t`This team does not cover the conversation's inbox.`
    if (err.code === "automation_rule_limit")
      return t`A workspace holds at most 100 automation rules. Delete one first.`
    if (err.code === "bot_sending_disabled")
      return t`Bots may not send in this workspace, and this reply was not saved by an owner or admin.`
    if (err.code === "sla_policy_limit") return t`A workspace holds at most 100 SLA policies. Delete one first.`
    if (err.code === "view_limit") return t`This place holds as many views as allowed (50). Delete one first.`
    if (err.code === "field_taken") return t`Another field of this kind already uses this key.`
    if (err.code === "field_limit") return t`A kind of field holds at most 50 fields. Delete one first.`
    if (err.code === "field_clearing")
      return t`The values of a deleted field with this key are still being cleared. Try again in a moment.`
    if (err.code === "field_invalid") return t`This value does not fit the field.`
    if (err.code === "field_required") return t`Fill in the required fields before closing.`
    if (err.code === "shortcut_taken") return t`Another macro already uses this shortcut.`
    if (err.code === "already_discussed") return t`This conversation is already a discussion.`
    if (err.code === "no_discussion_channel")
      return t`No chat channel of this inbox allows the page's site with discussions on. Turn discussions on in the inbox settings.`
    if (err.code === "discussions_off") return t`Discussions are off on this site's chat channel.`
    if (err.code === "page_origin") return t`The page is not on a site the chat channel allows.`
    if (err.code === "origin_not_allowed") return t`This site is not allowed to use this documentation channel.`
    if (err.code === "name_taken") return t`This inbox already has a list with this name.`
    if (err.code === "email_channel_required")
      return t`Pick an e-mail channel of this inbox that has an SMTP account. It sends the confirmation and welcome mails.`
    if (err.code === "unsubscribed")
      return t`This address unsubscribed from this list. Only the person can come back: choose “Mail them a confirmation” to ask them.`
    if (err.code === "opted_out")
      return t`This person unsubscribed from everything, reported a mail as spam or had their data erased, so the team cannot add them again.`
    if (err.code === "suppressed")
      return t`Mail to this address bounced or was reported as spam, so it cannot be added.`
    if (err.code === "email_taken") return t`Another person already has this e-mail address.`
    if (err.code === "invalid_email") return t`This is not a valid e-mail address.`
    if (err.code === "confirmation_limit")
      return t`This address got as many confirmation mails as allowed for now. Try again tomorrow.`
    if (err.code === "confirmation_required") return t`Only the person can subscribe again, by confirming a mail.`
    if (err.code === "not_pending") return t`This subscription is no longer waiting for confirmation.`
    if (err.code === "broadcast_active") return t`Cancel the broadcast before deleting it.`
    if (err.code === "not_draft") return t`This broadcast is no longer a draft, so it cannot be changed.`
    if (err.code === "pace_too_slow")
      return t`At that pace the mail still to go out would take more than 365 days. Choose a faster pace.`
    if (err.code === "ses_tenant_blocked")
      return t`Amazon SES paused this inbox's tenant, or its channel lost tenant isolation, so the broadcast cannot resume. The server's operator has to fix it first.`
    if (err.code === "review_failed") return t`The review found something that blocks sending. Fix the red items first.`
    if (err.code === "signoff_required")
      return t`This workspace needs another owner or admin to sign off a broadcast before it is scheduled. Ask for a sign-off.`
    if (err.code === "signoff_own_request") return t`You asked for this sign-off, so someone else has to answer it.`
    if (err.code === "signoff_not_requested") return t`There is no sign-off waiting for an answer any more.`
    if (err.code === "signoff_needs_two_managers")
      return t`A sign-off needs a second owner or admin. Invite one in the team settings first.`
    if (err.code === "changed_since_review")
      return t`The broadcast changed after you opened it. Look at the changes again, then answer.`
    if (err.code === "send_at_passed") return t`The time the author asked for has passed. Pick a new time.`
    if (err.code === "member_session_required") return t`Only a signed-in member can answer a sign-off.`
    if (err.code === "audience_changed")
      return t`The number of recipients changed since you looked. Check the new count and confirm again.`
    if (err.code === "broadcasts_disabled") return t`Broadcasts are turned off on this server.`
    if (err.code === "broadcasts_approval_required")
      return t`This workspace may send broadcasts once the server's operator approves it. Ask for approval in the workspace settings.`
    if (err.code === "broadcasts_suspended") return t`This workspace may not send broadcasts for now.`
    if (err.code === "broadcasts_by_keys_disabled")
      return t`Keys and assistants may not schedule broadcasts in this workspace.`
    if (err.code === "sender_not_ready")
      return t`The sending channel has no SMTP account or address to send from yet. Set it up in the inbox settings.`
    if (err.code === "design_required") return t`Pick a design first.`
    if (err.code === "test_limit") return t`This workspace sent as many tests as allowed this hour. Try again later.`
    if (err.code === "already_started") return t`Sending has already started. Pause or cancel it instead.`
    if (err.code === "invalid_state") return t`The broadcast changed in the meantime. Look at its state and try again.`
    if (err.code === "audience_too_large") return t`A broadcast can go to at most 1,000,000 recipients.`
    if (err.code === "click_rule_invalid")
      return t`A rule uses a broadcast that was deleted or sent without click tracking. Pick another one.`
    if (err.code === "limit_reached") return t`This workspace has as many broadcasts as allowed. Delete old ones first.`
    if (err.code === "attestation_required")
      return t`Confirm that everyone in the file agreed, and write where and when they did.`
    if (err.code === "not_csv") return t`This is not a CSV file. Save the spreadsheet as CSV and upload that.`
    if (err.code === "file_too_large") return t`The file is larger than 20 MB. Split it into smaller files.`
    if (err.code === "import_running")
      return t`Another import of this workspace is running. Imports run one at a time; try again when it ends.`
    if (err.code === "not_ready") return t`The import is no longer waiting to start. Look at its state.`
    if (err.code === "email_column_required") return t`Pick the column that holds the e-mail addresses.`
    if (err.code === "dkim_exists") return t`The channel already has a DKIM key. Delete it before creating another.`
    if (err.code === "dkim_dns_missing")
      return t`The DNS record is not visible yet. Publish it, wait a few minutes and try again.`
    if (err.code === "attachment_type_mismatch")
      return t`A file's content does not match its type. Check the file and try again.`
    if (err.code === "migration_state")
      return t`The migration moved on in the meantime. Look at its state and try again.`
    if (err.code === "hosted_limit") {
      const limit = (err.body as { limit?: string } | undefined)?.limit
      if (limit === "YUVA_MIGRATION_SOURCES") return t`This server does not offer imports from this kind of mailbox.`
      if (limit === "YUVA_MIGRATION_MAX_ACTIVE")
        return t`This server runs as many migrations at once as it allows. Wait until a running one ends, or ask the server's operator.`
      if (limit === "YUVA_MIGRATION_UPLOAD_MAX_BYTES")
        return t`The file is larger than this server takes for one export file. Split the export, or ask the server's operator.`
      if (limit === "YUVA_MIGRATION_MAX_BYTES")
        return t`The mailbox is larger than this server allows for one migration. Ask the server's operator.`
      if (err.detail) return err.detail
      return t`This server's limit for migrations is reached. Wait until a running one ends, or ask the server's operator.`
    }
    if (err.code === "file_refused") {
      const body = err.body as { reason?: MigrationFileRefusal; entry?: string } | undefined
      const reasons: Record<MigrationFileRefusal, string> = {
        unknown_format: t`This is neither an mbox file nor a zip. Upload the .mbox file itself, or a .zip of .eml files or of a Maildir.`,
        empty: t`The file holds no messages.`,
        corrupt: t`The zip cannot be read; it may be damaged or cut off. Make it again and upload it.`,
        path_traversal: t`The zip has an entry that points outside of it, so it was refused. Make the zip again from the folder.`,
        symlink: t`The zip holds a symbolic link, which Yuva does not follow. Make the zip again without links.`,
        too_many_entries: t`The zip has more than 1,000,000 entries. Split it into smaller zips, one migration each.`,
        zip_bomb: t`An entry in the zip unpacks to more than 100 times its size, so the file was refused as unsafe.`,
        entry_too_large: t`An entry in the zip is larger, unpacked, than this server takes for one file.`,
        encrypted: t`The zip is protected with a password. Make it again without one.`,
        unsupported_compression: t`The zip uses a compression method Yuva cannot read. Make it again as an ordinary zip.`,
        compressed_mbox: t`The mbox file is compressed inside the zip. Unzip the Takeout archive and upload the .mbox file.`,
      }
      const text = (body?.reason && reasons[body.reason]) || t`The file was refused.`
      const entry = body?.entry
      return entry ? `${text} ${t`Entry: ${entry}`}` : text
    }
    if (err.code === "upload_incomplete")
      return t`Some parts of the file did not arrive. Pick the same file again to send them.`
    if (err.code === "checksum_mismatch")
      return t`A part of the file arrived damaged several times. Check your connection, then pick the file again to continue.`
    if (err.code === "part_too_large")
      return t`A part of the file was larger than the server takes. Reload the page and pick the file again.`
    if (err.code === "provider_not_configured")
      return t`Outlook.com and Microsoft 365 connect with “Sign in with Microsoft”, which this server does not offer yet.`
    if (err.code === "confirm_count_mismatch")
      return t`The number of conversations changed since you looked. Check it and confirm again.`
    if (err.code === "goal_taken") return t`This property already has a goal with this name.`
    if (err.code === "goal_limit") return t`A property can have at most 100 goals. Delete one first.`
    if (err.code === "goal_in_use")
      return t`This goal is a step of a funnel. Take it out of the funnel, or delete the funnel, first.`
    if (err.code === "funnel_taken") return t`This property already has a funnel with this name.`
    if (err.code === "funnel_limit") return t`A property can have at most 20 funnels. Delete one first.`
    if (err.code === "segment_taken") return t`This property already has a segment with this name.`
    if (err.code === "segment_limit") return t`A property can have at most 100 segments. Delete one first.`
    if (err.code === "annotation_limit") return t`A property can have at most 1,000 notes. Delete old ones first.`
    if (err.code === "domain_taken")
      return t`Another status page already verified this domain. Only one page can hold a name.`
    if (err.code === "status_domain_limit")
      return t`This workspace has as many own domains as the server allows. Remove one first.`
    if (err.code === "slug_taken") return t`Another status page already uses this address.`
    if (err.code === "status_page_exists") return t`This inbox already has a status page.`
    if (err.code === "incident_closed")
      return t`The incident is already resolved or completed, so it takes no more changes.`
    if (err.code === "incident_published") return t`Only a draft can be deleted. Post an update instead.`
    if (err.code === "too_many_links")
      return t`An incident takes at most 5,000 linked conversations. Unlink some first.`
    if (err.code === "annotation_read_only") return t`Yuva's own notes cannot be changed.`
    if (err.code === "already_unsubscribed") return t`Someone already unsubscribed from this mailing list here.`
    if (err.code === "not_unsubscribable")
      return t`Yuva cannot unsubscribe from this mail by itself. Use the sender’s link instead.`
    if (err.code === "unsubscribe_failed")
      return t`The sender’s server did not accept the request, so nothing changed. Try again in a moment, or use the sender’s link.`
    switch (err.status) {
      case 400:
        return t`Some of the values are not valid.`
      case 401:
        return t`Your session has ended. Sign in again.`
      case 403:
        return t`You are not allowed to do this.`
      case 404:
        return t`It no longer exists or you cannot see it.`
      case 409:
        return t`This conflicts with something that already exists.`
      case 413:
        return t`The file is too large.`
      case 415:
        return t`This file type is not allowed.`
      case 429:
        return t`Too many attempts. Wait a little and try again.`
      default:
        return t`Something went wrong on the server. Try again.`
    }
  }
}
