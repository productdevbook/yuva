import SwiftUI

public struct YuvaRoadmapView: View {
    private let client: YuvaClient
    private let idea: String?
    @State private var model: RoadmapModel
    @State private var path: [ThreadRoute] = []

    public init(client: YuvaClient, idea: String? = nil, onSignInRequired: (@MainActor () -> Void)? = nil) {
        self.client = client
        self.idea = idea
        _model = State(initialValue: RoadmapModel(client: client, onSignInRequired: onSignInRequired))
    }

    public var body: some View {
        NavigationStack(path: $path) {
            Group {
                if let idea {
                    RoadmapIdeaView(model: model, id: idea)
                } else {
                    RoadmapHomeView(model: model) { path.append(.idea($0, model)) }
                }
            }
            .navigationDestination(for: ThreadRoute.self) { RouteView(client: client, route: $0, path: $path) }
        }
    }
}

struct RoadmapHomeView: View {
    @Bindable var model: RoadmapModel
    let open: (String) -> Void
    @State private var suggesting = false

    var body: some View {
        List {
            Section {
                if model.board != nil {
                    VStack(alignment: .leading, spacing: 12) {
                        if let description = model.board?.description, !description.isEmpty {
                            Text(description).font(.subheadline).foregroundStyle(.secondary)
                        }
                        stages
                    }
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                    .listRowBackground(Color.clear)
                }
            }
            Section {
                ForEach(model.listing.items) { idea in
                    IdeaRow(idea: idea, model: model) { open(idea.id) }
                }
                if model.listing.items.isEmpty, model.board != nil, let notice = model.listing.notice {
                    HelpNoticeView(notice: notice) { await model.reload() }
                        .frame(maxWidth: .infinity)
                        .listRowBackground(Color.clear)
                }
            } footer: {
                if model.board != nil, !model.identified {
                    Text(L.t("roadmap.signIn")).accessibilityIdentifier("yuva.roadmap.signIn")
                }
            }
            if model.listing.cursor != nil {
                Section {
                    LoadMoreRow(loading: model.listing.loadingMore, failed: model.listing.moreFailed) { await model.loadMore() }
                }
            }
        }
        .helpList()
        .refreshable { await model.reload() }
        .overlay {
            if model.board == nil, let notice = model.listing.notice {
                HelpNoticeView(notice: notice) { await model.reload() }
            }
        }
        .navigationTitle(model.board.map(\.name).flatMap { $0.isEmpty ? nil : $0 } ?? L.t("roadmap.title"))
        .toolbar {
            if model.board != nil {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Picker(L.t("roadmap.title"), selection: $model.sort) {
                            Text(L.t("roadmap.top")).tag(YuvaIdeaSort.top)
                            Text(L.t("roadmap.newest")).tag(YuvaIdeaSort.new)
                        }
                        .pickerStyle(.inline)
                        .labelsHidden()
                    } label: {
                        Label(L.t(model.sort == .top ? "roadmap.top" : "roadmap.newest"), systemImage: "arrow.up.arrow.down")
                    }
                    .accessibilityIdentifier("yuva.roadmap.sort")
                }
            }
            if model.canSuggest {
                ToolbarItem(placement: .primaryAction) {
                    Button(L.t("roadmap.suggest"), systemImage: "plus") {
                        Task { if await model.mayWrite() { suggesting = true } }
                    }
                    .accessibilityIdentifier("yuva.roadmap.suggest")
                }
            }
        }
        .sheet(isPresented: $suggesting) {
            RoadmapSuggestView(model: model) { idea in
                suggesting = false
                open(idea)
            }
        }
        .roadmapMessage(suggesting ? .constant(nil) : $model.message)
        .task(id: model.column) { await model.load() }
    }

    private var stages: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(RoadmapModel.stages, id: \.self) { stage in
                    let chosen = stage == model.stage
                    Button {
                        withAnimation(.snappy) { model.stage = stage }
                    } label: {
                        HStack(spacing: 6) {
                            Text(stage.label)
                            Text(model.board?.stages[stage] ?? 0, format: .number)
                                .monospacedDigit()
                                .foregroundStyle(chosen ? Color.white.opacity(0.8) : .secondary)
                        }
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(chosen ? Color.white : .primary)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(Capsule().fill(chosen ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.quaternary)))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(chosen ? .isSelected : [])
                    .accessibilityIdentifier("yuva.roadmap.stage." + stage.rawValue)
                }
            }
        }
        .scrollClipDisabled()
    }
}

