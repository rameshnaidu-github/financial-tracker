import SwiftUI

/// What shows instead of the figures: in the app switcher, and while the app waits for Face ID.
struct LockView: View {
    @ObservedObject var lock: AppLock
    /// False while the app is not in front, where the view is only a cover and a button would
    /// be a picture of a button.
    let showsUnlock: Bool

    var body: some View {
        ZStack {
            Color("LaunchBackground").ignoresSafeArea()
            VStack(spacing: 16) {
                BrandMark()
                    .frame(width: 64, height: 64)
                Text("Financial Tracker")
                    .font(.title3.weight(.medium))
                if showsUnlock && lock.isLocked {
                    Button {
                        lock.unlock()
                    } label: {
                        Label("Unlock", systemImage: "faceid")
                            .frame(minWidth: 160)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.primary)
                    .foregroundStyle(Color("LaunchBackground"))
                    .padding(.top, 8)
                    if let problem = lock.problem {
                        Text(problem)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 32)
                    }
                }
            }
        }
    }
}

/// The site's favicon, drawn natively: a rounded tile with the rupee strokes.
struct BrandMark: View {
    var body: some View {
        GeometryReader { geo in
            let s = geo.size.width / 28
            ZStack {
                RoundedRectangle(cornerRadius: 7 * s, style: .continuous)
                    .fill(Color.primary)
                Path { p in
                    p.move(to: CGPoint(x: 8.5 * s, y: 8 * s)); p.addLine(to: CGPoint(x: 19.5 * s, y: 8 * s))
                    p.move(to: CGPoint(x: 8.5 * s, y: 12 * s)); p.addLine(to: CGPoint(x: 19.5 * s, y: 12 * s))
                    p.move(to: CGPoint(x: 8.5 * s, y: 8 * s))
                    p.addCurve(to: CGPoint(x: 8.5 * s, y: 16 * s), control1: CGPoint(x: 16.5 * s, y: 8 * s), control2: CGPoint(x: 16.5 * s, y: 16 * s))
                    p.addLine(to: CGPoint(x: 16 * s, y: 22 * s))
                }
                .stroke(Color("LaunchBackground"), style: StrokeStyle(lineWidth: 1.9 * s, lineCap: .round, lineJoin: .round))
            }
        }
        .accessibilityHidden(true)
    }
}
