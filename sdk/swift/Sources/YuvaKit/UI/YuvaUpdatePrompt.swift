import SwiftUI

extension View {
    public func yuvaUpdatePrompt(
        _ client: YuvaClient?, onUpdate: (@MainActor (YuvaUpdate) -> Void)? = nil
    ) -> some View {
        updatePrompt(client, from: .root, onUpdate: onUpdate)
    }

    func updatePrompt(
        _ client: YuvaClient?, from kind: AnchorKind, onUpdate: (@MainActor (YuvaUpdate) -> Void)? = nil
    ) -> some View {
        #if os(iOS)
        background {
            if let client {
                UpdateAnchor(kind: kind, updates: client.updates, onUpdate: onUpdate)
                    .frame(width: 0, height: 0)
                    .accessibilityHidden(true)
            }
        }
        #else
        self
        #endif
    }
}

#if os(iOS)
import UIKit

private struct UpdateAnchor: UIViewRepresentable {
    let kind: AnchorKind
    let updates: YuvaUpdates
    let onUpdate: (@MainActor (YuvaUpdate) -> Void)?

    func makeUIView(context: Context) -> UpdateAnchorView { UpdateAnchorView(kind: kind) }

    func updateUIView(_ view: UpdateAnchorView, context: Context) {
        view.configure(
            updates: updates, onUpdate: onUpdate, style: context.environment.colorScheme == .dark ? .dark : .light)
    }

    static func dismantleUIView(_ view: UpdateAnchorView, coordinator: ()) {
        UpdatePresenter.shared.remove(view)
    }
}

final class UpdateAnchorView: UIView {
    private let kind: AnchorKind
    private weak var lastScene: UIWindowScene?
    private(set) var updates: YuvaUpdates?
    private(set) var onUpdate: (@MainActor (YuvaUpdate) -> Void)?
    private(set) var style: UIUserInterfaceStyle = .unspecified

    var scene: UIWindowScene? {
        let scene = kind.scene(now: window?.windowScene, last: lastScene)
        return scene?.activationState == .unattached ? nil : scene
    }

    init(kind: AnchorKind) {
        self.kind = kind
        super.init(frame: .zero)
        tintAdjustmentMode = .normal
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    func configure(
        updates: YuvaUpdates, onUpdate: (@MainActor (YuvaUpdate) -> Void)?, style: UIUserInterfaceStyle
    ) {
        let replaced = self.updates !== updates
        self.updates = updates
        self.onUpdate = onUpdate
        self.style = style
        UpdatePresenter.shared.setNeedsRefresh()
        if replaced { check() }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard let current = window?.windowScene else { return UpdatePresenter.shared.setNeedsRefresh() }
        lastScene = current
        UpdatePresenter.shared.add(self)
        check()
    }

    func check() {
        guard let updates, scene != nil else { return }
        Task { await updates.check() }
    }
}

@MainActor
final class UpdatePresenter {
    static let shared = UpdatePresenter()

    private struct Anchor {
        weak var view: UpdateAnchorView?
    }

    private final class Shown {
        let window: UpdateWindow
        let prompt: ShownPrompt
        weak var previous: UIWindow?

        init(window: UpdateWindow, prompt: ShownPrompt, previous: UIWindow?) {
            self.window = window
            self.prompt = prompt
            self.previous = previous
        }
    }

    private var anchors: [Anchor] = []
    private var shown: [Shown] = []
    private var scheduled = false

    private init() {
        NotificationCenter.default.addObserver(
            forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
        ) { _ in
            MainActor.assumeIsolated { UpdatePresenter.shared.enteredForeground() }
        }
        NotificationCenter.default.addObserver(
            forName: UIScene.didActivateNotification, object: nil, queue: .main
        ) { _ in
            MainActor.assumeIsolated { UpdatePresenter.shared.setNeedsRefresh() }
        }
    }

    private var views: [UpdateAnchorView] { anchors.compactMap(\.view) }

    private func enteredForeground() {
        for view in views { view.check() }
    }

    func add(_ view: UpdateAnchorView) {
        if !anchors.contains(where: { $0.view === view }) { anchors.append(Anchor(view: view)) }
        setNeedsRefresh()
    }

    func remove(_ view: UpdateAnchorView) {
        anchors.removeAll { $0.view === view }
        setNeedsRefresh()
    }

    func setNeedsRefresh() {
        guard !scheduled else { return }
        scheduled = true
        Task {
            scheduled = false
            refresh()
        }
    }

    private func refresh() {
        anchors.removeAll { $0.view == nil }
        let views = views
        let offering = shown.filter { !$0.prompt.state.isRequired }.compactMap(\.window.windowScene)
        let wanted = UpdatePromptPlan.wanted(
            views.map { view in
                PromptAnchor(
                    scene: view.scene, active: view.scene?.activationState == .foregroundActive,
                    state: view.updates?.prompt ?? .none)
            }, offering: Set(offering)
        ).map { views[$0] }
        for item in shown {
            let view = wanted.first { $0.scene === item.window.windowScene }
            if !UpdatePromptPlan.keeps(
                item.prompt.state, presenting: item.window.isPresenting, wanted: view?.updates?.prompt)
            {
                close(item)
            }
        }
        for view in wanted {
            guard let scene = view.scene, let updates = view.updates else { continue }
            if let current = shown.first(where: { $0.window.windowScene === scene }) {
                refresh(current, from: view, updates: updates)
            } else if scene.activationState != .background {
                show(updates, from: view, in: scene)
            }
        }
    }

