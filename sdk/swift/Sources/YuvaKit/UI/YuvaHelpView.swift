import SwiftUI

enum HelpRoute: Hashable {
    case home
    case collection(id: String, name: String)
    case article(id: String, search: String?)
}

struct HelpActions {
    let open: (HelpRoute) -> Void
    let ask: (String?) -> Void

    init(path: Binding<[ThreadRoute]>) {
        open = { path.wrappedValue.append(.help($0)) }
        ask = { path.wrappedValue.append($0.map(ThreadRoute.asking) ?? .new) }
    }
}

struct RouteView: View {
    let client: YuvaClient
    let route: ThreadRoute
    @Binding var path: [ThreadRoute]

    var body: some View {
        switch route {
        case .new, .conversation:
            YuvaThreadView(client: client, conversationId: route.id)
        case .asking(let article):
            YuvaThreadView(client: client, conversationId: nil, helpArticleId: article)
        case .help(.home):
            HelpHomeView(client: client, query: nil, actions: HelpActions(path: $path))
        case .help(.collection(let id, let name)):
            HelpCollectionView(client: client, id: id, name: name, actions: HelpActions(path: $path))
        case .help(.article(let id, let search)):
            HelpArticleView(client: client, id: id, search: search, actions: HelpActions(path: $path))
        case .whatsNew(let model):
            WhatsNewHomeView(model: model) { path.append(.entry($0)) }
        case .entry(let entry):
            WhatsNewEntryView(client: client, entry: entry)
        case .roadmap(let model):
            RoadmapHomeView(model: model) { path.append(.idea($0, model)) }
        case .idea(let id, let model):
            RoadmapIdeaView(model: model, id: id)
        }
    }
}

public struct YuvaHelpView: View {
    private let client: YuvaClient
    private let article: String?
    private let query: String?
    private let closes: Bool
    @State private var path: [ThreadRoute] = []
    @Environment(\.dismiss) private var dismiss

    public init(client: YuvaClient, article: String? = nil, query: String? = nil) {
        self.init(client: client, article: article, query: query, closes: false)
    }

    init(client: YuvaClient, article: String?, query: String? = nil, closes: Bool) {
        self.client = client
        self.article = article
        self.query = query
        self.closes = closes
    }

    public var body: some View {
        NavigationStack(path: $path) {
            root
                .toolbar {
                    if closes {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(L.t("thread.close"), systemImage: "xmark") { dismiss() }
                                .accessibilityIdentifier("yuva.help.close")
                        }
                    }
                }
                .navigationDestination(for: ThreadRoute.self) { RouteView(client: client, route: $0, path: $path) }
        }
    }

    @ViewBuilder
    private var root: some View {
        if let article {
            HelpArticleView(client: client, id: article, search: query, actions: HelpActions(path: $path))
        } else {
            HelpHomeView(client: client, query: query, actions: HelpActions(path: $path))
        }
    }
}

struct HelpHomeView: View {
    private let actions: HelpActions
    @State private var center: HelpLoader<YuvaHelp>
    @State private var search: HelpSearch

    init(client: YuvaClient, query: String?, actions: HelpActions) {
        self.actions = actions
        _center = State(initialValue: HelpLoader(client: client) { try await $0.help() })
        _search = State(initialValue: HelpSearch(client: client, query: query ?? ""))
    }

    var body: some View {
        List {
            if search.active {
                results
            } else if let help = center.value {
                home(help)
            }
        }
        .helpList()
        .overlay { notice }
        .navigationTitle(L.t("help.title"))
        .searchable(text: $search.query, placement: Self.placement, prompt: L.t("help.search"))
        .onSubmit(of: .search) { Task { await search.submit() } }
        .onChange(of: search.query) { search.changed() }
        .task { await center.load() }
        .task { if search.results == nil { await search.submit() } }
    }

    private static var placement: SearchFieldPlacement {
        #if os(iOS)
        .navigationBarDrawer(displayMode: .always)
        #else
        .automatic
        #endif
    }

