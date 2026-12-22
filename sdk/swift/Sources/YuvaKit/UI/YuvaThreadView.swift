import SwiftUI

struct ThreadItem: Identifiable {
    enum State { case sending, queued, sent, failed }

    let id: String
    var message: YuvaMessage?
    var body: String
    var uploads: [YuvaUpload]
    var state: State
    var createdAt: Date
    var failure: String?
    var askPerson = false

    var mine: Bool { message.map { $0.author.type == .contact } ?? true }
}

@MainActor
@Observable
final class ThreadModel {
    let client: YuvaClient
    let email: EmailCapture
    var conversationId: String?
    var items: [ThreadItem] = []
    var conversation: YuvaConversation?
    var inbox: YuvaInbox?
    var memberReadAt: Date?
    var typingAuthor: YuvaMessageAuthor?
    private(set) var aiChoice: AiChoice?
    private var choiceUser = 0
    private var askingPerson = false
    var connected = true
    var loading = false
    var failed = false
    var failure = ""
    var ratingChoice: YuvaRating?
    var ratingSending = false
    var ratingError: String?
    var removed = false
    var text = ""
    var restored: String?
    private var olderCursor: String?
    private var loadingOlder = false
    private var unloaded = false
    private var outboxSync: Task<Void, Never>?
    private var outboxGeneration = 0
    private var formerDraft: String?
    private var draftConversationId: String?
    private var helpArticleId: String?
    private var draftSave: Task<Void, Never>?
    private var typingClear: Task<Void, Never>?
    private var typingSentAt: Date?
    private var typingIdle: Task<Void, Never>?
    var visible = false

    init(client: YuvaClient, conversationId: String?, helpArticleId: String? = nil) {
        self.client = client
        self.helpArticleId = helpArticleId
        email = EmailCapture(client: client)
        self.conversationId = conversationId
        draftConversationId = conversationId
    }

    func load(refresh: Bool = false) async {
        loading = items.isEmpty && conversationId != nil
        defer { loading = false }
        await syncOutbox()
        loading = items.isEmpty && conversationId != nil
        do {
            let refreshed = refresh ? (try? await client.refreshSession()) : nil
            let session = if let refreshed { refreshed } else { try await client.start() }
            withdrawDraft(await client.outboxGeneration)
            withdrawChoice(await client.outboxUser)
            inbox = session.inbox
            email.update(session.contact)
            unloaded = false
            guard let id = conversationId else { return }
            async let conversation = client.conversation(id: id)
            let page = try await client.messages(conversationId: id, order: .desc, limit: 30)
            self.conversation = try await conversation
            memberReadAt = self.conversation?.lastReadByMemberAt
            guard id == conversationId else { return }
            let known = Set(page.items.map(\.id))
            let newest = page.items.first?.createdAt ?? .distantPast
            let kept = items.filter { item in
                guard let message = item.message else { return true }
                return message.conversationId == id && !known.contains(message.id) && message.createdAt >= newest
            }
            items = page.items.reversed().map(Self.item) + kept
            olderCursor = page.nextCursor
            failed = false
            await syncOutbox()
            await markRead()
        } catch {
            withdrawDraft(await client.outboxGeneration)
            failure = L.message(for: error)
            failed = items.isEmpty
            unloaded = true
        }
    }

    func loadOlder() async {
        guard let id = conversationId, let cursor = olderCursor, !loadingOlder else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        guard let page = try? await client.messages(conversationId: id, order: .desc, cursor: cursor, limit: 30) else {
            return
        }
        let known = Set(items.map(\.id))
        items.insert(contentsOf: page.items.reversed().filter { !known.contains($0.id) }.map(Self.item), at: 0)
        olderCursor = page.nextCursor
    }

    var canLoadOlder: Bool { olderCursor != nil }

