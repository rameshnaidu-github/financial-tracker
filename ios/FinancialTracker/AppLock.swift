import Foundation
import LocalAuthentication

/// Face ID (or the passcode) before the figures show. Switched in the iPhone's own Settings app,
/// under Financial Tracker, so the site does not need a setting that only means something here.
@MainActor
final class AppLock: ObservableObject {
    static let settingKey = "require_face_id"
    /// Back within this long and the app is still open: answering a message mid-entry should not
    /// cost a Face ID scan every time.
    static let grace: TimeInterval = 30

    @Published private(set) var isLocked: Bool
    @Published private(set) var problem: String?
    private var isAuthenticating = false
    private var backgroundedAt: Date?

    init() {
        UserDefaults.standard.register(defaults: [Self.settingKey: true])
        isLocked = Self.lockIsOn
    }

    /// On only when switched on and the phone can check someone: with no passcode set there is
    /// nothing to unlock with, and a lock that cannot open would shut the person out.
    static var lockIsOn: Bool {
        UserDefaults.standard.bool(forKey: settingKey)
            && LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
    }

    func didEnterBackground() {
        // A Face ID sheet also takes the app out of active; only a real trip away counts.
        guard !isAuthenticating else { return }
        backgroundedAt = Date()
    }

    func didBecomeActive() {
        if let away = backgroundedAt, Date().timeIntervalSince(away) > Self.grace, Self.lockIsOn {
            isLocked = true
        }
        backgroundedAt = nil
        if !Self.lockIsOn { isLocked = false }
        if isLocked { unlock() }
    }

    func unlock() {
        guard isLocked, !isAuthenticating else { return }
        isAuthenticating = true
        problem = nil
        let context = LAContext()
        context.localizedFallbackTitle = "Use passcode"
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Unlock your Financial Tracker") { success, error in
            Task { @MainActor in
                self.isAuthenticating = false
                if success {
                    self.isLocked = false
                } else if let error = error as? LAError, error.code != .userCancel, error.code != .appCancel, error.code != .systemCancel {
                    self.problem = error.localizedDescription
                }
            }
        }
    }
}