    @ViewBuilder
    private var results: some View {
        if !search.failed, let results = search.results {
            ForEach(results.items) { result in
                HelpArticleRow(article: result.article, highlights: result.highlights) {
                    actions.open(.article(id: result.id, search: search.opened(result.article)))
                }
                .accessibilityIdentifier("yuva.help.result")
            }
        }
    }

    @ViewBuilder
    private func home(_ help: YuvaHelp) -> some View {
        if !help.popular.isEmpty {
            Section(L.t("help.popular")) {
                ForEach(help.popular) { article in
                    HelpArticleRow(article: article) { actions.open(.article(id: article.id, search: nil)) }
                }
            }
        }
        if !help.collections.isEmpty {
            Section {
                ForEach(help.collections) { collection in
                    HelpCollectionRow(collection: collection) { open(collection) }
                        .padding(.leading, collection.parentId == nil ? 0 : 28)
                }
            }
        }
        Section {
            Button(L.t("help.messageUs"), systemImage: "square.and.pencil") { actions.ask(nil) }
                .accessibilityIdentifier("yuva.help.messageUs")
        }
    }

    private func open(_ collection: YuvaHelpCollection) {
        actions.open(.collection(id: collection.id, name: collection.name))
    }

    @ViewBuilder
    private var notice: some View {
        if !search.active {
            if let notice = center.notice { HelpNoticeView(notice: notice) { await center.load() } }
        } else if search.failed {
            HelpNoticeView(notice: .failed) { await search.submit() }
        } else if search.results == nil {
            HelpNoticeView(notice: .loading) {}
        } else if search.results?.items.isEmpty == true {
            ContentUnavailableView(L.t("help.noResults"), systemImage: "magnifyingglass")
                .accessibilityIdentifier("yuva.help.noResults")
        }
    }
}

struct HelpCollectionView: View {
    private let name: String
    private let actions: HelpActions
    @State private var detail: HelpLoader<YuvaHelpCollectionDetail>

    init(client: YuvaClient, id: String, name: String, actions: HelpActions) {
        self.name = name
        self.actions = actions
        _detail = State(initialValue: HelpLoader(client: client) { try await $0.helpCollection(id: id) })
    }

    var body: some View {
        List {
            if let detail = detail.value {
                if !detail.collection.description.isEmpty {
                    Section {
                        Text(detail.collection.description).foregroundStyle(.secondary)
                    }
                }
                if !detail.collections.isEmpty {
                    Section {
                        ForEach(detail.collections) { collection in
                            HelpCollectionRow(collection: collection) {
                                actions.open(.collection(id: collection.id, name: collection.name))
                            }
                        }
                    }
                }
                if !detail.articles.isEmpty {
                    Section {
                        ForEach(detail.articles) { article in
                            HelpArticleRow(article: article) { actions.open(.article(id: article.id, search: nil)) }
                        }
                    }
                }
            }
        }
        .helpList()
        .overlay {
            if let notice = detail.notice {
                HelpNoticeView(notice: notice == .gone ? .failed : notice) { await detail.load() }
            }
        }
        .navigationTitle(detail.value?.collection.name ?? name)
        .task { await detail.load() }
    }
}

struct HelpArticleView: View {
    private let client: YuvaClient
    private let search: String?
    private let actions: HelpActions
    @State private var article: HelpLoader<YuvaHelpArticle>