    private func show(_ updates: YuvaUpdates, from view: UpdateAnchorView, in scene: UIWindowScene) {
        let previous = scene.keyWindow
        let host = Self.fullScreenController(in: view.window ?? previous)
        let window = UpdateWindow(windowScene: scene)
        window.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.alert.rawValue - 1)
        window.overrideUserInterfaceStyle = view.style
        // UIWindow.tintColor is nil on a window nobody tinted, although it is declared non-optional.
        window.tintColor = view.tintColor as UIColor?
        let item = Shown(
            window: window, prompt: ShownPrompt(updates: updates, state: updates.prompt), previous: previous)
        shown.append(item)
        previous?.endEditing(true)
        switch item.prompt.state {
        case .none:
            close(item)
        case .available(let update):
            let root = OfferController()
            root.host = host
            window.rootViewController = root
            window.makeKeyAndVisible()
            root.present(alert(update, for: item), animated: true)
            if !window.isPresenting { close(item) }
        case .required(let update):
            let root = RequiredUpdateController(rootView: requiredView(update, for: item))
            root.host = host
            root.view.accessibilityViewIsModal = true
            window.rootViewController = root
            window.alpha = 0
            window.makeKeyAndVisible()
            UIView.animate(withDuration: 0.25) { window.alpha = 1 }
        }
    }

    private static func fullScreenController(in window: UIWindow?) -> UIViewController? {
        var controller = window?.rootViewController
        while let cover = controller?.presentedViewController, cover.modalPresentationStyle == .fullScreen {
            controller = cover
        }
        return controller
    }

    private func refresh(_ item: Shown, from view: UpdateAnchorView, updates: YuvaUpdates) {
        item.window.overrideUserInterfaceStyle = view.style
        let root = item.window.rootViewController
        let alert = root?.presentedViewController as? UIAlertController
        if alert?.isBeingDismissed == true { return }
        let state = updates.prompt
        item.prompt.show(state, of: updates)
        switch state {
        case .none:
            break
        case .available(let update):
            alert?.message = Self.availableText(update)
        case .required(let update):
            (root as? RequiredUpdateController)?.rootView = requiredView(update, for: item)
        }
    }

    private func close(_ item: Shown) {
        guard shown.contains(where: { $0 === item }) else { return }
        shown.removeAll { $0 === item }
        let window = item.window
        if window.isKeyWindow { item.previous?.makeKey() }
        window.isUserInteractionEnabled = false
        UIView.animate(withDuration: 0.25) {
            window.alpha = 0
        } completion: { _ in
            window.isHidden = true
            window.rootViewController = nil
            window.windowScene = nil
        }
    }

    private static func availableText(_ update: YuvaUpdate) -> String {
        update.message ?? L.t("update.available.message")
    }

    private func alert(_ update: YuvaUpdate, for item: Shown) -> UIAlertController {
        let alert = UIAlertController(
            title: L.t("update.available.title"), message: Self.availableText(update), preferredStyle: .alert)
        alert.addAction(
            UIAlertAction(title: L.t("update.later"), style: .cancel) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.finish(item)
                    item.prompt.later()
                }
            })
        let action = UIAlertAction(title: L.t("update.action"), style: .default) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.finish(item)
                item.prompt.open(with: self?.handler)
            }
        }
        alert.addAction(action)
        alert.preferredAction = action
        return alert
    }

    private func finish(_ item: Shown) {
        close(item)
        setNeedsRefresh()
    }

    private func requiredView(_ update: YuvaUpdate, for item: Shown) -> RequiredUpdateView {
        RequiredUpdateView(update: update, tint: (item.window.tintColor as UIColor?).map { Color(uiColor: $0) }) { [weak self, weak item] in
            item?.prompt.open(with: self?.handler)
        }
    }

    private var handler: (@MainActor (YuvaUpdate) -> Void)? {
        let handling = views.filter { $0.onUpdate != nil }
        return (handling.first { $0.scene != nil } ?? handling.first)?.onUpdate
    }
}

private final class UpdateWindow: UIWindow {
    var isPresenting: Bool { rootViewController?.presentedViewController != nil }

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if rootViewController is OfferController, !isPresenting { return nil }
        return super.hitTest(point, with: event)
    }
}

private final class OfferController: UIViewController {
    weak var host: UIViewController?

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        host?.supportedInterfaceOrientations ?? super.supportedInterfaceOrientations
    }
}

private final class RequiredUpdateController: UIHostingController<RequiredUpdateView> {
    weak var host: UIViewController?

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        host?.supportedInterfaceOrientations ?? super.supportedInterfaceOrientations
    }
}

private struct RequiredUpdateView: View {
    let update: YuvaUpdate
    let tint: Color?
    let onUpdate: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            message
            Button(action: onUpdate) {
                Text(L.t("update.action")).font(.headline).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .frame(maxWidth: 480)
            .padding(.horizontal, 24).padding(.vertical, 16)
            .accessibilityIdentifier("yuva.update.action")
        }
        .background(Color(uiColor: .systemBackground).ignoresSafeArea())
        .tint(tint)
    }

    private var message: some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(spacing: 16) {
                    Image(systemName: "arrow.down.app.fill")
                        .font(.system(size: 72))
                        .symbolRenderingMode(.hierarchical)
                        .foregroundStyle(tint ?? .accentColor)
                        .padding(.bottom, 8)
                        .accessibilityHidden(true)
                    Text(L.t("update.required.title"))
                        .font(.title.bold())
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityIdentifier("yuva.update.required")
                    Text(update.message ?? L.t("update.required.message"))
                        .font(.body)
                        .foregroundStyle(.secondary)
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: 480)
                .padding(.horizontal, 32).padding(.vertical, 24)
                .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
    }
}
#endif
