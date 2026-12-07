import SwiftUI

/// The website, as an iPhone app: the live site in a web view, with what only an app can add
/// around it -- a Face ID lock, a cover over the figures in the app switcher, and the share sheet
/// for exports. Every screen comes from the site, so a change to the site needs no app update.
@main
struct FinancialTrackerApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var lock = AppLock()

    var body: some Scene {
        WindowGroup {
            ZStack {
                // Under the status bar the site would need its own top padding on every page, and
                // the signed-out pages have none; stopping below it is simpler and always right.
                // The bottom still runs to the edge, where the site pads for the home indicator.
                SiteView()
                    .ignoresSafeArea(edges: .bottom)

                // The app switcher takes its picture as the app goes inactive; balances should not
                // be in it. The lock screen covers the same ground once the app is back.
                if scenePhase != .active || lock.isLocked {
                    LockView(lock: lock, showsUnlock: scenePhase == .active)
                        .transition(.opacity)
                }
            }
            .animation(.easeOut(duration: 0.2), value: lock.isLocked)
            .onChange(of: scenePhase, initial: true) { _, phase in
                switch phase {
                case .background: lock.didEnterBackground()
                case .active: lock.didBecomeActive()
                default: break
                }
            }
        }
    }
}
