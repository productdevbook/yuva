import SwiftUI
import UIKit
import UserNotifications
import YuvaKit

enum Screen: Identifiable {
    case conversations(YuvaConversationsSection?)
    case newMessage
    case feedback(YuvaUpload?)
    case help(article: String?, query: String?)
    case whatsNew(entry: String?)
    case roadmap(idea: String?)

    var id: String {
        switch self {
        case .conversations(.none): "all"
        case .conversations(.messages): "messages"
        case .conversations(.feedback): "feedbackList"
        case .newMessage: "newMessage"
        case .feedback: "feedback"
        case .help: "help"
        case .whatsNew: "whatsNew"
        case .roadmap: "roadmap"
        }
    }

    init?(launchArgument: String?) {
        switch launchArgument {
        case "all", "messages": self = .conversations(nil)
        case "onlyMessages": self = .conversations(.messages)
        case "onlyFeedback": self = .conversations(.feedback)
        case "newMessage": self = .newMessage
        case "feedback": self = .feedback(nil)
        case "help":
            let defaults = UserDefaults.standard
            self = .help(article: defaults.string(forKey: "YuvaArticle"), query: defaults.string(forKey: "YuvaQuery"))
        case "whatsNew": self = .whatsNew(entry: UserDefaults.standard.string(forKey: "YuvaEntry"))
        case "roadmap": self = .roadmap(idea: UserDefaults.standard.string(forKey: "YuvaIdea"))
        default: return nil
        }
    }
}

struct ContentView: View {
    private static let tokenSession = URLSession(configuration: .ephemeral)
    let config: ExampleConfig
    @AppStorage("userId") private var userId = ""
    @AppStorage("identified") private var identified = false
    @State private var client: YuvaClient?
    @State private var swap: Task<Void, Never>?
    @State private var screen: Screen?
    @State private var openConversationId: String?
    @State private var asksToSignIn = false
    @State private var covered = UserDefaults.standard.bool(forKey: "YuvaCover")

