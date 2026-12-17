enum AnchorKind {
    case root, screen

    func scene<Scene>(now: Scene?, last: Scene?) -> Scene? {
        switch self {
        case .root: now ?? last
        case .screen: now
        }
    }
}

struct PromptAnchor<Scene: Hashable> {
    let scene: Scene?
    let active: Bool
    let state: YuvaUpdateState
}

enum UpdatePromptPlan {
    static func wanted<Scene: Hashable>(_ anchors: [PromptAnchor<Scene>], offering: Set<Scene>) -> [Int] {
        var order: [Scene] = []
        var chosen: [Scene: Int] = [:]
        for (index, anchor) in anchors.enumerated() {
            guard let scene = anchor.scene, anchor.state != .none else { continue }
            if let current = chosen[scene] {
                if anchor.state.isRequired && !anchors[current].state.isRequired { chosen[scene] = index }
            } else {
                order.append(scene)
                chosen[scene] = index
            }
        }
        let wanted = order.compactMap { chosen[$0] }
        let offers = wanted.filter { !anchors[$0].state.isRequired }
        let kept = offers.first { index in anchors[index].scene.map(offering.contains) ?? false }
            ?? offers.first { anchors[$0].active } ?? offers.first
        return wanted.filter { anchors[$0].state.isRequired || $0 == kept }
    }

    static func keeps(_ shown: YuvaUpdateState, presenting: Bool, wanted: YuvaUpdateState?) -> Bool {
        guard let wanted, wanted != .none, shown.isRequired == wanted.isRequired else { return false }
        return shown.isRequired || presenting
    }
}

@MainActor
final class ShownPrompt {
    private var updates: YuvaUpdates
    private(set) var state: YuvaUpdateState

    init(updates: YuvaUpdates, state: YuvaUpdateState) {
        self.updates = updates
        self.state = state
    }

    func show(_ state: YuvaUpdateState, of updates: YuvaUpdates) {
        self.state = state
        self.updates = updates
    }

    func later() {
        guard case .available(let update) = state else { return }
        updates.dismiss(update)
    }

    func open(with handler: (@MainActor (YuvaUpdate) -> Void)?) {
        let update: YuvaUpdate
        switch state {
        case .none: return
        case .required(let required): update = required
        case .available(let available):
            update = available
            updates.opened(available)
        }
        if let handler = handler ?? updates.onUpdate { handler(update) } else { updates.openStore() }
    }
}
