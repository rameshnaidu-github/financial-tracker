import SwiftUI
import WebKit

/// The live site, full screen. The site already draws around the notch and home indicator
/// (viewport-fit=cover with safe-area insets), so the web view runs edge to edge and leaves that
/// to it.
struct SiteView: View {
    @StateObject private var site = SiteModel()

    var body: some View {
        ZStack {
            WebViewHost(webView: site.webView)
            // The site takes a few seconds to draw its first frame; the mark says the app is
            // working rather than leaving an empty screen.
            if !site.hasLoaded && site.loadProblem == nil {
                VStack(spacing: 20) {
                    BrandMark().frame(width: 56, height: 56)
                    ProgressView()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color("LaunchBackground"))
                .transition(.opacity)
            }
            if let problem = site.loadProblem {
                OfflineView(problem: problem) { site.reload() }
            }
        }
        // The strip behind the status bar takes the page's own colour, which differs between
        // the signed-out pages, the app and dark mode.
        .background(Color(uiColor: site.pageColor ?? UIColor(named: "LaunchBackground")!).ignoresSafeArea())
        .animation(.easeOut(duration: 0.25), value: site.hasLoaded)
    }
}

/// Where the site lives, from Info.plist, so a test build can point at a preview deploy.
enum AppConfig {
    static let siteURL: URL = {
        let raw = Bundle.main.object(forInfoDictionaryKey: "SiteURL") as? String
        return URL(string: raw ?? "") ?? URL(string: "https://financial-tracker-lac-tau.vercel.app")!
    }()
}

@MainActor
final class SiteModel: NSObject, ObservableObject {
    @Published var loadProblem: String?
    @Published private(set) var hasLoaded = false
    @Published private(set) var pageColor: UIColor?
    private var pageColorObservation: NSKeyValueObservation?
    let webView: WKWebView
    /// Downloads in flight, and where each is being written.
    private var pendingDownloads: [ObjectIdentifier: URL] = [:]

    override init() {
        let config = WKWebViewConfiguration()
        // The default store keeps the sign-in cookie between launches, as Safari would.
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Appended to Safari's own, so the site sees an ordinary iPhone browser and can still
        // tell the app apart if it ever needs to.
        config.applicationNameForUserAgent = "FinancialTrackeriOS/1.0"
        // The site posts its upcoming bills here; see ReminderScheduler.
        config.userContentController.add(ReminderScheduler.shared, name: ReminderScheduler.handlerName)

        webView = WKWebView(frame: .zero, configuration: config)
        super.init()

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(named: "LaunchBackground")
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        webView.isInspectable = true
        #endif

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pulledToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        pageColorObservation = webView.observe(\.underPageBackgroundColor, options: [.new]) { [weak self] view, _ in
            let color = view.underPageBackgroundColor
            Task { @MainActor in self?.pageColor = color }
        }

        webView.load(URLRequest(url: AppConfig.siteURL))
        ReminderScheduler.shared.openPath = { [weak self] path in self?.open(path) }
    }

    /// A page of the site, as a tapped reminder asks for. Nothing off the site is ever loaded.
    func open(_ path: String) {
        guard path.hasPrefix("/"), !path.hasPrefix("//"),
              let url = URL(string: path, relativeTo: AppConfig.siteURL)?.absoluteURL,
              isSite(url) else { return }
        loadProblem = nil
        webView.load(URLRequest(url: url))
    }

    func reload() {
        loadProblem = nil
        if webView.url == nil {
            webView.load(URLRequest(url: AppConfig.siteURL))
        } else {
            webView.reload()
        }
    }

    @objc private func pulledToRefresh(_ control: UIRefreshControl) {
        reload()
        control.endRefreshing()
    }

    private func isSite(_ url: URL?) -> Bool {
        url?.host() == AppConfig.siteURL.host()
    }

    /// Exports and the import template, handed to the share sheet so they can go to Files,
    /// AirDrop or another app.
    private func share(_ file: URL) {
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let root = scene.keyWindow?.rootViewController else { return }
        var top = root
        while let presented = top.presentedViewController { top = presented }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = webView
        top.present(sheet, animated: true)
    }
}

extension SiteModel: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload { return .download }
        guard let url = action.request.url else { return .cancel }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" || isSite(url) { return .allow }
        // Anything off the site -- a bank's page, a help link, mail or a phone number -- opens
        // in the app made for it, never inside the tracker.
        await UIApplication.shared.open(url)
        return .cancel
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        if disposition.lowercased().hasPrefix("attachment") || !response.canShowMIMEType { return .download }
        return .allow
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadProblem = nil
        guard !hasLoaded else { return }
        // The document is in; give the page a moment to paint before the mark leaves.
        Task {
            try? await Task.sleep(for: .milliseconds(400))
            hasLoaded = true
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // A cancelled load is one we stopped ourselves (a download, a link sent to Safari).
        if code == NSURLErrorCancelled || code == 102 /* frame load interrupted */ { return }
        loadProblem = error.localizedDescription
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS reclaims a backgrounded web view's memory; a blank page on return is the result
        // unless it is loaded again.
        webView.reload()
    }
}

extension SiteModel: WKUIDelegate {
    /// A link meant for a new tab: the site's own pages stay here, the rest go to Safari.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if isSite(url) { webView.load(action.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    /// The site's own Speak screen may listen; nothing else may, and nothing gets the camera. iOS
    /// still asks once, for the app. Without this the web view would ask again on every recording.
    func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
                 initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        type == .microphone && origin.host == AppConfig.siteURL.host() ? .grant : .deny
    }
}

extension SiteModel: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("Exports", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        try? FileManager.default.removeItem(at: file)
        pendingDownloads[ObjectIdentifier(download)] = file
        return file
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = pendingDownloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        share(file)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        pendingDownloads.removeValue(forKey: ObjectIdentifier(download))
    }
}

/// A UIKit web view inside SwiftUI. It never changes after it is made; SiteModel owns it.
private struct WebViewHost: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// Shown when the site cannot be reached, in place of a blank page.
private struct OfflineView: View {
    let problem: String
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "wifi.slash")
                .font(.system(size: 28, weight: .regular))
                .foregroundStyle(.secondary)
            Text("Can't reach Financial Tracker")
                .font(.headline)
            Text(problem)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button("Try again", action: retry)
                .buttonStyle(.bordered)
                .tint(.primary)
                .padding(.top, 4)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color("LaunchBackground"))
    }
}