    func listen() async {
        for await event in client.events() {
            switch event {
            case .messageCreated(let message), .messageUpdated(let message), .messageRedacted(let message):
                guard message.conversationId == conversationId else { continue }
                upsert(message)
                if message.author.type.isTeam {
                    typingAuthor = nil
                    await markRead()
                }
            case .conversationRemoved(let id):
                guard id == conversationId else { continue }
                stopTyping()
                conversationId = nil
                conversation = nil
                olderCursor = nil
                memberReadAt = nil
                typingAuthor = nil
                ratingChoice = nil
                items = []
                removed = true
            case .conversationUpdated(let id, _, _, _, let progress, let aiHandling):
                guard id == conversationId else { continue }
                if let aiHandling { conversation?.aiHandling = aiHandling }
                if let updated = try? await client.conversation(id: id) {
                    conversation = updated.settingFeedbackProgress(progress)
                }
            case .read(let id, let readAt):
                if id == conversationId { memberReadAt = max(memberReadAt ?? readAt, readAt) }
            case .typing(let id, let typing, let author):
                guard id == conversationId else { continue }
                typingClear?.cancel()
                typingAuthor = typing ? author : nil
                if typing {
                    typingClear = Task { [weak self] in
                        try? await Task.sleep(for: .seconds(8))
                        if !Task.isCancelled { self?.typingAuthor = nil }
                    }
                }
            case .presence:
                guard let session = try? await client.refreshSession() else { continue }
                inbox = session.inbox
                email.update(session.contact)
            case .inboxUpdated(let updated):
                let asked = inbox?.askForRating
                inbox = updated
                if let contact = await client.session?.contact { email.update(contact) }
                if asked != nil, asked != updated.askForRating, let id = conversationId,
                   let refreshed = try? await client.conversation(id: id) {
                    conversation = refreshed
                }
            case .contactUpdated(let contact):
                email.update(contact)
            case .connectionChanged(let connected):
                self.connected = connected
                guard connected else { continue }
                if let contact = await client.session?.contact { email.update(contact) }
                if unloaded { await load() } else { await syncOutbox() }
            case .outboxChanged(let id):
                withdrawDraft(await client.outboxGeneration)
                withdrawChoice(await client.outboxUser)
                if id == conversationId { await syncOutbox() }
            case .resyncRequired:
                await load(refresh: true)
            default:
                break
            }
        }
    }

    var showsRating: Bool {
        guard let conversation, !conversation.isFeedback, conversation.status == .closed else { return false }
        return conversation.canRate || conversation.rating != nil
    }

    var aiIntro: YuvaInboxAi? {
        guard conversationId == nil, items.isEmpty, let ai = inbox?.ai, ai.now else { return nil }
        return ai
    }

    var canAskPerson: Bool {
        conversation?.aiHandling == true && !askingPerson && !items.contains(where: \.askPerson)
    }

    func choose(_ choice: AiChoice) { aiChoice = choice }

    private func withdrawChoice(_ user: Int) {
        guard user != choiceUser else { return }
        choiceUser = user
        aiChoice = nil
    }

    func askPerson() async -> String? {
        guard canAskPerson else { return nil }
        askingPerson = true
        defer { askingPerson = false }
        return await enqueue(L.t("ai.personMessage"), uploads: [], askPerson: true)
    }

    var emailState: EmailCardState? {
        email.state(started: items.contains { $0.mine && $0.state != .failed }, inbox: inbox)
    }

    var feedbackNoteState: YuvaFeedbackState? {
        guard let conversation, conversation.isFeedback else { return nil }
        if conversation.status == .closed { return .resolved }
        return feedbackState
    }

    var feedbackState: YuvaFeedbackState? {
        guard let conversation, conversation.isFeedback else { return nil }
        let last = items.last(where: { $0.message != nil })?.message?.author.type ?? conversation.lastMessage?.authorType
        return .of(status: conversation.status, lastAuthor: last, progress: conversation.feedback?.progress)
    }

    func rate(_ rating: YuvaRating, comment: String?) async {
        guard let id = conversationId, !ratingSending else { return }
        ratingSending = true
        ratingError = nil
        defer { ratingSending = false }
        do {
            conversation = try await client.rate(conversationId: id, rating: rating, comment: comment)
            ratingChoice = nil
        } catch let error as YuvaError where error.status == 409 {
            if let refreshed = try? await client.conversation(id: id) { conversation = refreshed }
            ratingChoice = nil
        } catch {
            ratingError = L.message(for: error)
        }
    }

    func send(_ text: String, uploads: [YuvaUpload]) async -> String? {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !body.isEmpty || !uploads.isEmpty else { return nil }
        stopTyping()
        let shown = aiIntro?.askConsent == true ? aiChoice : nil
        let choice = await client.outboxUser == choiceUser ? shown : nil
        return await enqueue(body, uploads: uploads, askPerson: choice == .person, aiConsent: choice == .agent)
    }

    private func enqueue(
        _ body: String, uploads: [YuvaUpload], askPerson: Bool, aiConsent: Bool = false
    ) async -> String? {
        do {
            let queued = try await client.enqueue(
                conversationId: conversationId, body: body, attachments: uploads,
                helpArticleId: conversationId == nil ? helpArticleId : nil,
                follows: conversationId == nil ? items.last?.id : nil, askPerson: askPerson, aiConsent: aiConsent)
            removed = false
            await syncOutbox(queued)
            return nil
        } catch {
            return L.message(for: error)
        }
    }

    func retry(_ clientId: String) async {
        await client.outbox.retry(clientId: clientId)
        await syncOutbox()
    }

    func discard(_ clientId: String) async {
        await client.outbox.discard(clientId: clientId)
        await syncOutbox()
    }

