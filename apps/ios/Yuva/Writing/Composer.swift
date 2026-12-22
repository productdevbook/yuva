import Foundation
import Observation
import UniformTypeIdentifiers

/// The reply or note being written in one conversation. What is written stays on the device until it is sent.
@MainActor @Observable
final class Composer {
    var reply: Reply {
        get { outbox.draft(for: timeline.id).current }
        set { change { $0.current = newValue } }
    }
    var kind: Reply.Kind {
        get { reply.kind }
        set { change { $0.turn(to: newValue) } }
    }
    private(set) var signature = ""
    private(set) var people: [Reply.Mention] = []
    private(set) var cannedReplies: [CannedReply] = []
    private(set) var cannedFailure: Failure?
    private(set) var isLoadingCanned = false

    @ObservationIgnored private let timeline: Timeline
    @ObservationIgnored private var toldTyping: Date?

    init(timeline: Timeline) {
        self.timeline = timeline
    }

    private func change(_ edit: (inout Draft) -> Void) {
        let before = outbox.draft(for: timeline.id)
        var draft = before
        edit(&draft)
        guard draft != before else { return }
        outbox.setDraft(draft, for: timeline.id)
        if draft.current.text != before.current.text || draft.current.kind != before.current.kind { tellTyping() }
    }

    private var workspace: Workspace { timeline.workspace }
    private var outbox: Outbox { workspace.outbox }

    /// Only e-mailed replies carry one.
    var hasSignature: Bool { reply.kind == .message && timeline.conversation?.channelKind == .email && !signature.isEmpty }

    func load() async {
        guard let inbox = timeline.inbox else { return }
        if let signatures = try? await workspace.send(.signatures, as: Page<MemberSignature>.self) {
            signature = signatures.items.first { $0.inboxId == inbox.id }?.text ?? ""
        }
        guard let members = try? await workspace.members(of: inbox) else { return }
        let me = workspace.account.memberID
        let ids = Set(members.map(\.id))
        let teams = workspace.directory.teams.compactMap { team -> Reply.Mention? in
            let members = team.memberIds.filter { ids.contains($0) && $0 != me }
            return team.handle.flatMap { members.isEmpty ? nil : Reply.Mention(name: $0, members: members) }
        }
        people = members.filter { $0.id != me }.map { Reply.Mention(name: $0.displayName, members: [$0.id]) } + teams
    }

    func loadCanned() async {
        guard let inbox = timeline.inbox else { return }
        isLoadingCanned = true
        defer { isLoadingCanned = false }
        do {
            cannedReplies = try await workspace.send(.cannedReplies(inbox: inbox.id), as: Page<CannedReply>.self).items
            cannedFailure = nil
        } catch {
            cannedFailure = Failure(error)
        }
    }

    // MARK: Mentions

    /// Who is meant by an `@` and what follows it at the end of the text.
    var suggestions: [Reply.Mention] {
        guard let typed = Self.mention(in: reply) else { return [] }
        return Array(people.filter { typed.isEmpty || $0.name.localizedStandardContains(typed) }.prefix(5))
    }

    static func mention(in reply: Reply) -> Substring? {
        guard reply.kind == .note, let at = reply.text.lastIndex(of: "@") else { return nil }
        if at != reply.text.startIndex, !reply.text[reply.text.index(before: at)].isWhitespace { return nil }
        let typed = reply.text[reply.text.index(after: at)...]
        return typed.contains(where: \.isNewline) || typed.count > 40 ? nil : typed
    }

    func mention(_ person: Reply.Mention) {
        guard let typed = Self.mention(in: reply) else { return }
        reply.text.replaceSubrange(typed.startIndex..., with: "\(person.name) ")
        if !reply.mentions.contains(person) { reply.mentions.append(person) }
    }

    // MARK: Canned replies

    func insert(_ canned: CannedReply) {
        let text = canned.text(values)
        reply.text = reply.text.allSatisfy(\.isWhitespace) ? text : reply.text + (reply.text.last?.isWhitespace == true ? "" : " ") + text
        let new = (canned.files ?? []).filter { !reply.savedFiles.contains($0) }
        reply.savedFiles += new.prefix(max(0, Reply.mostFiles - fileCount))
    }

    private var values: [String: String] {
        let contact = timeline.contact?.name.trimmingCharacters(in: .whitespaces) ?? ""
        let member = workspace.directory.member(workspace.account.memberID)?.name ?? workspace.account.personName
        return [
            "contact.name": contact, "contact.first_name": first(contact), "member.name": member, "member.first_name": first(member),
            "inbox.name": timeline.inbox?.name ?? "", "conversation.number": timeline.conversation.map { String($0.number) } ?? "",
        ]
    }

    private func first(_ name: String) -> String { name.split(separator: " ").first.map(String.init) ?? "" }

    // MARK: Files

    var fileCount: Int { reply.files.count + reply.savedFiles.count }
    var canAttach: Bool { fileCount < Reply.mostFiles }

    // The kind is the one the files were chosen for: another may be written by the time they are here.
    func attach(_ data: Data, name: String, type: UTType, to kind: Reply.Kind) async throws {
        try await attach(name, data.count, to: kind) { try await self.outbox.attach(data, name: name, contentType: Self.contentType(type)) }
    }

    func attach(contentsOf url: URL, name: String, type: UTType, to kind: Reply.Kind) async throws {
        guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize else { throw CocoaError(.fileReadUnknown) }
        try await attach(name, size, to: kind) { try await self.outbox.attach(contentsOf: url, name: name, contentType: Self.contentType(type)) }
    }

    private static func contentType(_ type: UTType) -> String { type.preferredMIMEType ?? "application/octet-stream" }

    private func attach(_ name: String, _ size: Int, to kind: Reply.Kind, keep: () async throws -> Reply.File) async throws {
        let reply = outbox.draft(for: timeline.id).reply(of: kind)
        guard reply.files.count + reply.savedFiles.count < Reply.mostFiles else { return }
        guard reply.files.reduce(size, { $0 + $1.size }) <= Reply.largestFiles else {
            throw Failure.refused(String(localized: "“\(name)” is too large to send from this app."))
        }
        let file = try await keep()
        change { $0.add(file, to: kind) }
    }

    func remove(_ file: Reply.File) {
        reply.files.removeAll { $0 == file }
        outbox.remove([file])
    }

    // MARK: Sending

    func send(closing: Bool = false, at time: Date? = nil) {
        guard !reply.isEmpty else { return }
        let sent = reply
        change { $0.finish() }
        outbox.add(
            sent, to: timeline.id, recipient: timeline.contact.displayName, inbox: timeline.conversation?.inboxId, closes: closing, at: time
        )
    }

    /// The customer and the team see it for six seconds, so it is told again while the member writes.
    private func tellTyping() {
        let isTyping = reply.kind == .message && !reply.isEmpty
        if isTyping, let toldTyping, Date.now.timeIntervalSince(toldTyping) < 4 { return }
        guard isTyping || toldTyping != nil else { return }
        toldTyping = isTyping ? .now : nil
        Task { [workspace, id = timeline.id] in try? await workspace.data(for: .typing(id, isTyping)) }
    }
}
