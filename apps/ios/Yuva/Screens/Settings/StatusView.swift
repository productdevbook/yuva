import SwiftUI

struct StatusView: View {
    @Bindable var settings: MemberSettings

    var body: some View {
        SettingsForm(source: settings.person, load: settings.loadPerson) { person in
            let isAway = person.availability == .away
            Section {
                ChoiceRow(title: Text("Automatic"), isChosen: person.availability == .auto) {
                    $settings.refusal.run(settings.setAvailable)
                }
                ChoiceRow(
                    title: Text("Away"), detail: Text("No new conversations are assigned to you; you are notified only about your own."),
                    isChosen: isAway
                ) {
                    if !isAway { $settings.refusal.run { try await settings.setAway() } }
                }
            } footer: {
                Text("In working hours, with the panel open, you show as online in live chats. While away you never show as online.")
            }
            if isAway {
                Section {
                    ChoiceRow(title: Text("1 Hour"), isChosen: false) { away(until: .now + 3600) }
                    ChoiceRow(title: Text("Today"), isChosen: false) { away(until: Self.end(of: .now)) }
                    ChoiceRow(title: Text("Until I Change It"), isChosen: person.availabilityUntil == nil) { away(until: nil) }
                } header: {
                    Text("How Long?")
                } footer: {
                    if let until = person.availabilityUntil { Text("Away until \(until.settingsTime), then automatic again.") }
                }
            }
        }
        .navigationTitle("Your Status")
    }

    private func away(until: Date?) { $settings.refusal.run { try await settings.setAway(until: until) } }

    /// 23:59, also of a day that is not 24 hours long.
    static func end(of day: Date, _ calendar: Calendar = .current) -> Date { calendar.dateInterval(of: .day, for: day)!.end - 60 }
}
