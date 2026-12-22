import Foundation

/// One signed-in workspace: a person's membership on one server.
struct Account: Codable, Identifiable, Hashable, Sendable {
    enum State: Codable, Hashable, Sendable {
        case active
        case signedOut
        case ssoRequired
        case refused(String?)
    }

    let id: String
    let server: Server
    let workspaceID: String
    let memberID: String
    var workspaceName: String
    var personName: String
    var email: String
    var role: Role
    var unread: Int
    var updatedAt: Date
    var state = State.active

    init?(server: Server, memberID: String, me: Me, at now: Date) {
        guard let membership = me.memberships.first(where: { $0.memberId == memberID }) else { return nil }
        self.id = Self.id(server: server, memberID: memberID)
        self.server = server
        self.workspaceID = membership.workspace.id
        self.memberID = memberID
        self.workspaceName = membership.workspace.name
        self.personName = me.person.name
        self.email = me.person.email
        self.role = membership.role
        self.unread = membership.unread
        self.updatedAt = now
    }

    static func id(server: Server, memberID: String) -> String { "\(server.issuer)#\(memberID)" }

    static func server(of id: String) -> Server { Server(issuer: String(id.prefix { $0 != "#" })) }
}