extension YuvaIdeaStage {
    var label: String {
        switch self {
        case .ideas: L.t("roadmap.ideas")
        case .planned: L.t("roadmap.planned")
        case .inProgress: L.t("roadmap.inProgress")
        case .shipped: L.t("roadmap.shipped")
        case .closed: L.t("status.closed")
        }
    }

    var tint: Color {
        switch self {
        case .ideas: .orange
        case .planned: .blue
        case .inProgress: .purple
        case .shipped: .green
        case .closed: .gray
        }
    }
}

enum PostText {
    private static let entities = [
        "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#34;": "\"", "&#39;": "'", "&nbsp;": " ", "&amp;": "&",
    ]

    static func isPlain(_ html: String) -> Bool {
        !html.replacing(/<\/?p>|<br ?\/?>/, with: "").contains("<")
    }

    static func plain(_ html: String) -> String {
        let text = html.replacing(/<br ?\/?>|<\/p>|<\/li>|<\/h[1-6]>/, with: " ").replacing(/<[^>]*>/, with: "")
        return decoded(text).split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    static func paragraphs(_ html: String) -> String {
        let text = html.replacing("\n", with: " ").replacing(/<br ?\/?> ?/, with: "\n")
            .replacing(/<\/p>\s*/, with: "\n\n").replacing(/<[^>]*>/, with: "")
        return decoded(text).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func decoded(_ text: String) -> String {
        var text = text
        for (entity, character) in entities where entity != "&amp;" { text = text.replacing(entity, with: character) }
        return text.replacing("&amp;", with: "&")
    }
}

struct PostBody: View {
    let html: String

    var body: some View {
        if PostText.isPlain(html) {
            Text(PostText.paragraphs(html)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HTMLView(html: html, locale: "", baseURL: nil)
        }
    }
}

struct VoteButton: View {
    let idea: YuvaIdea
    let model: RoadmapModel
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Button {
            Task { await model.vote(idea) }
        } label: {
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 2))
            layout {
                Image(systemName: idea.voted ? "arrowtriangle.up.fill" : "arrowtriangle.up").font(.footnote.weight(.bold))
                Text(idea.votes, format: .number).font(.subheadline.weight(.semibold).monospacedDigit())
                    .contentTransition(.numericText())
            }
            .foregroundStyle(idea.voted ? Color.white : idea.canVote ? Color.accentColor : .secondary)
            .padding(.horizontal, typeSize.isAccessibilitySize ? 16 : 0)
            .frame(minWidth: 48, minHeight: 52)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(idea.voted ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.quaternary.opacity(0.6))))
        }
        .buttonStyle(.plain)
        .disabled(!idea.canVote)
        .animation(.snappy, value: idea.voted)
        .sensoryFeedback(.selection, trigger: idea.voted)
        .accessibilityLabel(L.f(idea.voted ? "roadmap.unvote" : "roadmap.vote", idea.title))
        .accessibilityValue(idea.votes.formatted())
        .accessibilityIdentifier("yuva.roadmap.vote")
    }
}

struct IdeaRow: View {
    let idea: YuvaIdea
    let model: RoadmapModel
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        layout {
            VoteButton(idea: idea, model: model)
            Button(action: open) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(idea.title).font(.headline)
                    let excerpt = PostText.plain(idea.bodyHtml)
                    if !excerpt.isEmpty {
                        Text(excerpt).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                    }
                    if idea.state == .pending {
                        FeedbackTag(text: L.t("roadmap.waiting"), tint: .orange)
                    } else {
                        Text(L.f("roadmap.replyCount", idea.replyCount.formatted())).font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("yuva.roadmap.idea")
        }
    }
}