    func syncOutbox(_ queued: YuvaOutboxMessage? = nil) async {
        let former = outboxSync
        let sync = Task {
            await former?.value
            await readOutbox(queued)
        }
        outboxSync = sync
        await sync.value
    }

    private func readOutbox(_ queued: YuvaOutboxMessage?) async {
        if let queued, !items.contains(where: { $0.id == queued.clientId || $0.message?.clientId == queued.clientId }) {
            items.append(Self.item(queued))
        }
        var id: String?
        var waiting: [YuvaOutboxMessage]
        repeat {
            for (clientId, delivery) in await deliveries() {
                join(delivery)
                upsert(delivery.message)
                items.removeAll { $0.message == nil && $0.id == clientId }
            }
            id = conversationId
            waiting = await client.outbox.pending(conversationId: id)
            guard id == conversationId else { return }
        } while await !deliveries().isEmpty
        let known = Set(items.compactMap { $0.message?.clientId })
        items = items.filter { $0.message != nil }
            + waiting.filter { !known.contains($0.clientId) }.map(Self.item)
        if !items.isEmpty { failed = false }
    }

    private func deliveries() async -> [(String, OutboxDelivery)] {
        var delivered: [(String, OutboxDelivery)] = []
        for item in items where item.message == nil {
            if let delivery = await client.delivery(item.id) { delivered.append((item.id, delivery)) }
        }
        return delivered
    }

    private func join(_ delivery: OutboxDelivery) {
        let id = delivery.message.conversationId
        guard id != conversationId else { return }
        conversationId = id
        aiChoice = nil
        helpArticleId = nil
        items.removeAll { $0.message != nil && $0.message?.conversationId != id }
        olderCursor = nil
        removed = false
        conversation = delivery.conversation
        guard conversation == nil else { return }
        Task {
            guard let joined = try? await client.conversation(id: id), conversationId == id else { return }
            conversation = joined
        }
    }

    func restoreDraft() async {
        let draft = await client.draft(conversationId)
        withdrawDraft(draft.generation)
        outboxGeneration = draft.generation
        guard let kept = draft.text, text.isEmpty else { return }
        restored = kept
        formerDraft = kept
        text = kept
        withdrawDraft(await client.outboxGeneration)
    }

    private func withdrawDraft(_ generation: Int) {
        guard let draft = formerDraft, generation != outboxGeneration else { return }
        formerDraft = nil
        if text.contains(draft) { text = "" }
    }

    func keepDraft(_ text: String, now: Bool = false) {
        draftSave?.cancel()
        let generation = outboxGeneration
        draftSave = Task {
            if !now, !text.isEmpty { try? await Task.sleep(for: .milliseconds(500)) }
            guard !Task.isCancelled else { return }
            if draftConversationId != conversationId {
                await client.setDraft(draftConversationId, text: "", generation: generation)
                draftConversationId = conversationId
            }
            await client.setDraft(conversationId, text: text, generation: generation)
        }
    }
    private func upsert(_ message: YuvaMessage) {
        let item = Self.item(message)
        if let index = items.firstIndex(where: { $0.id == message.id || (message.clientId != nil && $0.id == message.clientId) }) {
            if items[index].askPerson { conversation?.aiHandling = false }
            items[index] = item
        } else {
            items.append(item)
        }
    }

    private static func item(_ message: YuvaMessage) -> ThreadItem {
        ThreadItem(
            id: message.id, message: message, body: message.bodyWithoutCards, uploads: [], state: .sent, createdAt: message.createdAt)
    }

    private static func item(_ message: YuvaOutboxMessage) -> ThreadItem {
        let state: ThreadItem.State =
            switch message.state {
            case .sending: .sending
            case .queued: .queued
            case .failed: .failed
            }
        return ThreadItem(
            id: message.clientId, body: message.body, uploads: message.attachments, state: state,
            createdAt: message.createdAt, failure: message.error.map(L.message(for:)), askPerson: message.askPerson)
    }

    func markRead() async {
        guard visible, let id = conversationId,
              let last = items.last(where: { $0.message?.author.type.isTeam == true })?.message
        else { return }
        _ = try? await client.markRead(conversationId: id, messageId: last.id)
    }

    func typing(_ text: String) {
        guard let id = conversationId, !text.isEmpty else { return }
        typingIdle?.cancel()
        typingIdle = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled { self?.stopTyping() }
        }
        if let sent = typingSentAt, Date().timeIntervalSince(sent) < 3 { return }
        typingSentAt = Date()
        Task { try? await client.setTyping(conversationId: id, typing: true) }
    }

    func stopTyping() {
        typingIdle?.cancel()
        guard typingSentAt != nil, let id = conversationId else { return }
        typingSentAt = nil
        Task { try? await client.setTyping(conversationId: id, typing: false) }
    }

    var seenMessageId: String? {
        guard let readAt = memberReadAt else { return nil }
        return items.last(where: { $0.mine && $0.message != nil && $0.createdAt <= readAt })?.id
    }
}