    init(client: YuvaClient, id: String, search: String?, actions: HelpActions) {
        self.client = client
        self.search = search
        self.actions = actions
        _article = State(initialValue: HelpLoader(client: client) { try await $0.helpArticle(id: id) })
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                if let article = article.value {
                    content(article)
                        .padding(20)
                        .frame(maxWidth: 720)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .overlay {
            if let notice = article.notice { HelpNoticeView(notice: notice) { await article.load() } }
        }
        .navigationTitle(article.value?.collection?.name ?? L.t("help.title"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .task { await article.load() }
    }

    private func content(_ article: YuvaHelpArticle) -> some View {
        VStack(alignment: .leading, spacing: 24) {
            VStack(alignment: .leading, spacing: 12) {
                Text(article.title)
                    .font(.title.bold())
                    .textSelection(.enabled)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("yuva.help.article.title")
                HTMLView(html: article.bodyHtml, locale: article.locale, baseURL: URL(string: article.url))
            }
            HelpVerdictView(client: client, article: article, search: search)
            if !article.related.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    Text(L.t("help.related")).font(.headline).accessibilityAddTraits(.isHeader).padding(.bottom, 4)
                    ForEach(article.related) { related in
                        HelpArticleRow(article: related) { actions.open(.article(id: related.id, search: nil)) }
                            .padding(.vertical, 12)
                        if related.id != article.related.last?.id { Divider() }
                    }
                }
            }
            VStack(spacing: 12) {
                Text(L.t("help.stillStuck")).font(.headline)
                Button(L.t("help.messageUs")) { actions.ask(article.id) }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
                    .accessibilityIdentifier("yuva.help.article.messageUs")
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
        }
    }
}

struct HelpVerdictView: View {
    @State private var verdict: HelpVerdict

    init(client: YuvaClient, article: YuvaHelpArticle, search: String?) {
        _verdict = State(initialValue: HelpVerdict(client: client, article: article, search: search))
    }

    var body: some View {
        VStack(spacing: 12) {
            Text(L.t("help.helpful")).font(.callout.weight(.medium)).multilineTextAlignment(.center)
            HStack(spacing: 12) {
                button(.up, "help.yes", symbol: "hand.thumbsup")
                button(.down, "help.no", symbol: "hand.thumbsdown")
            }
            if verdict.given != nil {
                Text(L.t("help.thanks")).font(.footnote).foregroundStyle(.secondary)
                    .accessibilityIdentifier("yuva.help.thanks")
            }
        }
        .frame(maxWidth: .infinity)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(.quaternary.opacity(0.5)))
        .animation(.snappy, value: verdict.given)
        .task { await verdict.load() }
    }

    private func button(_ rating: YuvaHelpRating, _ title: String, symbol: String) -> some View {
        let chosen = verdict.given == rating
        return Button(L.t(title), systemImage: chosen ? symbol + ".fill" : symbol) {
            Task { await verdict.rate(rating) }
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
        .tint(chosen ? .accentColor : .secondary)
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityIdentifier("yuva.help." + rating.rawValue)
    }
}

struct HelpNoticeView: View {
    let notice: HelpNotice
    var gone = "help.gone"
    let retry: () async -> Void

    var body: some View {
        switch notice {
        case .loading:
            ProgressView(L.t("help.loading"))
        case .failed:
            ContentUnavailableView {
                Label(L.t("help.failed"), systemImage: "wifi.exclamationmark")
            } actions: {
                Button(L.t("error.retry")) { Task { await retry() } }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("yuva.help.retry")
            }
        case .gone:
            ContentUnavailableView(L.t(gone), systemImage: "doc.questionmark")
                .accessibilityIdentifier("yuva.help.gone")
        case .off:
            ContentUnavailableView(L.t("whatsNew.empty"), systemImage: "tray")
                .accessibilityIdentifier("yuva.page.empty")
        }
    }
}

struct HelpRow<Content: View>: View {
    var count: Int?
    let action: () -> Void
    @ViewBuilder let content: Content

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                content
                Spacer(minLength: 0)
                if let count { Text(count, format: .number).foregroundStyle(.secondary).monospacedDigit() }
                Image(systemName: "chevron.forward")
                    .font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct InboxPageRow: View {
    let page: InboxPage
    var unread = 0
    let action: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HelpRow(action: action) {
            HelpIcon(symbol: page.symbol, size: ConversationRowMetrics.avatar)
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 12))
            layout {
                Text(L.t(page.title)).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
                if unread > 0 {
                    Text(unread, format: .number)
                        .font(.footnote.weight(.semibold).monospacedDigit())
                        .foregroundStyle(.white)
                        .padding(.horizontal, 8).padding(.vertical, 2)
                        .background(Capsule().fill(Color.accentColor))
                        .accessibilityLabel(L.t("conversations.unread") + ", " + unread.formatted())
                }
            }
        }
        .accessibilityIdentifier("yuva.conversations." + page.rawValue)
    }
}

