import Foundation

/// Which of Apple's two push services the token of this installation is for.
enum PushEnvironment: String, Sendable {
    case production, sandbox

    static var current: PushEnvironment {
        #if targetEnvironment(simulator)
        .sandbox
        #else
        PushEnvironment(profile: Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision").flatMap { try? Data(contentsOf: $0) })
        #endif
    }

    /// Reads the profile the app was signed with. The App Store and TestFlight install without one.
    init(profile: Data?) {
        let text = profile.map { String(decoding: $0, as: UTF8.self) } ?? ""
        let entry = text.range(of: "<key>aps-environment</key>").flatMap { text[$0.upperBound...].split(separator: "</string>", maxSplits: 1).first }
        self = entry?.contains("development") == true ? .sandbox : .production
    }
}
