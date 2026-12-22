import SwiftUI

/// What the rows of a thread need to name people and to load files.
@MainActor
struct ThreadContext {
    let timeline: Timeline
    /// Nil when the member may only read.
    var composer: Composer?
    /// A letter is about to grow where it is read.
    var willGrow: () -> Void = {}

    var workspace: Workspace { timeline.workspace }
    private var directory: Directory { workspace.directory }

    func name(of author: Author, rule: String? = nil) -> String {
        switch author.type {
        case .contact:
            return author.contactId == nil || author.contactId == timeline.conversation?.contactId
                ? timeline.contact.displayName : author.name ?? String(localized: "Another contact")
        case .member:
            let name = author.memberId == workspace.account.memberID
                ? String(localized: "You") : directory.member(author.memberId)?.displayName ?? String(localized: "Former member")
            return author.via.map { String(localized: "\(name) via \($0)") } ?? name
        case .bot:
            return author.ai == true ? String(localized: "AI agent") : author.name ?? String(localized: "Bot")
        case .system, .unknown:
            return rule ?? String(localized: "Automatic")
        }
    }

    // MARK: Events

    func text(of message: Message) -> String {
        guard let event = message.event else { return message.body }
        let what = change(event)
        if event.auto == true || message.author.type == .system || event.type == .broadcastReply || event.type == .ruleApplied {
            return what
        }
        return "\(name(of: message.author, rule: message.rule?.name)): \(what)"
    }

    private func change(_ event: Message.Event) -> String {
        switch event.type {
        case .assigned:
            if event.assigneeId == workspace.account.memberID { return String(localized: "Assigned to you") }
            return String(localized: "Assigned to \(directory.member(event.assigneeId)?.displayName ?? String(localized: "Former member"))")
        case .unassigned: return String(localized: "Unassigned")
        case .teamAssigned:
            guard let id = event.teamId else { return String(localized: "Removed the team") }
            return String(localized: "Assigned to the team \(directory.team(id)?.name ?? "")")
        case .statusChanged: return String(localized: "Status: \(event.status?.name ?? "")")
        case .labelsChanged:
            let added = names(event.addedLabels), removed = names(event.removedLabels)
            return [
                added.isEmpty ? nil : String(localized: "Added \(added)"), removed.isEmpty ? nil : String(localized: "Removed \(removed)"),
            ].compactMap { $0 }.joined(separator: ", ")
        case .moved: return String(localized: "Moved to \(directory.inbox(event.inboxId)?.name ?? String(localized: "another inbox"))")
        case .rated:
            return event.rating == .good ? String(localized: "Rated the conversation as good") : String(localized: "Rated the conversation as bad")
        case .broadcastReply: return String(localized: "Reply to the broadcast \(event.broadcast?.name ?? "")")
        case .feedbackProgress: return String(localized: "Changed the progress")
        case .macroApplied: return String(localized: "Used the macro \(event.macro?.name ?? "")")
        case .ruleApplied: return String(localized: "A rule ran")
        case .merged: return String(localized: "Merged other conversations into this one")
        case .splitFrom: return String(localized: "Split from another conversation")
        case .splitTo: return String(localized: "Moved messages to a new conversation")
        case .spamFlagged: return String(localized: "Marked as spam automatically")
        case .unsubscribed: return String(localized: "Unsubscribed from the sender’s mailing list")
        case .transcriptSent: return String(localized: "Sent a transcript to \(event.email ?? "")")
        case .agentHandedOver:
            return event.aiReason?.text.map { String(localized: "Handed over to the team: \($0)") } ?? String(localized: "Handed over to the team")
        case .agentStopped: return String(localized: "Stopped the AI agent")
        case .unknown: return String(localized: "Changed the conversation")
        }
    }

    private func names(_ labels: [String]?) -> String {
        directory.labels(labels ?? []).map(\.name).formatted(.list(type: .and, width: .narrow))
    }
}

extension HandoverReason {
    var text: String? {
        switch self {
        case .asked: String(localized: "the customer asked for a person")
        case .notInSources: String(localized: "nothing it knows answers the question")
        case .needsPerson: String(localized: "it needs a person to decide or act")
        case .instructions: String(localized: "your instructions say so")
        case .unsure: String(localized: "it was not sure of its answer")
        case .language: String(localized: "it does not answer in this language")
        case .attachment: String(localized: "it cannot read the attachment")
        case .limit: String(localized: "it reached its limit of answers")
        case .provider: String(localized: "the AI provider did not answer")
        case .budget: String(localized: "the budget is used up")
        case .turnedOff: String(localized: "it was turned off")
        case .unknown: nil
        }
    }
}
