import PhotosUI
import SwiftUI

struct ProfileView: View {
    @Bindable var settings: MemberSettings

    var body: some View {
        SettingsForm(source: settings.person, load: settings.loadPerson) { person in
            PhotoSection(settings: settings, person: person)
            NameSection(settings: settings, name: person.name)
            Section {
                NavigationLink {
                    ChoiceList(title: "Time Zone", choices: Self.zones, chosen: settings.person.value?.timeZone) { zone in
                        $settings.refusal.run { try await settings.setTimeZone(zone) }
                    }
                } label: {
                    LabeledContent("Time Zone") {
                        if let zone = person.timeZone { Text(verbatim: Self.city(zone)) } else { Text("Not Set") }
                    }
                }
            } footer: {
                Text("Your quiet hours follow this zone.")
            }
            Section {
                LabeledContent("Email", value: person.email)
            } footer: {
                Text("Your sign-in codes and notification e-mails go to this address. It cannot be changed.")
            }
        }
        .navigationTitle("Profile")
    }

    private static func city(_ zone: String) -> String { (zone.split(separator: "/").last.map { String($0) } ?? zone).replacing("_", with: " ") }

    private static let zones = TimeZone.knownTimeZoneIdentifiers.map { id in
        let zone = TimeZone(identifier: id)
        let detail = [zone?.localizedName(for: .generic, locale: .current), zone?.localizedName(for: .shortStandard, locale: .current)]
        return ChoiceList.Choice(id: id, title: city(id), detail: detail.compactMap(\.self).joined(separator: " · "))
    }
    .sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
}

private struct PhotoSection: View {
    @Bindable var settings: MemberSettings
    let person: Me.Person
    @State private var photo: PhotosPickerItem?
    @State private var isUploading = false

    var body: some View {
        Section {
            PersonPhoto(name: person.name, picture: person.avatarUrl == nil ? nil : settings.picture, size: 96)
                .overlay { if isUploading { ProgressView() } }
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
        }
        Section {
            PhotosPicker(selection: $photo, matching: .images) { Text("Choose Photo") }.disabled(isUploading)
            if person.avatarUrl != nil {
                Button("Remove Photo", role: .destructive) { $settings.refusal.run(settings.deletePicture) }.disabled(isUploading)
            }
        } footer: {
            Text("Your team sees your name and photo in all your workspaces. Customers see your name only.")
        }
        .onChange(of: photo) { if let photo { upload(photo) } }
    }

    private func upload(_ item: PhotosPickerItem) {
        isUploading = true
        photo = nil
        $settings.refusal.run {
            defer { isUploading = false }
            guard let data = try await item.loadTransferable(type: Data.self), let jpeg = await ProfilePicture.jpeg(from: data) else {
                throw Failure.refused(String(localized: "This photo cannot be read. Choose another one."))
            }
            try await settings.setPicture(jpeg)
        }
    }
}

private struct NameSection: View {
    @Bindable var settings: MemberSettings
    let name: String
    @State private var text: String
    @FocusState private var isFocused: Bool

    init(settings: MemberSettings, name: String) {
        self.settings = settings
        self.name = name
        _text = State(initialValue: name)
    }

    var body: some View {
        Section("Name") {
            TextField("Name", text: $text)
                .textContentType(.name)
                .submitLabel(.done)
                .focused($isFocused)
                .onSubmit(save)
                .onChange(of: isFocused) { if !isFocused { save() } }
                .onChange(of: name) { if !isFocused { text = name } }
                .onDisappear(perform: save)
        }
    }

    private func save() {
        let new = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !new.isEmpty, new != settings.person.value?.name else { return text = settings.person.value?.name ?? name }
        text = new
        $settings.refusal.run {
            // Leaving the field and the page can both ask for it.
            guard new != settings.person.value?.name else { return }
            do {
                try await settings.setName(new)
            } catch {
                text = settings.person.value?.name ?? name
                throw error
            }
        }
    }
}

struct PersonPhoto: View {
    let name: String
    let picture: Data?
    @ScaledMetric private var size: CGFloat

    init(name: String, picture: Data?, size: CGFloat) {
        self.name = name
        self.picture = picture
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
    }

    private var initials: String { name.split(separator: " ").prefix(2).compactMap(\.first).map { String($0) }.joined().uppercased() }

    var body: some View {
        Group {
            if let image = picture.flatMap(UIImage.init) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Circle().fill(.tint.quaternary).overlay {
                    Text(verbatim: initials).font(.system(size: size * 0.38, weight: .semibold, design: .rounded)).foregroundStyle(.tint)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .accessibilityHidden(true)
    }
}