public struct YuvaThreadView: View {
    @State private var model: ThreadModel
    @State private var uploads: [YuvaUpload] = []
    @State private var attachNotice: String?
    @State private var viewing: YuvaAttachment?
    @State private var reading: YuvaMessageCard?
    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var bottomY: CGFloat = 0
    @State private var viewport: CGFloat = 0
    @State private var unseen = false
    @State private var sent = 0
    @FocusState private var writing: Bool

    public init(client: YuvaClient, conversationId: String?) {
        self.init(client: client, conversationId: conversationId, helpArticleId: nil)
    }

    init(client: YuvaClient, conversationId: String?, helpArticleId: String?) {
        _model = State(
            initialValue: ThreadModel(client: client, conversationId: conversationId, helpArticleId: helpArticleId))
    }

    public var body: some View {
        VStack(spacing: 0) {
            if !model.connected {
                Text(L.t("connection.connecting"))
                    .font(.caption).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity).padding(4).background(.bar)
            }
            if let state = model.feedbackState {
                FeedbackHeader(feedback: model.conversation?.feedback, state: state)
            }
            messages
        }
        .bottomBar {
            VStack(spacing: 0) {
                YuvaStatusLine(status: model.inbox?.status)
                composer
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: sent)
        #if os(iOS)
        .fullScreenCover(item: $viewing) { ImageViewer(client: model.client, attachment: $0) }
        #else
        .sheet(item: $viewing) { ImageViewer(client: model.client, attachment: $0).frame(minWidth: 480, minHeight: 360) }
        #endif
        .sheet(item: $reading) { YuvaHelpView(client: model.client, article: $0.articleId, closes: true) }
        .navigationTitle(title)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .updatePrompt(model.client, from: .screen)
        .task { await model.load() }
        .task { await model.listen() }
        .task { await model.restoreDraft() }
        .onAppear {
            model.visible = true
            Task { await model.markRead() }
        }
        .onDisappear {
            model.visible = false
            model.stopTyping()
            model.keepDraft(model.text, now: true)
        }
    }

    private var atBottom: Bool { viewport == 0 || bottomY <= viewport + 80 }

    private var title: String {
        if let subject = model.conversation?.subject, !subject.isEmpty { return subject }
        if model.conversation?.isFeedback == true { return L.t("feedback.kind") }
        return model.inbox?.name ?? L.t("thread.title")
    }

