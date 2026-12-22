import SwiftUI

/// What the member is told about, in all inboxes or in one.
struct EventList: View {
    @Bindable var settings: MemberSettings
    let inbox: Inbox?

    private var events: [NotificationEvent] { inbox.map(NotificationEvent.all) ?? NotificationEvent.allCases }

    var body: some View {
        Form {
            if let chosen = settings.notifications.value {
                Section {
                    ForEach(events) { event in
                        NavigationLink { EventView(settings: settings, inbox: inbox, event: event) } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(event.title)
                                summary(event, chosen).font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                Section {
                    if let inbox {
                        if !chosen.override(inbox.id).isEmpty {
                            Button("Use the Settings of All Inboxes") {
                                $settings.refusal.run { try await settings.resetEvents(in: inbox.id) }
                            }
                        }
                    } else if chosen.defaults.contains(where: { chosen.events[$0.key] != $0.value }) {
                        Button("Back to Defaults") { $settings.refusal.run(settings.resetEvents) }
                    }
                }
            }
        }
        .navigationTitle(inbox.map { Text(verbatim: $0.name) } ?? Text("When to Notify You"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func summary(_ event: NotificationEvent, _ chosen: NotificationSettings) -> Text {
        let usual = chosen.events[event.rawValue] ?? .nothing
        guard let inbox else { return Text(usual.title) }
        return chosen.override(inbox.id)[event.rawValue].map { Text($0.title) } ?? Text("As for All Inboxes (\(String(localized: usual.title)))")
    }
}

private struct EventView: View {
    @Bindable var settings: MemberSettings
    let inbox: Inbox?
    let event: NotificationEvent

    var body: some View {
        Form {
            if let settings = settings.notifications.value {
                let usual = settings.events[event.rawValue] ?? .nothing
                let own = inbox.map { settings.override($0.id)[event.rawValue] } ?? usual
                Section {
                    if inbox != nil {
                        ChoiceRow(title: Text("As for All Inboxes"), detail: Text(usual.title), isChosen: own == nil) { choose(nil) }
                    }
                    ForEach(NotificationChannels.choices, id: \.self) { channels in
                        ChoiceRow(title: Text(channels.title), isChosen: own == channels) { choose(channels) }
                    }
                } header: {
                    Text(event.title).textCase(nil)
                } footer: {
                    Text(event.hint)
                }
            }
        }
        .navigationTitle(inbox.map { Text(verbatim: $0.name) } ?? Text("When to Notify You"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func choose(_ channels: NotificationChannels?) {
        $settings.refusal.run {
            if let inbox {
                try await settings.set(channels, for: event, in: inbox.id)
            } else if let channels {
                try await settings.set(channels, for: event)
            }
        }
    }
}

extension NotificationChannels {
    static let nothing = NotificationChannels(push: false, email: false)

    var title: LocalizedStringResource {
        switch (push, email) {
        case (true, true): "Push and Email"
        case (true, false): "Push Only"
        case (false, true): "Email Only"
        case (false, false): "Nothing"
        }
    }
}

extension NotificationEvent {
    var title: LocalizedStringKey {
        switch self {
        case .newLiveConversation: "New conversation in a live inbox"
        case .newAsyncConversation: "New conversation in an async inbox"
        case .messageInMyConversation: "New message in a conversation assigned to me"
        case .messageInUnassignedConversation: "New message in an unassigned conversation"
        case .assignedToMe: "A conversation is assigned to me"
        case .assignedToMyTeam: "A conversation is assigned to my team"
        case .mentioned: "Someone mentions me in a note"
        case .slaWarning: "An SLA target is due soon"
        case .slaBreached: "An SLA target was breached"
        case .forwardAnswer: "Someone answers a forward"
        case .scheduledSendFailed: "A scheduled mail could not be sent"
        case .mailForwarded: "A mail filter notifies me"
        case .snoozeReturned: "A snoozed conversation comes back"
        case .followedActivity: "Activity in a conversation I follow"
        case .replyFailed: "A reply could not be delivered"
        case .ratedBad: "A conversation is rated bad"
        }
    }

    var hint: LocalizedStringKey {
        switch self {
        case .newLiveConversation: "The first message of a conversation in an inbox that shows who is available."
        case .newAsyncConversation: "The first message of a conversation in an inbox that shows a reply time."
        case .messageInMyConversation: "A later message from the contact."
        case .messageInUnassignedConversation: "A later message from the contact while nobody is assigned."
        case .assignedToMe: "When someone else assigns it to you."
        case .assignedToMyTeam: "When it is given to a team I am in and nobody is assigned."
        case .mentioned: "When a teammate adds you to a note with @."
        case .slaWarning, .slaBreached: "For conversations assigned to me, or to my team when nobody is assigned."
        case .forwardAnswer: "For forwards I sent, and for conversations assigned to me."
        case .scheduledSendFailed: "When a message you scheduled stays a draft because it was refused."
        case .mailForwarded: "When a filter of a mail inbox names you for a mail that arrived."
        case .snoozeReturned: "When the snooze of a conversation assigned to me ends, or of one I snoozed while nobody is assigned."
        case .followedActivity: "A message from the contact, or a reply or note from someone else."
        case .replyFailed: "When a message I sent fails or bounces, or one in a conversation I am responsible for."
        case .ratedBad: "For conversations assigned to me, or where I replied last and nobody is assigned."
        }
    }
}
