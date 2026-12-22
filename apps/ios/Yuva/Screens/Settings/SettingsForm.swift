import SwiftUI

/// A page of settings the server keeps: loaded when it opens, with what was loaded before shown meanwhile.
struct SettingsForm<Value: Sendable, Content: View>: View {
    let source: Changeable<Value>
    let load: () async -> Void
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        Form {
            if let value = source.value {
                if let failure = source.failure { StaleNotice(failure: failure, updatedAt: nil) }
                content(value)
            }
        }
        .overlay {
            if source.value == nil {
                if let failure = source.failure { FailureView(failure: failure, retry: load) } else { ProgressView() }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }
}

/// A row to choose, with a checkmark when it is chosen.
struct ChoiceRow: View {
    let title: Text
    var detail: Text?
    let isChosen: Bool
    let choose: () -> Void

    var body: some View {
        Button(action: choose) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    title.foregroundStyle(Color.primary)
                    detail.font(.subheadline).foregroundStyle(Color.secondary)
                }
                Spacer()
                if isChosen { Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(.tint) }
            }
            .contentShape(.rect)
        }
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }
}

/// A long list to choose one from.
struct ChoiceList: View {
    struct Choice: Identifiable {
        let id: String
        let title: String
        let detail: String
    }

    let title: LocalizedStringKey
    let choices: [Choice]
    let chosen: String?
    var footer: LocalizedStringKey?
    let choose: (String) -> Void
    @State private var search = ""

    private var found: [Choice] {
        search.isEmpty ? choices : choices.filter { "\($0.title) \($0.detail) \($0.id)".localizedStandardContains(search) }
    }

    var body: some View {
        List {
            Section {
                ForEach(found) { choice in
                    ChoiceRow(title: Text(verbatim: choice.title), detail: Text(verbatim: choice.detail), isChosen: choice.id == chosen) {
                        choose(choice.id)
                    }
                }
            } footer: {
                if let footer, search.isEmpty { Text(footer) }
            }
        }
        .overlay { if found.isEmpty { ContentUnavailableView.search(text: search) } }
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always))
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

extension Date {
    var settingsTime: String { formatted(date: .abbreviated, time: .shortened) }
}