    private var messages: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 0) {
                    if model.canLoadOlder {
                        ProgressView().padding().onAppear { Task { await model.loadOlder() } }
                    }
                    if model.removed {
                        Text(L.t("conversation.removed"))
                            .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 24)
                            .accessibilityIdentifier("yuva.thread.removedNote")
                    }
                    if model.items.isEmpty && !model.loading && !model.failed {
                        greeting
                    }
                    if let ai = model.aiIntro {
                        AiIntro(ai: ai, choice: model.aiChoice) { choice in
                            writing = true
                            model.choose(choice)
                        }
                    }
                    ForEach(ThreadLayout.rows(model.items)) { row in
                        if row.startsDay {
                            Text(ShortTime.daySeparator(row.item.createdAt))
                                .font(.caption.weight(.medium)).foregroundStyle(.secondary)
                                .frame(maxWidth: .infinity).padding(.top, 16).padding(.bottom, 8)
                        }
                        MessageRow(
                            item: row.item, client: model.client, seen: row.item.id == model.seenMessageId,
                            showStatus: row.item.mine
                                && (row.item.id == model.items.last(where: \.mine)?.id || row.item.state != .sent),
                            first: row.first, last: row.last,
                            retry: { Task { await model.retry(row.item.id) } },
                            discard: { Task { await model.discard(row.item.id) } },
                            openImage: { viewing = $0 }, openCard: open
                        )
                        .padding(.top, row.first && !row.startsDay ? 10 : 2)
                        .id(row.item.id)
                    }
                    if let state = model.feedbackNoteState, state == .resolved || state.isProgress {
                        Label(
                            L.t(state.isProgress ? "feedback.progressNote." + state.rawValue : "feedback.resolvedNote"),
                            systemImage: state.isProgress ? "flag.fill" : "checkmark.circle.fill")
                            .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.vertical, 16)
                            .id("resolved")
                            .accessibilityIdentifier("yuva.feedback.resolvedNote")
                    }
                    if model.showsRating {
                        RatingCard(model: model).id("rating")
                    }
                    if let state = model.emailState {
                        EmailCard(email: model.email, state: state).id("email")
                    }
                    if let author = model.typingAuthor {
                        let name = author.spokenName
                        HStack(alignment: .bottom, spacing: 8) {
                            AvatarView(initials: String((author.name ?? "").prefix(1)).uppercased(), size: 28)
                            TypingDots()
                                .padding(.horizontal, 14).padding(.vertical, 13)
                                .background(Color.secondary.opacity(0.18), in: Capsule())
                            if author.ai { AiLabel().padding(.bottom, 10) }
                            Spacer()
                        }
                        .padding(.horizontal, 12).padding(.top, 10)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(name.isEmpty ? L.t("thread.typingSomeone") : L.f("thread.typing", name))
                        .accessibilityIdentifier("yuva.thread.typing")
                        .transition(.scale(scale: 0.6, anchor: .bottomLeading).combined(with: .opacity))
                        .id("typing")
                    }
                    Color.clear.frame(height: 1)
                        .id("bottom")
                        .onGeometryChange(for: CGFloat.self, of: { $0.frame(in: .scrollView).minY }) { bottomY = $0 }
                }
                .padding(.vertical, 8)
                .animation(.snappy, value: model.typingAuthor)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(.bottom)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { viewport = $0 }
            .onChange(of: atBottom) { _, now in if now { unseen = false } }
            .overlay {
                if model.loading {
                    ProgressView()
                } else if model.failed {
                    ContentUnavailableView {
                        Label(model.failure, systemImage: "wifi.exclamationmark")
                    } actions: {
                        Button(L.t("error.retry")) { Task { await model.load() } }
                            .buttonStyle(.borderedProminent)
                            .accessibilityIdentifier("yuva.thread.retry")
                    }
                }
            }
            .overlay(alignment: .bottomTrailing) {
                if !atBottom && !model.items.isEmpty {
                    Button {
                        withAnimation(.snappy) { proxy.scrollTo("bottom", anchor: .bottom) }
                    } label: {
                        Image(systemName: "chevron.down").font(.body.weight(.semibold)).frame(width: 44, height: 44)
                    }
                    .glassCircle()
                    .overlay(alignment: .topTrailing) {
                        if unseen { Circle().fill(Color.accentColor).frame(width: 10, height: 10) }
                    }
                    .padding(16)
                    .transition(.scale.combined(with: .opacity))
                    .accessibilityLabel(L.t("thread.scrollToBottom"))
                    .accessibilityIdentifier("yuva.thread.scrollToBottom")
                }
            }
            .animation(.snappy, value: atBottom)
            .onChange(of: model.items.last?.id) { _, id in
                guard let id, let last = model.items.last else { return }
                if atBottom || (last.mine && last.message == nil) {
                    withAnimation { proxy.scrollTo(model.emailState == nil ? id : "email", anchor: .bottom) }
                } else if !last.mine {
                    unseen = true
                }
            }
            .onChange(of: model.showsRating) { _, shows in
                if shows { withAnimation { proxy.scrollTo("rating", anchor: .bottom) } }
            }
            .onChange(of: model.emailState) { _, state in
                if state != nil, atBottom { withAnimation { proxy.scrollTo("email", anchor: .bottom) } }
            }
            .onChange(of: model.typingAuthor) { _, author in
                if author != nil, atBottom { withAnimation { proxy.scrollTo("typing", anchor: .bottom) } }
            }
        }
    }

    private func open(_ card: YuvaMessageCard) {
        if card.opensInApp(model.inbox) {
            reading = card
        } else if let url = URL(string: card.url), HTMLPage.opens(url) {
            openURL(url)
        }
    }

    private var greeting: some View {
        VStack(spacing: 8) {
            if let inbox = model.inbox {
                PresenceHeader(inbox: inbox)
                if let greeting = inbox.branding.greeting, !greeting.isEmpty {
                    Text(greeting).font(.callout).multilineTextAlignment(.center).foregroundStyle(.secondary)
                }
            }
        }
        .padding(24)
    }

    @ViewBuilder
    private var composerBackground: some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            Color.clear
        } else {
            Rectangle().fill(.bar).ignoresSafeArea()
        }
    }

    private var canSend: Bool {
        !model.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !uploads.isEmpty
    }

    private func send() {
        let message = (text: model.text, uploads: uploads)
        model.text = ""
        uploads = []
        attachNotice = nil
        Task {
            guard let notice = await model.send(message.text, uploads: message.uploads) else {
                sent += 1
                return
            }
            attachNotice = notice
            if model.text.isEmpty { model.text = message.text }
            if uploads.isEmpty { uploads = message.uploads }
        }
    }

    private var composer: some View {
        let limits = model.inbox?.attachments
        let sources = AttachSource.offered(limits)
        return VStack(spacing: 6) {
            if !uploads.isEmpty {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(Array(uploads.enumerated()), id: \.offset) { index, upload in
                            if let image = upload.image {
                                Image(platformImage: image).resizable().scaledToFill()
                                    .frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 8))
                                    .overlay(alignment: .topTrailing) {
                                        Button {
                                            uploads.remove(at: index)
                                        } label: {
                                            Image(systemName: "xmark.circle.fill").foregroundStyle(.white, .black.opacity(0.6))
                                        }
                                        .buttonStyle(.plain)
                                        .accessibilityLabel(L.f("attachment.remove", upload.filename))
                                    }
                            } else {
                                FileChip(name: upload.filename, size: Int64(upload.data.count)) { uploads.remove(at: index) }
                            }
                        }
                    }
                    .padding(.horizontal)
                }
            }
            if let attachNotice {
                Text(attachNotice)
                    .font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .accessibilityIdentifier("yuva.thread.attachNotice")
            }
            HStack(alignment: .bottom, spacing: 8) {
                if !sources.isEmpty {
                    AttachButton(client: model.client, limits: limits, uploads: $uploads, notice: $attachNotice) {
                        Image(systemName: "plus").font(.system(size: 20, weight: .medium)).frame(width: 44, height: 44)
                    }
                    .glassCircle()
                    .accessibilityLabel(L.t(sources.contains(.files) ? "thread.attachFiles" : "thread.attach"))
                    .accessibilityIdentifier("yuva.thread.attach")
                }
                HStack(alignment: .bottom, spacing: 4) {
                    TextField(L.t(typeSize.isAccessibilitySize ? "feedback.message" : "thread.placeholder"), text: $model.text, axis: .vertical)
                        .lineLimit(1...5)
                        .textFieldStyle(.plain)
                        .padding(.leading, 16).padding(.vertical, 11)
                        .onChange(of: model.text) { _, value in
                            guard value != model.restored else { return }
                            model.restored = nil
                            model.typing(value)
                            model.keepDraft(value)
                        }
                        .focused($writing)
                        .accessibilityHint(model.aiIntro == nil ? "" : L.t("ai.line"))
                        .accessibilityIdentifier("yuva.thread.input")
                    Button {
                        send()
                    } label: {
                        Image(systemName: "arrow.up.circle.fill").font(.system(size: 32))
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(.white, canSend ? Color.accentColor : Color.secondary.opacity(0.35))
                    }
                    .buttonStyle(.plain)
                    .disabled(!canSend)
                    .padding(.trailing, 6).padding(.bottom, 6)
                    .animation(.snappy, value: canSend)
                    .accessibilityLabel(L.t("thread.send"))
                    .accessibilityIdentifier("yuva.thread.send")
                }
                .glassCapsule()
            }
            .padding(.horizontal, 12)
            if model.canAskPerson {
                Button {
                    Task { attachNotice = await model.askPerson() }
                } label: {
                    Text(L.t("ai.person")).font(.footnote.weight(.semibold)).multilineTextAlignment(.center)
                        .padding(.horizontal, 16).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.borderless)
                .padding(.vertical, -4)
                .transition(.opacity)
                .accessibilityIdentifier("yuva.thread.askPerson")
            }
        }
        .animation(.snappy, value: model.canAskPerson)
        .padding(.vertical, 8)
        .background { composerBackground }
        .onChange(of: model.inbox?.attachments) { _, limits in
            guard let limits else { return }
            let refusal = uploads.lazy.compactMap(limits.refusal(for:)).first
            uploads.removeAll { limits.refusal(for: $0) != nil }
            if let refusal { attachNotice = L.message(for: refusal) }
        }
    }
}