struct RoadmapIdeaView: View {
    @Bindable var model: RoadmapModel
    let id: String
    @State private var text = ""
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                if let detail = model.details[id] {
                    content(detail).padding(20).frame(maxWidth: 720)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .overlay {
            if let notice = model.detailNotices[id] {
                HelpNoticeView(notice: notice, gone: "roadmap.gone") { await model.loadIdea(id) }
            }
        }
        .bottomBar {
            if let idea = model.details[id]?.idea {
                if idea.locked {
                    Label(L.t("roadmap.locked"), systemImage: "lock.fill")
                        .font(.footnote).foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity).padding(12)
                        .accessibilityIdentifier("yuva.roadmap.locked")
                } else {
                    composer
                }
            }
        }
        .navigationTitle(L.t("roadmap.title"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .roadmapMessage($model.message)
        .refreshable { await model.loadIdea(id) }
        .task { await model.loadIdea(id) }
    }

    private func content(_ detail: YuvaIdeaDetail) -> some View {
        let idea = detail.idea
        let heading = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
        return VStack(alignment: .leading, spacing: 24) {
            VStack(alignment: .leading, spacing: 16) {
                heading {
                    VStack(alignment: .leading, spacing: 8) {
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 8) { tags(idea) }
                            VStack(alignment: .leading, spacing: 8) { tags(idea) }
                        }
                        Text(idea.title)
                            .font(.title2.bold())
                            .textSelection(.enabled)
                            .accessibilityAddTraits(.isHeader)
                            .accessibilityIdentifier("yuva.roadmap.idea.title")
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    VoteButton(idea: idea, model: model)
                }
                if !idea.bodyHtml.isEmpty { PostBody(html: idea.bodyHtml) }
            }
            VStack(alignment: .leading, spacing: 16) {
                Text(L.t("roadmap.replies")).font(.headline).accessibilityAddTraits(.isHeader)
                if detail.posts.isEmpty { Text(L.t("roadmap.noReplies")).foregroundStyle(.secondary) }
                LazyVStack(alignment: .leading, spacing: 20) {
                    ForEach(detail.posts) { IdeaReply(post: $0) }
                }
            }
        }
    }

    @ViewBuilder
    private func tags(_ idea: YuvaIdea) -> some View {
        FeedbackTag(text: idea.stage.label, tint: idea.stage.tint)
        if idea.state == .pending { FeedbackTag(text: L.t("roadmap.waiting"), tint: .orange) }
    }

    private var sending: Bool { model.replying.contains(id) }

    private var canSend: Bool { !sending && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 4) {
            TextField(L.t(typeSize.isAccessibilitySize ? "roadmap.reply" : "roadmap.writeReply"), text: $text, axis: .vertical)
                .lineLimit(1...5)
                .textFieldStyle(.plain)
                .disabled(sending)
                .padding(.leading, 16).padding(.vertical, 11)
                .accessibilityIdentifier("yuva.roadmap.reply.input")
            Button {
                Task { if await model.reply(to: id, text) { text = "" } }
            } label: {
                if sending {
                    ProgressView().frame(width: 32, height: 32)
                } else {
                    Image(systemName: "arrow.up.circle.fill").font(.system(size: 32))
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.white, canSend ? Color.accentColor : Color.secondary.opacity(0.35))
                }
            }
            .buttonStyle(.plain)
            .disabled(!canSend)
            .padding(.trailing, 6).padding(.bottom, 6)
            .accessibilityLabel(L.t("roadmap.reply"))
            .accessibilityIdentifier("yuva.roadmap.reply.send")
        }
        .glassCapsule()
        .padding(.horizontal, 12).padding(.vertical, 8)
    }
}

