import SwiftUI

/// The times a snooze is offered for.
struct SnoozeChoice: Identifiable, Equatable {
    enum Kind { case laterToday, tomorrow, nextWeek }

    let kind: Kind
    let date: Date
    var id: Kind { kind }

    static func choices(at now: Date = .now, calendar: Calendar = .current) -> [SnoozeChoice] {
        let today = calendar.startOfDay(for: now)
        var choices: [SnoozeChoice] = []
        if let later = calendar.date(byAdding: .hour, value: 3, to: now), calendar.isDate(later, inSameDayAs: now) {
            choices.append(SnoozeChoice(kind: .laterToday, date: later))
        }
        if let morning = calendar.date(byAdding: .day, value: 1, to: today).flatMap({ calendar.date(bySettingHour: 9, minute: 0, second: 0, of: $0) }) {
            choices.append(SnoozeChoice(kind: .tomorrow, date: morning))
        }
        if let monday = calendar.nextDate(after: now, matching: DateComponents(hour: 9, minute: 0, weekday: 2), matchingPolicy: .nextTime) {
            if monday != choices.last?.date { choices.append(SnoozeChoice(kind: .nextWeek, date: monday)) }
        }
        return choices
    }

    var title: LocalizedStringKey {
        let format = Date.FormatStyle.dateTime.weekday(.abbreviated).hour().minute()
        let time = date.formatted(format)
        return switch kind {
        case .laterToday: "Later Today (\(Self.withoutWeekday(date.formatted(format.attributed))))"
        case .tomorrow: "Tomorrow (\(time))"
        case .nextWeek: "Next Week (\(time))"
        }
    }

    /// The hour alone is written without the leading zero it has beside a weekday.
    static func withoutWeekday(_ text: AttributedString) -> String {
        let parts = text.runs.filter { $0.dateField != nil && $0.dateField != .weekday }.map(\.range)
        guard let first = parts.first, let last = parts.last else { return String(text.characters) }
        return String(text[first.lowerBound..<last.upperBound].characters)
    }
}

extension View {
    /// Asks until when. The action gets no date for "until the customer writes".
    func snoozeDialog<Item: Identifiable>(
        item: Binding<Item?>, untilReply: @escaping (Item) -> Bool, action: @escaping (Item, Date?) -> Void
    ) -> some View {
        modifier(SnoozeDialog(item: item, untilReply: untilReply, action: action))
    }
}

private struct SnoozeDialog<Item: Identifiable>: ViewModifier {
    @Binding var item: Item?
    let untilReply: (Item) -> Bool
    let action: (Item, Date?) -> Void
    @State private var choosing: Item?

    func body(content: Content) -> some View {
        content
            .confirmationDialog("Snooze", isPresented: Binding { item != nil } set: { if !$0 { item = nil } }, presenting: item) { item in
                ForEach(SnoozeChoice.choices()) { choice in Button(choice.title) { action(item, choice.date) } }
                if untilReply(item) { Button("Until the Customer Writes") { action(item, nil) } }
                Button("Choose a Time…") { choosing = item }
            }
            .sheet(item: $choosing) { item in
                TimePicker(title: "Snooze Until", confirm: "Snooze") { action(item, $0) }
            }
    }
}

/// A sheet that asks for a time in the future.
struct TimePicker: View {
    let title: LocalizedStringKey
    let confirm: LocalizedStringKey
    let action: (Date) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var date = SnoozeChoice.choices().first { $0.kind == .tomorrow }?.date ?? .now.addingTimeInterval(3600)

    var body: some View {
        NavigationStack {
            Form { DatePicker("Time", selection: $date, in: Date.now.addingTimeInterval(120)...Date.now.addingTimeInterval(365 * 86_400)).datePickerStyle(.graphical) }
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel", role: .cancel) { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button(confirm) {
                            action(date)
                            dismiss()
                        }
                    }
                }
        }
        .presentationDetents([.large])
    }
}
