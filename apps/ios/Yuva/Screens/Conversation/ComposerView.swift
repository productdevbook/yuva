import PhotosUI
import SwiftUI

struct ComposerView: View {
    @Bindable var composer: Composer

    @FocusState private var isFocused: Bool
    @State private var photos: [PhotosPickerItem] = []
    @State private var isPickingPhotos = false
    @State private var isPickingFiles = false
    @State private var isTakingPhoto = false
    @State private var isChoosingCanned = false
    @State private var isScheduling = false
    @State private var isAttaching = false
    @State private var refusal: RefusedChange?

    private var isNote: Bool { composer.reply.kind == .note }
    private var isOpen: Bool { isFocused || !composer.reply.isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !composer.suggestions.isEmpty { suggestions }
            VStack(alignment: .leading, spacing: 8) {
                attachments
                field
                if composer.hasSignature, isOpen { signature }
                if isOpen { controls }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background { if isNote { shape.fill(.yellow.opacity(0.18)) } }
            .glassEffect(.regular, in: shape)
        }
        .frame(maxWidth: 760)
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .animation(.snappy(duration: 0.2), value: isOpen)
        .animation(.snappy(duration: 0.2), value: isNote)
        .photosPicker(
            isPresented: $isPickingPhotos, selection: $photos, maxSelectionCount: max(1, Reply.mostFiles - composer.fileCount),
            matching: .any(of: [.images, .videos]), preferredItemEncoding: .compatible
        )
        .onChange(of: photos) { attachPhotos() }
        .fileImporter(isPresented: $isPickingFiles, allowedContentTypes: [.item], allowsMultipleSelection: true, onCompletion: attachFiles)
        .fullScreenCover(isPresented: $isTakingPhoto) {
            CameraView { image in
                attach { kind in
                    guard let data = await Self.jpeg(image) else { return }
                    try await composer.attach(data, name: "photo.jpg", type: .jpeg, to: kind)
                }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: $isChoosingCanned) { CannedReplyList(composer: composer) }
        .sheet(isPresented: $isScheduling) {
            TimePicker(title: "Send Later", confirm: "Schedule") { composer.send(at: $0) }
        }
        .refusalAlert($refusal)
        .task { await composer.load() }
    }

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 24, style: .continuous) }

    private var field: some View {
        TextField(isNote ? "Note for your team" : "Reply", text: $composer.reply.text, axis: .vertical)
            .lineLimit(1...8)
            .focused($isFocused)
            .frame(minHeight: 24)
            .accessibilityHint(isNote ? Text("Only your team sees notes.") : Text(verbatim: ""))
    }

    private var signature: some View {
        Button { composer.reply.isSigned.toggle() } label: {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Image(systemName: composer.reply.isSigned ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(composer.reply.isSigned ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
                (Text("Signature") + Text(verbatim: "  ") + Text(verbatim: composer.signature.split(whereSeparator: \.isNewline).joined(separator: " · ")))
                    .lineLimit(1)
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
            .frame(minHeight: 32)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(composer.reply.isSigned ? .isSelected : [])
    }

    // MARK: Controls

    private var controls: some View {
        HStack(spacing: 12) {
            insertMenu
            Picker("Write", selection: $composer.kind) {
                Text("Reply").tag(Reply.Kind.message)
                Text("Note").tag(Reply.Kind.note)
            }
            .pickerStyle(.segmented)
            .fixedSize()
            Spacer(minLength: 0)
            if isAttaching { ProgressView() }
            if !isNote { moreMenu }
            Button { send() } label: {
                Image(systemName: "arrow.up").font(.body.weight(.semibold)).frame(width: 24, height: 24)
            }
            .buttonStyle(.borderedProminent)
            .buttonBorderShape(.circle)
            .disabled(!canSend)
            .keyboardShortcut(.return, modifiers: .command)
            .accessibilityLabel(isNote ? Text("Add Note") : Text("Send"))
        }
        // One row of controls, as in the system's own bars, leaves the room to the text.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }

    private var canSend: Bool { !composer.reply.isEmpty && !isAttaching }

    private func send(closing: Bool = false) { composer.send(closing: closing) }

    private var moreMenu: some View {
        Menu {
            Button("Send and Close", systemImage: "checkmark.circle") { send(closing: true) }
            Button("Send Later…", systemImage: "clock") { isScheduling = true }
        } label: {
            Label("More Ways to Send", systemImage: "chevron.down.circle").labelStyle(.iconOnly).font(.title3).frame(width: 44, height: 44)
        }
        .tint(.secondary)
        .disabled(!canSend)
    }

    private var insertMenu: some View {
        Menu {
            Section {
                Button("Photo Library", systemImage: "photo.on.rectangle") { isPickingPhotos = true }
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button("Take Photo", systemImage: "camera") { isTakingPhoto = true }
                }
                Button("Choose File", systemImage: "folder") { isPickingFiles = true }
            }
            .disabled(!composer.canAttach)
            Button("Canned Reply", systemImage: "text.badge.plus") { isChoosingCanned = true }
            if isNote { Button("Mention", systemImage: "at") { startMention() } }
        } label: {
            Label("Insert", systemImage: "plus").labelStyle(.iconOnly).font(.title3.weight(.medium)).frame(width: 32, height: 44)
        }
        .tint(.primary)
    }

    private func startMention() {
        let text = composer.reply.text
        composer.reply.text += text.isEmpty || text.last?.isWhitespace == true ? "@" : " @"
        isFocused = true
    }

    private var suggestions: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(composer.suggestions) { person in
                Button { composer.mention(person) } label: {
                    Label { Text(verbatim: person.name).lineLimit(1) } icon: { Image(systemName: person.members.count > 1 ? "person.2" : "person") }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 14)
        .glassEffect(.regular, in: shape)
    }

    // MARK: Files

    @ViewBuilder private var attachments: some View {
        if composer.fileCount > 0 {
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(composer.reply.files) { file in chip(file.name, size: file.size) { composer.remove(file) } }
                    ForEach(composer.reply.savedFiles) { file in chip(file.filename) { composer.reply.savedFiles.removeAll { $0 == file } } }
                }
            }
            .scrollIndicators(.hidden)
        }
    }

    private func chip(_ name: String, size: Int? = nil, remove: @escaping () -> Void) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "paperclip").foregroundStyle(.tint)
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: name).lineLimit(1).truncationMode(.middle)
                if let size { Text(Int64(size), format: .byteCount(style: .file)).font(.caption).foregroundStyle(.secondary) }
            }
            Button("Remove \(name)", systemImage: "xmark.circle.fill", action: remove)
                .labelStyle(.iconOnly)
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .frame(width: 32, height: 44)
                .contentShape(.rect)
        }
        .font(.subheadline)
        .frame(maxWidth: 220)
        .padding(.leading, 12)
        .background(.quaternary, in: .rect(cornerRadius: 14, style: .continuous))
    }

    private func attachPhotos() {
        let picked = photos
        guard !picked.isEmpty else { return }
        photos = []
        attach { kind in
            for (index, photo) in picked.enumerated() {
                guard let file = try await photo.loadTransferable(type: PickedFile.self) else { continue }
                defer { file.delete() }
                let type = UTType(filenameExtension: file.url.pathExtension) ?? .jpeg
                let name = "\(type.conforms(to: .image) ? "photo" : "video")-\(index + 1).\(type.preferredFilenameExtension ?? "jpg")"
                try await composer.attach(contentsOf: file.url, name: name, type: type, to: kind)
            }
        }
    }

    private func attachFiles(_ result: Result<[URL], any Error>) {
        attach { kind in
            for url in try result.get() {
                let isOpen = url.startAccessingSecurityScopedResource()
                defer { if isOpen { url.stopAccessingSecurityScopedResource() } }
                let type = UTType(filenameExtension: url.pathExtension) ?? .data
                try await composer.attach(contentsOf: url, name: url.lastPathComponent, type: type, to: kind)
            }
        }
    }

    private func attach(_ work: @escaping @MainActor (Reply.Kind) async throws -> Void) {
        let kind = composer.kind
        isAttaching = true
        $refusal.run {
            defer { isAttaching = false }
            try await work(kind)
        }
    }

    @concurrent private static func jpeg(_ image: UIImage) async -> Data? { image.jpegData(compressionQuality: 0.85) }
}