struct IdeaReply: View {
    let post: YuvaIdeaPost

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            AvatarView(initials: post.author.initials, size: 32)
            VStack(alignment: .leading, spacing: 4) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) { header }
                    VStack(alignment: .leading, spacing: 4) { header }
                }
                PostBody(html: post.bodyHtml)
                Text(ShortTime.string(post.createdAt)).font(.caption).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("yuva.roadmap.reply")
    }

    @ViewBuilder
    private var header: some View {
        Text(name).font(.subheadline.weight(.semibold))
        if post.author.kind == .member { FeedbackTag(text: L.t("roadmap.team"), tint: .accentColor) }
        if post.state == .pending { FeedbackTag(text: L.t("roadmap.waiting"), tint: .orange) }
    }

    private var name: String {
        if post.mine { return L.t("thread.you") }
        return post.author.name.flatMap { $0.isEmpty ? nil : $0 } ?? (post.author.deleted ? "?" : L.t("roadmap.reader"))
    }
}

struct RoadmapSuggestView: View {
    private let roadmap: RoadmapModel
    private let view: (String) -> Void
    @State private var model: SuggestModel
    @State private var reading: YuvaIdea?
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focused: Bool

    init(model roadmap: RoadmapModel, view: @escaping (String) -> Void) {
        self.roadmap = roadmap
        self.view = view
        _model = State(initialValue: SuggestModel(roadmap: roadmap))
    }

    var body: some View {
        NavigationStack {
            Group {
                if let sent = model.sent { done(sent) } else { form }
            }
            .navigationTitle(model.sent == nil ? L.t("roadmap.suggestTitle") : "")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .navigationDestination(item: $reading) { RoadmapIdeaView(model: roadmap, id: $0.id) }
        }
        .interactiveDismissDisabled(model.sending)
    }

    private var form: some View {
        Form {
            Section {
                TextField(L.t("roadmap.ideaTitle"), text: $model.title)
                    .focused($focused)
                    .onChange(of: model.title) { model.titleChanged() }
                    .accessibilityIdentifier("yuva.roadmap.suggest.title")
                TextField(L.t("roadmap.ideaBody"), text: $model.body, axis: .vertical)
                    .lineLimit(5...12)
                    .accessibilityIdentifier("yuva.roadmap.suggest.body")
            } footer: {
                if let failure = model.failure {
                    Text(failure).foregroundStyle(.red).accessibilityIdentifier("yuva.roadmap.suggest.failure")
                }
            }
            .disabled(model.sending)
            if !model.similar.isEmpty {
                Section(L.t("roadmap.similar")) {
                    ForEach(model.similar) { idea in IdeaRow(idea: idea, model: roadmap) { reading = idea } }
                }
            }
        }
        .formStyle(.grouped)
        .animation(.snappy, value: model.similar.map(\.id))
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(L.t("feedback.cancel")) { dismiss() }.disabled(model.sending)
            }
            ToolbarItem(placement: .confirmationAction) {
                if model.sending {
                    ProgressView().accessibilityLabel(L.t("thread.sending"))
                } else {
                    Button(L.t("roadmap.sendIdea")) { Task { await model.send() } }
                        .disabled(!model.canSend)
                        .accessibilityIdentifier("yuva.roadmap.suggest.send")
                }
            }
        }
        .roadmapMessage(Bindable(roadmap).message)
        .onAppear { focused = true }
    }

    private func done(_ idea: YuvaIdea) -> some View {
        ContentUnavailableView {
            Label(
                L.t(idea.state == .pending ? "roadmap.sentForReview" : "roadmap.sentPublished"),
                systemImage: "checkmark.circle.fill")
        } actions: {
            Button(L.t("roadmap.viewIdea")) { view(idea.id) }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("yuva.roadmap.suggest.view")
            Button(L.t("feedback.done")) { dismiss() }
                .accessibilityIdentifier("yuva.roadmap.suggest.done")
        }
    }
}

extension View {
    func roadmapMessage(_ message: Binding<String?>) -> some View {
        overlay(alignment: .bottom) {
            if let text = message.wrappedValue {
                Text(text)
                    .font(.footnote).multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(.regularMaterial, in: Capsule())
                    .padding(.horizontal, 24).padding(.bottom, 16)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .accessibilityIdentifier("yuva.roadmap.message")
            }
        }
        .animation(.snappy, value: message.wrappedValue)
        .task(id: message.wrappedValue) {
            guard let text = message.wrappedValue else { return }
            AccessibilityNotification.Announcement(text).post()
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled { message.wrappedValue = nil }
        }
    }
}
