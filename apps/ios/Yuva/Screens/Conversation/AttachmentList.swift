import ImageIO
import QuickLook
import SwiftUI

struct AttachmentList: View {
    let attachments: [Attachment]
    let message: Message
    let timeline: Timeline
    let alignment: HorizontalAlignment

    var body: some View {
        if !attachments.isEmpty {
            VStack(alignment: alignment, spacing: 6) {
                ForEach(attachments) { AttachmentView(attachment: $0, message: message, timeline: timeline) }
            }
        }
    }
}

private struct AttachmentView: View {
    let attachment: Attachment
    let message: Message
    let timeline: Timeline

    @State private var picture: UIImage?
    @State private var isLoading = false
    @State private var preview: URL?
    @State private var shared: SharedFile?
    @State private var refusal: RefusedChange?

    private struct SharedFile: Identifiable {
        let url: URL
        var id: URL { url }
    }

    private static let largestPicture = 10 << 20

    var body: some View {
        Button(action: open) {
            if let picture {
                Image(uiImage: picture)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: 260, maxHeight: 260)
                    .clipShape(.rect(cornerRadius: 16, style: .continuous))
                    .accessibilityLabel(Text(verbatim: attachment.filename))
            } else {
                chip
            }
        }
        .buttonStyle(.plain)
        .disabled(isLoading)
        .task {
            guard attachment.isPicture, attachment.size <= Self.largestPicture, picture == nil else { return }
            guard let data = try? await timeline.workspace.data(for: .attachment(attachment.id)) else { return }
            picture = await Self.thumbnail(data)
        }
        .quickLookPreview($preview)
        .sheet(item: $shared) { ShareSheet(url: $0.url).presentationDetents([.medium, .large]) }
        .refusalAlert($refusal)
    }

    private var chip: some View {
        HStack(spacing: 10) {
            ZStack {
                if isLoading { ProgressView() } else { Image(systemName: symbol).font(.title3).foregroundStyle(.tint) }
            }
            .frame(width: 28)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: attachment.filename).font(.subheadline.weight(.medium)).lineLimit(2).truncationMode(.middle)
                Text(Int64(attachment.size), format: .byteCount(style: .file)).font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .frame(minHeight: 44)
        .background(Color(.secondarySystemBackground), in: .rect(cornerRadius: 14, style: .continuous))
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    private var symbol: String {
        switch attachment.contentType.split(separator: "/").first {
        case "image": "photo"
        case "audio": "waveform"
        case "video": "film"
        default: attachment.contentType == "application/pdf" ? "doc.richtext" : "doc"
        }
    }

    private func open() {
        isLoading = true
        $refusal.run {
            defer { isLoading = false }
            let url = try await timeline.file(attachment, of: message)
            // A page or a drawing can load or run something when it is shown, so the member decides where it goes.
            if attachment.opensInApp { preview = url } else { shared = SharedFile(url: url) }
        }
    }

    @concurrent private static func thumbnail(_ data: Data) async -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 780,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0, scale: 3, orientation: .up) }
    }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