enum InboxPage: String, Identifiable {
    case help, whatsNew, roadmap

    var id: String { rawValue }

    var title: String { rawValue + ".title" }

    var symbol: String {
        switch self {
        case .help: "questionmark"
        case .whatsNew: "sparkles"
        case .roadmap: "map.fill"
        }
    }
}

struct HelpCollectionRow: View {
    let collection: YuvaHelpCollection
    let action: () -> Void

    var body: some View {
        HelpRow(count: collection.articleCount, action: action) {
            HelpIcon(symbol: HelpIcon.symbol(collection.icon), size: 32)
            VStack(alignment: .leading, spacing: 2) {
                Text(collection.name)
                if !collection.description.isEmpty {
                    Text(collection.description).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                }
            }
        }
        .accessibilityIdentifier("yuva.help.collection")
    }
}

struct HelpArticleRow: View {
    let article: YuvaHelpArticleSummary
    var highlights: [YuvaHelpHighlight] = []
    let action: () -> Void

    var body: some View {
        HelpRow(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                Text(HelpHighlighter.marked(article.title, highlights, .title)).font(.body.weight(.medium))
                if !article.excerpt.isEmpty {
                    Text(HelpHighlighter.marked(article.excerpt, highlights, .excerpt))
                        .font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                }
            }
            .multilineTextAlignment(.leading)
        }
        .accessibilityIdentifier("yuva.help.article")
    }
}

struct HelpIcon: View {
    let symbol: String
    let size: CGFloat

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.42, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Circle().fill(Color.accentColor.gradient))
            .accessibilityHidden(true)
    }

    static func symbol(_ icon: String?) -> String {
        switch icon {
        case "book": "book.fill"
        case "rocket": "paperplane.fill"
        case "settings": "gearshape.fill"
        case "billing": "creditcard.fill"
        case "user": "person.fill"
        case "team": "person.2.fill"
        case "shield": "shield.fill"
        case "lock": "lock.fill"
        case "plug": "powerplug.fill"
        case "code": "chevron.left.forwardslash.chevron.right"
        case "chat": "bubble.left.fill"
        case "mail": "envelope.fill"
        case "bell": "bell.fill"
        case "chart": "chart.bar.fill"
        case "globe": "globe"
        case "mobile": "iphone"
        case "star": "star.fill"
        case "help": "questionmark"
        default: "folder.fill"
        }
    }
}

enum HelpHighlighter {
    static func marked(_ text: String, _ highlights: [YuvaHelpHighlight], _ field: YuvaHelpHighlightField) -> AttributedString {
        var result = AttributedString(text)
        for highlight in highlights where highlight.field == field && highlight.start >= 0 && highlight.end > highlight.start {
            let range = NSRange(location: highlight.start, length: highlight.end - highlight.start)
            guard let found = Range(range, in: text),
                  let lower = AttributedString.Index(found.lowerBound, within: result),
                  let upper = AttributedString.Index(found.upperBound, within: result)
            else { continue }
            result[lower..<upper].backgroundColor = Color.accentColor.opacity(0.25)
        }
        return result
    }
}

struct MessageCardView: View {
    let card: YuvaMessageCard
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "doc.text.fill").foregroundStyle(.tint).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(card.title).font(.subheadline.weight(.semibold))
                    if let excerpt = card.excerpt, !excerpt.isEmpty {
                        Text(excerpt).font(.footnote).foregroundStyle(.secondary).lineLimit(3)
                    }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.secondary.opacity(0.35)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .frame(maxWidth: 300)
        .accessibilityIdentifier("yuva.thread.card")
    }
}

extension View {
    @ViewBuilder
    func helpList() -> some View {
        #if os(iOS)
        listStyle(.insetGrouped)
        #else
        listStyle(.inset)
        #endif
    }
}
