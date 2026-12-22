import SwiftUI

public struct YuvaWhatsNewView: View {
    private let client: YuvaClient
    private let entry: String?
    @State private var model: WhatsNewModel
    @State private var path: [ThreadRoute] = []

    public init(client: YuvaClient, entry: String? = nil) {
        self.client = client
        self.entry = entry
        _model = State(initialValue: WhatsNewModel(client: client))
    }

    public var body: some View {
        NavigationStack(path: $path) {
            Group {
                if let entry {
                    WhatsNewEntryView(client: client, id: entry)
                } else {
                    WhatsNewHomeView(model: model) { path.append(.entry($0)) }
                }
            }
            .navigationDestination(for: ThreadRoute.self) { RouteView(client: client, route: $0, path: $path) }
        }
    }
}

struct WhatsNewHomeView: View {
    let model: WhatsNewModel
    let open: (YuvaWhatsNewEntry) -> Void

    var body: some View {
        List {
            ForEach(model.items) { entry in
                Section {
                    WhatsNewRow(entry: entry, unread: model.isUnread(entry)) {
                        open(entry)
                    }
                    .listRowInsets(EdgeInsets())
                }
            }
            if model.canLoadMore {
                Section {
                    LoadMoreRow(loading: model.loadingMore, failed: model.moreFailed) { await model.loadMore() }
                }
            }
        }
        .helpList()
        #if os(iOS)
        .listSectionSpacing(16)
        #endif
        .refreshable { await model.load(refresh: true) }
        .overlay {
            if let notice = model.notice { HelpNoticeView(notice: notice) { await model.load() } }
        }
        .navigationTitle(L.t("whatsNew.title"))
        .task { await model.load() }
    }
}

struct LoadMoreRow: View {
    let loading: Bool
    let failed: Bool
    let load: () async -> Void

    var body: some View {
        Button {
            Task { await load() }
        } label: {
            VStack(spacing: 4) {
                if loading {
                    ProgressView()
                } else {
                    if failed { Text(L.t("help.failed")).font(.footnote).foregroundStyle(.secondary) }
                    Text(L.t(failed ? "error.retry" : "whatsNew.loadMore"))
                }
            }
            .frame(maxWidth: .infinity)
        }
        .disabled(loading)
        .accessibilityLabel(L.t(loading ? "help.loading" : failed ? "error.retry" : "whatsNew.loadMore"))
        .accessibilityIdentifier("yuva.loadMore")
    }
}

struct WhatsNewRow: View {
    let entry: YuvaWhatsNewEntry
    let unread: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 0) {
                if let image = entry.image { WhatsNewPicture(image: image, cropped: true) }
                VStack(alignment: .leading, spacing: 6) {
                    WhatsNewMeta(entry: entry, unread: unread)
                    Text(entry.title).font(.headline)
                    if !entry.excerpt.isEmpty {
                        Text(entry.excerpt).font(.subheadline).foregroundStyle(.secondary).lineLimit(3)
                    }
                }
                .multilineTextAlignment(.leading)
                .padding(16)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("yuva.whatsNew.entry")
    }
}

struct WhatsNewMeta: View {
    let entry: YuvaWhatsNewEntry
    var unread = false

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                labels
                Spacer(minLength: 0)
                date
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) { labels }
                date
            }
            VStack(alignment: .leading, spacing: 6) {
                labels
                date
            }
        }
    }

    private var labels: some View {
        ForEach(entry.labels, id: \.self) { FeedbackTag(text: L.t("whatsNew." + $0.rawValue), tint: $0.tint) }
    }

    private var date: some View {
        HStack(spacing: 6) {
            Text(entry.publishedAt, format: .dateTime.day().month().year())
                .font(.footnote)
                .foregroundStyle(unread ? Color.accentColor : .secondary)
            if unread { UnreadDot().accessibilityIdentifier("yuva.whatsNew.unread") }
        }
    }
}

extension YuvaWhatsNewLabel {
    var tint: Color {
        switch self {
        case .new: .blue
        case .improved: .purple
        case .fixed: .green
        }
    }
}

struct WhatsNewPicture: View {
    let image: YuvaWhatsNewImage
    let cropped: Bool

    var body: some View {
        if let url = URL(string: image.url), url.scheme?.hasPrefix("http") == true {
            Color.clear
                .aspectRatio(cropped ? 16 / 9 : ratio, contentMode: .fit)
                .overlay {
                    AsyncImage(url: url) { phase in
                        if let picture = phase.image {
                            picture.resizable().scaledToFill()
                        } else {
                            Rectangle().fill(.quaternary)
                        }
                    }
                }
                .clipped()
                .accessibilityHidden(true)
        }
    }

    private var ratio: CGFloat {
        guard let width = image.width, let height = image.height, width > 0, height > 0 else { return 16 / 9 }
        return CGFloat(width) / CGFloat(height)
    }
}

struct WhatsNewEntryView: View {
    @State private var loader: HelpLoader<YuvaWhatsNewEntry>

    init(client: YuvaClient, id: String) {
        _loader = State(initialValue: HelpLoader(client: client) { try await $0.whatsNewEntry(id: id) })
    }

    init(client: YuvaClient, entry: YuvaWhatsNewEntry) {
        _loader = State(initialValue: HelpLoader(client: client) { _ in entry })
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                if let entry = loader.value {
                    content(entry).padding(20).frame(maxWidth: 720)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .overlay {
            if let notice = loader.notice { HelpNoticeView(notice: notice) { await loader.load() } }
        }
        .navigationTitle(L.t("whatsNew.title"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
            if let url = loader.value.flatMap({ URL(string: $0.url) }), HTMLPage.opens(url) {
                ToolbarItem(placement: .primaryAction) { ShareLink(item: url) }
            }
        }
        .task { await loader.load() }
    }

    private func content(_ entry: YuvaWhatsNewEntry) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            WhatsNewMeta(entry: entry)
            Text(entry.title)
                .font(.title.bold())
                .textSelection(.enabled)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("yuva.whatsNew.title")
            if let image = entry.image {
                WhatsNewPicture(image: image, cropped: false).clipShape(RoundedRectangle(cornerRadius: 16))
            }
            HTMLView(html: entry.html, locale: entry.locale, baseURL: URL(string: entry.url))
            if let url = URL(string: entry.url), HTMLPage.opens(url) {
                Link(destination: url) { Label(L.t("whatsNew.readOnWeb"), systemImage: "safari") }
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.capsule)
                    .accessibilityIdentifier("yuva.whatsNew.web")
            }
        }
    }
}