struct FeedbackHeader: View {
    let feedback: YuvaFeedbackInfo?
    let state: YuvaFeedbackState

    var body: some View {
        HStack(spacing: 10) {
            CategoryIcon(key: feedback?.categoryKey, size: 28)
            if let feedback {
                Text(feedback.displayName).font(.subheadline.weight(.semibold))
            }
            Spacer()
            FeedbackTag(text: state.label, tint: state.tint)
                .accessibilityIdentifier("yuva.feedback.state." + state.rawValue)
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }
}

struct RatingCard: View {
    let model: ThreadModel
    @State private var comment = ""

    var body: some View {
        VStack(spacing: 10) {
            if let rating = model.conversation?.rating {
                Image(systemName: Self.symbol(rating, filled: true))
                    .font(.title2).foregroundStyle(.tint)
                    .accessibilityLabel(L.t("rating." + rating.rawValue))
                Text(L.t("rating.thanks")).font(.callout).multilineTextAlignment(.center)
                    .accessibilityIdentifier("yuva.rating.thanks")
            } else {
                Text(L.t("rating.prompt")).font(.callout.weight(.medium)).multilineTextAlignment(.center)
                HStack(spacing: 16) {
                    ForEach(YuvaRating.allCases, id: \.self) { rating in
                        Button {
                            model.ratingChoice = rating
                        } label: {
                            Image(systemName: Self.symbol(rating, filled: model.ratingChoice == rating))
                                .font(.title2).frame(width: 44, height: 36)
                        }
                        .buttonStyle(.bordered)
                        .clipShape(Capsule())
                        .accessibilityLabel(L.t("rating." + rating.rawValue))
                        .accessibilityAddTraits(model.ratingChoice == rating ? .isSelected : [])
                        .accessibilityIdentifier("yuva.rating." + rating.rawValue)
                    }
                }
                if let choice = model.ratingChoice {
                    TextField(L.t("rating.commentPlaceholder"), text: $comment, axis: .vertical)
                        .lineLimit(2...5)
                        .textFieldStyle(.plain)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 12).fill(.background))
                        .onChange(of: comment) { _, value in
                            if value.count > 2000 { comment = String(value.prefix(2000)) }
                        }
                        .accessibilityIdentifier("yuva.rating.comment")
                    if let error = model.ratingError {
                        Text(error).font(.caption).foregroundStyle(.red)
                    }
                    HStack {
                        Button(L.t("rating.skip")) {
                            Task { await model.rate(choice, comment: nil) }
                        }
                        .buttonStyle(.bordered)
                        .accessibilityIdentifier("yuva.rating.skip")
                        Button(L.t("rating.send")) {
                            Task { await model.rate(choice, comment: comment) }
                        }
                        .buttonStyle(.borderedProminent)
                        .accessibilityIdentifier("yuva.rating.send")
                    }
                }
            }
        }
        .disabled(model.ratingSending)
        .frame(maxWidth: .infinity)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(.quaternary.opacity(0.5)))
        .padding(.horizontal)
        .padding(.top, 8)
    }

    private static func symbol(_ rating: YuvaRating, filled: Bool) -> String {
        (rating == .good ? "hand.thumbsup" : "hand.thumbsdown") + (filled ? ".fill" : "")
    }
}

