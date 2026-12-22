import SwiftUI

struct NotificationSettingsView: View {
    @Bindable var settings: MemberSettings
    let account: Account

    var body: some View {
        SettingsForm(source: settings.person, load: load) { person in
            PermissionSection(account: account)
            PauseSection(settings: settings, until: person.pausedUntil())
            QuietHoursSection(settings: settings, person: person)
            if let chosen = settings.notifications.value {
                events(chosen)
                email(chosen)
                following(chosen)
            } else if let failure = settings.notifications.failure {
                Section {
                    StaleNotice(failure: failure, updatedAt: nil)
                    Button("Try Again") { Task { await settings.loadNotifications() } }
                }
            }
        }
        .navigationTitle("Notifications")
        .task { await settings.workspace.loadDirectory() }
    }

    private func load() async {
        async let person: Void = settings.loadPerson()
        async let notifications: Void = settings.loadNotifications()
        _ = await (person, notifications)
    }

    private var inboxes: [Inbox] { settings.workspace.directory.inboxes.filter(\.isReadable) }

    private func events(_ chosen: NotificationSettings) -> some View {
        Section {
            NavigationLink("When to Notify You") { EventList(settings: settings, inbox: nil) }
            if inboxes.count > 1 {
                NavigationLink("By Inbox") {
                    Form {
                        ForEach(inboxes) { inbox in
                            NavigationLink { EventList(settings: settings, inbox: inbox) } label: {
                                LabeledContent {
                                    if settings.notifications.value?.override(inbox.id).isEmpty == false { Text("Changed") }
                                } label: {
                                    Text(verbatim: inbox.name)
                                }
                            }
                        }
                    }
                    .navigationTitle("By Inbox")
                    .navigationBarTitleDisplayMode(.inline)
                }
            }
        } footer: {
            Text("While your status is Away, only what is yours reaches you: conversations assigned to you, assignments and mentions.")
        }
    }

    private func email(_ chosen: NotificationSettings) -> some View {
        Section {
            Picker("Email Delay", selection: $settings.refusal.saving(chosen.emailDelayMinutes, settings.setEmailDelay)) {
                ForEach(Set(MemberSettings.emailDelays + [chosen.emailDelayMinutes]).sorted(), id: \.self) { minutes in
                    Text(Duration.seconds(minutes * 60), format: .units(allowed: [.days, .hours, .minutes], width: .wide)).tag(minutes)
                }
            }
        } footer: {
            Text("It goes out only if the conversation is still unread by then. Missed reply times, scheduled mail and mail filters do not wait.")
        }
    }

    private func following(_ chosen: NotificationSettings) -> some View {
        Section {
            Toggle("When I Reply or Write a Note", isOn: $settings.refusal.saving(chosen.followOnReply, settings.setFollowOnReply))
            Toggle("When Someone Mentions Me in a Note", isOn: $settings.refusal.saving(chosen.followOnMention, settings.setFollowOnMention))
        } header: {
            Text("Follow Conversations Automatically")
        } footer: {
            Text("Applies at once; earlier conversations stay as they are.")
        }
    }
}

/// Whether the workspace can notify, and the way to change it.
private struct PermissionSection: View {
    let account: Account

    @Environment(Pushes.self) private var pushes
    @Environment(\.openURL) private var openURL

    var body: some View {
        Section {
            switch pushes.permission {
            case nil:
                EmptyView()
            case .notAsked:
                Button("Turn On Notifications") { Task { await pushes.ask() } }
            case .denied:
                LabeledContent("Notifications", value: String(localized: "Off"))
                Button("Open Settings") { openURL(URL(string: UIApplication.openNotificationSettingsURLString)!) }
            case .allowed:
                LabeledContent("Notifications") { Text(state) }
            }
        } footer: {
            if let hint { Text(hint) }
        }
    }

    private var state: LocalizedStringKey {
        switch pushes.registrations[account.id] {
        case nil: "Turning On…"
        case .registered: "On"
        case .notOffered: "Not Available"
        case .failed: "Not Turned On"
        case .removed: "Removed"
        case .taken: "Off"
        }
    }

    private var hint: LocalizedStringKey? {
        switch (pushes.permission, pushes.registrations[account.id]) {
        case (.denied, _): "Allow notifications in Settings to hear about new messages."
        case (.allowed, .notOffered): "\(account.server.name) does not send notifications to the app."
        case (.allowed, .removed): "It is added again when you open Yuva the next time."
        case (.allowed, .taken): "On this device, the notifications of this workspace go to your other account."
        case (.allowed, .failed): "Yuva tries again when you open it with a connection."
        default: nil
        }
    }
}