/// A photo or video from the library, as a file and not in memory. The library removes its own when it was handed over.
struct PickedFile: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .image) { try PickedFile(copying: $0.file) }
        FileRepresentation(importedContentType: .movie) { try PickedFile(copying: $0.file) }
    }

    init(copying file: URL) throws {
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        url = folder.appending(path: file.lastPathComponent, directoryHint: .notDirectory)
        try FileManager.default.copyItem(at: file, to: url)
    }

    func delete() { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
}

private struct CannedReplyList: View {
    let composer: Composer
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""

    private var found: [CannedReply] { composer.cannedReplies.filter { $0.matches(search) } }

    var body: some View {
        NavigationStack {
            List(found) { canned in
                Button {
                    composer.insert(canned)
                    dismiss()
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: canned.title).font(.headline)
                        Text(verbatim: canned.body).font(.subheadline).foregroundStyle(.secondary).lineLimit(3)
                        if let files = canned.files, !files.isEmpty {
                            Label { Text(verbatim: files.map(\.filename).joined(separator: ", ")) } icon: { Image(systemName: "paperclip") }
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
            .listStyle(.plain)
            .overlay { placeholder }
            .searchable(text: $search, prompt: "Search Canned Replies")
            .navigationTitle("Canned Replies")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark", role: .close) { dismiss() } }
            }
            .task { await composer.loadCanned() }
        }
        .presentationDetents([.medium, .large])
    }

    @ViewBuilder private var placeholder: some View {
        if composer.cannedReplies.isEmpty {
            if let failure = composer.cannedFailure {
                FailureView(failure: failure) { await composer.loadCanned() }
            } else if composer.isLoadingCanned {
                ProgressView()
            } else {
                ContentUnavailableView(
                    "No Canned Replies", systemImage: "text.badge.plus", description: Text("They are written in the panel’s settings.")
                )
            }
        } else if found.isEmpty {
            ContentUnavailableView.search(text: search)
        }
    }
}

private struct CameraView: UIViewControllerRepresentable {
    let done: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let controller = UIImagePickerController()
        controller.sourceType = .camera
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {
        context.coordinator.finish = { image in
            if let image { done(image) }
            dismiss()
        }
    }

    @MainActor final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        var finish: (UIImage?) -> Void = { _ in }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            finish(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { finish(nil) }
    }
}
