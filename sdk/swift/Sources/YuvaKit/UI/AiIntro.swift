import SwiftUI

extension YuvaMessageAuthor {
    var spokenName: String {
        let name = name ?? ""
        guard ai else { return name }
        return name.isEmpty ? L.t("ai.label") : "\(name) (\(L.t("ai.label")))"
    }
}

extension YuvaInboxAi {
    var privacyPage: URL? {
        guard let url = privacyUrl.flatMap(URL.init(string:)), ["http", "https"].contains(url.scheme?.lowercased()) else {
            return nil
        }
        return url
    }
}

struct AiLabel: View {
    var body: some View {
        Text(L.t("ai.label"))
            .font(.caption2.weight(.semibold))
            .foregroundStyle(.secondary)
            .padding(.horizontal, 5).padding(.vertical, 1)
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Color.secondary.opacity(0.5)))
            .fixedSize()
    }
}

struct AiIntro: View {
    let ai: YuvaInboxAi
    let choice: AiChoice?
    let choose: (AiChoice) -> Void

    var body: some View {
        if ai.askConsent {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: "sparkles").foregroundStyle(.tint).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 0) {
                        line.font(.callout.weight(.medium))
                        privacy
                    }
                }
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { choices }
                    VStack(spacing: 8) { choices }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 16).fill(.quaternary.opacity(0.5)))
            .padding(.horizontal)
            .padding(.vertical, 8)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("yuva.ai.consent")
        } else {
            VStack(spacing: 0) {
                line.font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                privacy
            }
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 24).padding(.vertical, 8)
        }
    }

    private var line: some View {
        Text(L.t("ai.line")).accessibilityIdentifier("yuva.ai.line")
    }

    @ViewBuilder
    private var privacy: some View {
        if let page = ai.privacyPage {
            Link(destination: page) {
                Text(L.t("ai.privacy")).font(.footnote).frame(minHeight: 32).contentShape(Rectangle())
            }
            .accessibilityIdentifier("yuva.ai.privacy")
        }
    }

    @ViewBuilder
    private var choices: some View {
        option(.agent, L.t("ai.ask"), symbol: "sparkles")
        option(.person, L.t("ai.person"), symbol: "person.fill")
    }

    private func option(_ value: AiChoice, _ title: String, symbol: String) -> some View {
        let selected = choice == value
        return Button {
            choose(value)
        } label: {
            Label(title, systemImage: selected ? "checkmark" : symbol)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(selected ? Color.accentColor : .primary)
                .frame(maxWidth: .infinity, minHeight: 30)
        }
        .buttonStyle(.bordered)
        .tint(selected ? .accentColor : .secondary)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier(value == .agent ? "yuva.ai.agent" : "yuva.ai.person")
    }
}