struct ThreadRowInfo: Identifiable {
    let item: ThreadItem
    let startsDay: Bool
    let first: Bool
    let last: Bool

    var id: String { item.id }
}

enum ThreadLayout {
    static let groupGap: TimeInterval = 5 * 60

    static func rows(_ items: [ThreadItem], calendar: Calendar = .current) -> [ThreadRowInfo] {
        items.indices.map { index in
            let item = items[index]
            let previous = index > 0 ? items[index - 1] : nil
            let next = index + 1 < items.count ? items[index + 1] : nil
            let startsDay = previous.map { !calendar.isDate($0.createdAt, inSameDayAs: item.createdAt) } ?? true
            let joinsPrevious = previous.map { !startsDay && joined($0, item) } ?? false
            let joinsNext = next.map { calendar.isDate($0.createdAt, inSameDayAs: item.createdAt) && joined(item, $0) } ?? false
            return ThreadRowInfo(item: item, startsDay: startsDay, first: !joinsPrevious, last: !joinsNext)
        }
    }

    private static func joined(_ a: ThreadItem, _ b: ThreadItem) -> Bool {
        key(a) == key(b) && b.createdAt.timeIntervalSince(a.createdAt) < groupGap
    }

    private static func key(_ item: ThreadItem) -> String {
        if item.mine { return "me" }
        guard let author = item.message?.author else { return "" }
        return author.type.rawValue + (author.ai ? ":ai:" : ":") + (author.name ?? "")
    }
}

struct MessageRow: View {
    let item: ThreadItem
    let client: YuvaClient
    let seen: Bool
    let showStatus: Bool
    let first: Bool
    let last: Bool
    let retry: () -> Void
    let discard: () -> Void
    var openImage: (YuvaAttachment) -> Void = { _ in }
    var openCard: (YuvaMessageCard) -> Void = { _ in }

    @Environment(\.dynamicTypeSize) private var typeSize
    private let avatarSize: CGFloat = 28
    private static let radius: CGFloat = 18
    private static let joined: CGFloat = 5

