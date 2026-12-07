import UIKit
import UserNotifications
import WebKit

/// Lock-screen reminders for the bills and dates the site's bell watches.
///
/// The site works out what is coming and when (src/phone-reminders.ts) and hands the list over
/// whenever its data loads. Each list replaces the last, so a bill paid on the website stops
/// reminding the next time the app is opened, and signing out -- an empty list -- stops them all.
/// Booked on the phone itself, so they need no server and no paid developer account.
@MainActor
final class ReminderScheduler: NSObject, WKScriptMessageHandler {
    static let shared = ReminderScheduler()
    static let handlerName = "reminders"

    /// Ours, as opposed to anything else the app might ever book.
    private static let prefix = "ft-reminder-"
    /// Days before the due date to remind, and the hour of the day.
    private static let leadDays = [3, 0]
    private static let hour = 9
    /// iOS keeps at most 64 pending per app; this leaves room and keeps the soonest.
    private static let limit = 60

    /// Opens a page of the site; set by the web view once it exists.
    var openPath: ((String) -> Void)? {
        didSet { if let path = waitingPath, let openPath { waitingPath = nil; openPath(path) } }
    }
    /// A tapped reminder that arrived before the web view did, as on a cold start.
    private var waitingPath: String?

    private struct Item: Decodable {
        let id: String
        let what: String
        let dueDate: String
        let path: String
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only the site itself, in its own top frame, may book reminders.
        guard message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == AppConfig.siteURL.host(),
              let text = message.body as? String,
              let items = try? JSONDecoder().decode([Item].self, from: Data(text.utf8)) else { return }
        Task { await schedule(items) }
    }

    private func schedule(_ items: [Item]) async {
        let center = UNUserNotificationCenter.current()
        let ours = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(Self.prefix) }
        center.removePendingNotificationRequests(withIdentifiers: ours)
        guard !items.isEmpty else { return }

        // Asked the first time there is something to remind about, which is when the question
        // makes sense to the person reading it.
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined:
            guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        case .authorized, .provisional, .ephemeral:
            break
        default:
            return
        }

        let now = Date()
        var requests: [(Date, UNNotificationRequest)] = []
        for item in items {
            guard let due = Self.date(item.dueDate) else { continue }
            for lead in Self.leadDays {
                guard let day = Calendar.current.date(byAdding: .day, value: -lead, to: due),
                      let fire = Calendar.current.date(bySettingHour: Self.hour, minute: 0, second: 0, of: day),
                      fire > now else { continue }
                let content = UNMutableNotificationContent()
                content.title = item.what
                content.body = lead == 0
                    ? "Due today."
                    : "Due in \(lead) days, on \(due.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated)))."
                content.sound = .default
                content.threadIdentifier = item.id
                content.userInfo = ["path": item.path]
                let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
                let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                requests.append((fire, UNNotificationRequest(identifier: "\(Self.prefix)\(item.id)-\(lead)", content: content, trigger: trigger)))
            }
        }
        for (_, request) in requests.sorted(by: { $0.0 < $1.0 }).prefix(Self.limit) {
            try? await center.add(request)
        }
    }

    /// "2026-12-10" as midnight of that day where the phone is.
    private static func date(_ iso: String) -> Date? {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }

    fileprivate func open(_ path: String) {
        if let openPath { openPath(path) } else { waitingPath = path }
    }
}

extension ReminderScheduler: UNUserNotificationCenterDelegate {
    /// A tapped reminder opens the page it is about.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard let path = response.notification.request.content.userInfo["path"] as? String else { return }
        await MainActor.run { self.open(path) }
    }

    /// Shown even with the app open: a reminder for today is still worth the banner.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}

/// Hands notification taps to the scheduler from the moment the app starts, so one that
/// launches the app is not lost.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = ReminderScheduler.shared
        return true
    }
}