    init(config: ExampleConfig) {
        self.config = config
        let defaults = UserDefaults.standard
        _client = State(
            initialValue: Self.makeClient(
                config: config, identified: defaults.bool(forKey: "identified"),
                userId: defaults.string(forKey: "userId") ?? ""))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Mode", selection: $identified) {
                        Text("Anonymous").tag(false)
                        Text("Identified").tag(true)
                    }
                    .pickerStyle(.segmented)
                    if identified {
                        TextField("Host user id", text: $userId)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                } header: {
                    Text("Mode")
                } footer: {
                    Text(identified ? "Signed in through the identity token URL." : "A device session without sign-in.")
                }
                Section("Support") {
                    ScreenRow(
                        "Messages and feedback", systemImage: "bubble.left.and.bubble.right.fill", tint: .blue,
                        unread: client?.unread.messages ?? 0
                    ) {
                        screen = .conversations(nil)
                    }
                    .accessibilityIdentifier("example.messages")
                    ScreenRow("Messages only", systemImage: "bubble.left.fill", tint: .teal) {
                        screen = .conversations(.messages)
                    }
                    .accessibilityIdentifier("example.messagesOnly")
                    ScreenRow("Feedback only", systemImage: "lightbulb.fill", tint: .orange) {
                        screen = .conversations(.feedback)
                    }
                    .accessibilityIdentifier("example.feedbackList")
                    ScreenRow("New message", systemImage: "square.and.pencil", tint: .cyan) {
                        screen = .newMessage
                    }
                    .accessibilityIdentifier("example.newMessage")
                    ScreenRow("Send feedback", systemImage: "paperplane.fill", tint: .pink) {
                        screen = .feedback(captureScreen())
                    }
                    .accessibilityIdentifier("example.feedback")
                    ScreenRow("Help center", systemImage: "questionmark.circle.fill", tint: .indigo) {
                        screen = .help(article: nil, query: nil)
                    }
                    .accessibilityIdentifier("example.help")
                    ScreenRow("What's new", systemImage: "sparkles", tint: .purple, unread: client?.unread.whatsNew ?? 0) {
                        screen = .whatsNew(entry: nil)
                    }
                    .accessibilityIdentifier("example.whatsNew")
                    ScreenRow("Roadmap", systemImage: "map.fill", tint: .green) {
                        screen = .roadmap(idea: nil)
                    }
                    .accessibilityIdentifier("example.roadmap")
                }
                .disabled(client == nil)
                if identified, !userId.isEmpty, let client {
                    NewsletterSection(client: client)
                        .id(ObjectIdentifier(client))
                }
                NotificationsSection()
                Section("Server") {
                    LabeledContent("URL", value: config.serverURL.absoluteString)
                    LabeledContent("YuvaKit", value: Yuva.version)
                }
            }
            .navigationTitle("Yuva Example")
        }
        .sheet(item: $screen) { screen in
            if let client {
                switch screen {
                case .conversations(let section):
                    YuvaConversationsView(client: client, openConversationId: $openConversationId, section: section)
                case .newMessage:
                    NavigationStack {
                        YuvaThreadView(client: client, conversationId: nil)
                            .toolbar {
                                ToolbarItem(placement: .cancellationAction) {
                                    Button("Close", systemImage: "xmark") { self.screen = nil }
                                }
                            }
                    }
                case .feedback(let screenshot):
                    YuvaFeedbackView(client: client, screenshot: screenshot, screen: "example.home") { self.screen = nil }
                case .help(let article, let query):
                    YuvaHelpView(client: client, article: article, query: query)
                case .whatsNew(let entry):
                    YuvaWhatsNewView(client: client, entry: entry)
                case .roadmap(let idea):
                    YuvaRoadmapView(client: client, idea: idea) { asksToSignIn = true }
                        .alert("Sign in", isPresented: $asksToSignIn) {
                            Button("OK") { self.screen = nil }
                        } message: {
                            Text("Choose Identified and enter a host user id to vote and suggest.")
                        }
                }
            }
        }
        .yuvaUpdatePrompt(client)
        .task(id: client.map(ObjectIdentifier.init)) { await client?.unread.refresh() }
        .fullScreenCover(isPresented: $covered) {
            ContentUnavailableView {
                Label("Full-screen cover", systemImage: "rectangle.inset.filled")
            } actions: {
                Button("Close") { covered = false }.accessibilityIdentifier("example.cover.close")
            }
        }
        .onChange(of: identified) { old, new in
            replaceClient(signOut: old && !new)
        }
        .onChange(of: userId) { _, _ in
            replaceClient(signOut: false)
        }
        .onReceive(NotificationCenter.default.publisher(for: .exampleOpenConversation)) { note in
            openConversationId = note.object as? String
            screen = .conversations(nil)
        }
        .onAppear {
            enableShake()
            let defaults = UserDefaults.standard
            openConversationId = defaults.string(forKey: "YuvaThread")
            screen = Screen(launchArgument: defaults.string(forKey: "YuvaOpen"))
                ?? (openConversationId == nil ? nil : .conversations(nil))
        }
    }

    private func replaceClient(signOut: Bool) {
        let previous = client
        let pending = swap
        client = nil
        screen = nil
        Yuva.disableShakeToFeedback()
        swap = Task {
            await pending?.value
            if signOut, let old = client ?? previous { await old.signOut() }
            client = Self.makeClient(config: config, identified: identified, userId: userId)
            enableShake()
        }
    }

    private func enableShake() {
        guard let client else { return }
        Yuva.enableShakeToFeedback(client: client, screen: { ExampleRoute.name })
    }

    private static func makeClient(config: ExampleConfig, identified: Bool, userId user: String) -> YuvaClient {
        let tokenURL = config.identityTokenURL
        var provider: (@Sendable () async throws -> String?)?
        if identified, !user.isEmpty, let tokenURL {
            provider = { @Sendable () async throws -> String? in
                var url = tokenURL
                url.append(queryItems: [URLQueryItem(name: "sub", value: user)])
                let (data, _) = try await tokenSession.data(from: url)
                return String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }
        return YuvaClient(
            configuration: YuvaConfiguration(serverURL: config.serverURL, channelKey: config.channelKey, identityToken: provider))
    }
}

struct ScreenRow: View {
    let title: String
    let systemImage: String
    let tint: Color
    let unread: Int
    let opensScreen: Bool
    let action: () -> Void
    @Environment(\.dynamicTypeSize) private var textSize