    private var margin: CGFloat { typeSize.isAccessibilitySize ? 0 : 56 }

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if item.mine {
                Spacer(minLength: margin)
            } else if let author = item.message?.author {
                if first {
                    AvatarView(initials: authorInitials(author), size: avatarSize)
                } else {
                    Color.clear.frame(width: avatarSize, height: avatarSize)
                }
            }
            VStack(alignment: item.mine ? .trailing : .leading, spacing: 4) {
                if first, !item.mine, let author = item.message?.author, !author.spokenName.isEmpty {
                    HStack(spacing: 6) {
                        if let name = author.name, !name.isEmpty {
                            Text(name).font(.caption).foregroundStyle(.secondary)
                        }
                        if author.ai { AiLabel() }
                    }
                    .padding(.horizontal, 4)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(author.spokenName)
                    .accessibilityIdentifier("yuva.thread.author")
                }
                if item.message?.redacted == true {
                    Text(L.t("thread.removed"))
                        .italic()
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .foregroundStyle(.secondary)
                        .background(
                            UnevenRoundedRectangle(cornerRadii: corners, style: .continuous)
                                .strokeBorder(Color.secondary.opacity(0.4)))
                } else {
                    attachments
                }
                if item.message?.redacted != true, !item.body.isEmpty {
                    Text(Links.attributed(item.body))
                        .textSelection(.enabled)
                        .tint(item.mine ? Color.white : Color.accentColor)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .foregroundStyle(item.mine ? Color.white : Color.primary)
                        .background(
                            UnevenRoundedRectangle(cornerRadii: corners, style: .continuous)
                                .fill(item.mine ? Color.accentColor : Color.secondary.opacity(0.18)))
                }
                if let message = item.message, !message.redacted {
                    ForEach(message.cards) { card in
                        MessageCardView(card: card) { openCard(card) }
                    }
                }
                if last || item.state != .sent { footer }
            }
            .opacity(item.state == .sending || item.state == .queued ? 0.6 : 1)
            if !item.mine { Spacer(minLength: margin) }
        }
        .padding(.horizontal, 12)
    }

    private var corners: RectangleCornerRadii {
        let big = Self.radius, small = Self.joined
        if item.mine {
            return .init(
                topLeading: big, bottomLeading: big, bottomTrailing: last ? big : small, topTrailing: first ? big : small)
        }
        return .init(
            topLeading: first ? big : small, bottomLeading: last ? big : small, bottomTrailing: big, topTrailing: big)
    }

    private func authorInitials(_ author: YuvaMessageAuthor) -> String {
        if let initials = author.initials, !initials.isEmpty { return initials }
        return String((author.name ?? "").prefix(1)).uppercased()
    }

    @ViewBuilder
    private var attachments: some View {
        if let message = item.message {
            ForEach(message.attachments) { attachment in
                if attachment.isImage {
                    AttachmentImageView(client: client, attachment: attachment) { openImage(attachment) }
                } else {
                    AttachmentFileView(client: client, attachment: attachment)
                }
            }
        } else {
            ForEach(Array(item.uploads.enumerated()), id: \.offset) { _, upload in
                if let image = upload.image {
                    Image(platformImage: image).resizable().scaledToFit()
                        .frame(maxWidth: 220, maxHeight: 260).clipShape(RoundedRectangle(cornerRadius: 14))
                } else {
                    FileChip(name: upload.filename, size: Int64(upload.data.count))
                }
            }
        }
    }

    private var footer: some View {
        VStack(alignment: item.mine ? .trailing : .leading, spacing: 4) {
            HStack(spacing: 4) {
                Text(ShortTime.clock(item.createdAt))
                if showStatus { status }
            }
            .foregroundStyle(.secondary)
            if item.state == .failed { failure }
        }
        .font(.caption2)
        .padding(.horizontal, 4)
    }

    @ViewBuilder
    private var failure: some View {
        if let reason = item.failure {
            Text(reason).font(.caption).foregroundStyle(.red).multilineTextAlignment(.trailing)
                .fixedSize(horizontal: false, vertical: true)
        }
        HStack(spacing: 16) {
            Button(L.t("error.retry"), action: retry)
                .accessibilityIdentifier("yuva.thread.retryMessage")
            Button(L.t("thread.delete"), role: .destructive, action: discard)
                .foregroundStyle(.red)
                .accessibilityIdentifier("yuva.thread.deleteMessage")
        }
        .font(.footnote.weight(.semibold))
        .buttonStyle(.borderless)
        .padding(.vertical, 4)
    }

    @ViewBuilder
    private var status: some View {
        switch item.state {
        case .sending:
            Text("· " + L.t("thread.sending"))
        case .queued:
            Text("· " + L.t("thread.waiting"))
                .accessibilityIdentifier("yuva.thread.waiting")
        case .failed:
            Label(L.t("thread.notSent"), systemImage: "exclamationmark.circle")
                .foregroundStyle(.red)
        case .sent:
            Text("· " + (seen ? L.t("thread.seen") : L.t("thread.sent")))
                .accessibilityIdentifier(seen ? "yuva.thread.seen" : "yuva.thread.sent")
        }
    }
}