private struct PauseSection: View {
    @Bindable var settings: MemberSettings
    let until: Date?

    var body: some View {
        Section {
            if until == nil {
                Menu {
                    Button("For 1 Hour") { pause(3600) }
                    Button("For 8 Hours") { pause(8 * 3600) }
                    Button("For 1 Day") { pause(86_400) }
                    // The server takes at most 7 days, by its own clock.
                    Button("For 7 Days") { pause(7 * 86_400 - 60) }
                } label: {
                    Text("Pause Notifications").multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Button("Resume Now") { $settings.refusal.run { try await settings.pause(until: nil) } }
            }
        } footer: {
            if let until {
                Text("Paused until \(until.settingsTime). Your activity still fills; nothing is pushed or e-mailed until then.")
            } else {
                Text("Stops push notifications and notification e-mails for a while, in every workspace. Your activity still fills.")
            }
        }
    }

    private func pause(_ seconds: TimeInterval) { $settings.refusal.run { try await settings.pause(until: .now + seconds) } }
}

private struct QuietHoursSection: View {
    @Bindable var settings: MemberSettings
    let person: Me.Person

    var body: some View {
        Section {
            Toggle("Quiet Hours", isOn: $settings.refusal.saving(person.quietHours != nil, settings.setQuietHours))
            if let hours = person.quietHours {
                time("From", hours, \.start)
                time("To", hours, \.end)
                NavigationLink { QuietDays(settings: settings) } label: {
                    LabeledContent("Days") { Text(verbatim: Weekdays.summary(hours.days)) }
                }
            }
        } footer: {
            if let hours = person.quietHours {
                Text("No push notifications from \(shown(hours.start)) to \(shown(hours.end)), in every workspace; e-mails wait until the quiet hours end. Times are in \(zone).")
            } else {
                Text("Your phone and computer stay silent in these hours; what you missed waits in the app.")
            }
        }
    }

    private var zone: String {
        let id = person.timeZone ?? "UTC"
        return TimeZone(identifier: id)?.localizedName(for: .generic, locale: .current) ?? id
    }

    private func time(_ title: LocalizedStringKey, _ hours: QuietHours, _ part: WritableKeyPath<QuietHours, String> & Sendable) -> some View {
        DatePicker(title, selection: $settings.refusal.saving(ClockTime.date(hours[keyPath: part])) { date in
            try await settings.changeQuietHours { $0[keyPath: part] = ClockTime.text(date) }
        }, displayedComponents: .hourAndMinute)
        .environment(\.timeZone, .gmt)
    }

    private func shown(_ time: String) -> String { ClockTime.shown(time) }
}

private struct QuietDays: View {
    @Bindable var settings: MemberSettings

    var body: some View {
        Form {
            if let hours = settings.person.value?.quietHours {
                ForEach(Weekdays.ordered, id: \.self) { day in
                    let isOn = hours.days.contains(day)
                    ChoiceRow(title: Text(verbatim: Calendar.current.standaloneWeekdaySymbols[day]), isChosen: isOn) {
                        $settings.refusal.run {
                            try await settings.changeQuietHours { $0.days = $0.days.filter { $0 != day } + (isOn ? [] : [day]) }
                        }
                    }
                    .disabled(isOn && hours.days.count == 1)
                }
            }
        }
        .navigationTitle("Days")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Days as the server counts them, from 0, Sunday.
private enum Weekdays {
    static var ordered: [Int] { (0..<7).map { ($0 + Calendar.current.firstWeekday - 1) % 7 } }

    static func summary(_ days: [Int]) -> String {
        if Set(days).count == 7 { return String(localized: "Every Day") }
        return ordered.filter(days.contains).map { Calendar.current.shortStandaloneWeekdaySymbols[$0] }.formatted(.list(type: .and, width: .narrow))
    }
}

/// "22:00" as the system's control takes it: a time of one day in UTC, where no hour is missing or there twice.
enum ClockTime {
    private static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        return calendar
    }()

    static func date(_ text: String) -> Date {
        let parts = text.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return Date(timeIntervalSinceReferenceDate: 0) }
        return Date(timeIntervalSinceReferenceDate: Double(parts[0] * 3600 + parts[1] * 60))
    }

    static func text(_ date: Date) -> String {
        let parts = calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", locale: Locale(identifier: "en_US_POSIX"), parts.hour ?? 0, parts.minute ?? 0)
    }

    static func shown(_ text: String) -> String {
        var style = Date.FormatStyle(date: .omitted, time: .shortened)
        style.timeZone = .gmt
        return date(text).formatted(style)
    }
}