    init(
        _ title: String, systemImage: String, tint: Color, unread: Int = 0, opensScreen: Bool = true,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.tint = tint
        self.unread = unread
        self.opensScreen = opensScreen
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Group {
                if textSize.isAccessibilitySize {
                    VStack(alignment: .leading) {
                        HStack {
                            SettingsIcon(systemImage: systemImage, tint: tint)
                            Spacer()
                            trailing
                        }
                        Text(title)
                    }
                } else {
                    HStack {
                        Label {
                            Text(title).foregroundStyle(.primary)
                        } icon: {
                            SettingsIcon(systemImage: systemImage, tint: tint)
                        }
                        Spacer()
                        trailing
                    }
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder private var trailing: some View {
        if unread > 0 {
            Text(unread, format: .number)
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(.white)
                .padding(.horizontal, 8)
                .padding(.vertical, 2)
                .background(.red, in: Capsule())
                .accessibilityLabel("\(unread) unread")
        }
        if opensScreen {
            Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
        }
    }
}

struct SettingsIcon: View {
    let systemImage: String
    let tint: Color

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 30, height: 30)
            .background(tint.gradient, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
    }
}

struct NotificationsSection: View {
    @State private var status: UNAuthorizationStatus?

    var body: some View {
        Section("Notifications") {
            if status == .notDetermined {
                ScreenRow("Turn on notifications", systemImage: "bell.badge.fill", tint: .red, opensScreen: false) {
                    Task { await ask() }
                }
                .accessibilityIdentifier("example.notifications")
            } else if let status {
                LabeledContent("Push", value: status == .denied ? "Off in Settings" : "On")
            }
        }
        .task { await load() }
    }

    private func ask() async {
        let granted = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
        if granted == true { UIApplication.shared.registerForRemoteNotifications() }
        await load()
    }

    private func load() async {
        status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }
}

struct NewsletterSection: View {
    let client: YuvaClient
    @State private var subscriptions: [YuvaSubscription] = []
    @State private var busy: Set<String> = []
    @State private var notice: String?

    var body: some View {
        Section {
            ForEach(subscriptions) { subscription in
                Toggle(isOn: binding(subscription)) {
                    VStack(alignment: .leading) {
                        Text(subscription.list.name)
                        if !subscription.list.description.isEmpty {
                            Text(subscription.list.description).font(.caption).foregroundStyle(.secondary)
                        }
                        if subscription.state == .pending {
                            Text("Waiting for the confirmation e-mail").font(.caption).foregroundStyle(.orange)
                        }
                    }
                }
                .disabled(busy.contains(subscription.id))
                .accessibilityIdentifier("example.newsletter.\(subscription.list.name)")
            }
            if subscriptions.isEmpty, notice == nil {
                Text("No public lists").foregroundStyle(.secondary)
            }
        } header: {
            Text("Newsletter")
        } footer: {
            if let notice { Text(notice) }
        }
        .task { await load() }
    }

    private func binding(_ subscription: YuvaSubscription) -> Binding<Bool> {
        Binding(
            get: { subscription.state == .subscribed || subscription.state == .pending },
            set: { on in Task { await toggle(subscription, on: on) } })
    }

    private func load() async {
        do {
            subscriptions = try await client.subscriptions()
        } catch {
            notice = error.localizedDescription
        }
    }

    private func toggle(_ subscription: YuvaSubscription, on: Bool) async {
        let list = subscription.list
        busy.insert(list.id)
        defer { busy.remove(list.id) }
        do {
            if on {
                let consent = list.description.isEmpty ? list.name : "\(list.name): \(list.description)"
                let state = try await client.subscribe(listId: list.id, consentText: consent)
                notice = state == .pending
                    ? "We sent a confirmation e-mail for \(list.name)."
                    : "Subscribed to \(list.name)."
            } else {
                try await client.unsubscribe(listId: list.id)
                notice = "Unsubscribed from \(list.name)."
            }
        } catch {
            notice = error.localizedDescription
        }
        if let fresh = try? await client.subscriptions() { subscriptions = fresh }
    }
}

@MainActor
func captureScreen() -> YuvaUpload? {
    guard let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
        .flatMap(\.windows).first(where: \.isKeyWindow)
    else { return nil }
    let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
        window.drawHierarchy(in: window.bounds, afterScreenUpdates: false)
    }
    return image.jpegData(compressionQuality: 0.8).map {
        YuvaUpload(filename: "screenshot.jpg", contentType: "image/jpeg", data: $0)
    }
}
