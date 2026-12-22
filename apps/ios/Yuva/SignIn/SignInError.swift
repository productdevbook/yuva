import Foundation

enum SignInError: Error, Equatable {
    case notAnAddress
    case notSecure
    case unreachable(String)
    case notYuva(String)
    case appsNotAccepted
    case otherAddress(String)
    case denied
    case refused(String)
    case failed

    var message: String {
        switch self {
        case .notAnAddress:
            String(localized: "Enter an address such as support.example.com.")
        case .notSecure:
            String(localized: "Use an address that starts with https://.")
        case .unreachable(let name):
            String(localized: "Unable to reach \(name). Check the address and your connection.")
        case .notYuva(let name):
            String(localized: "\(name) is not a Yuva server.")
        case .appsNotAccepted:
            String(localized: "This server does not accept the Yuva app. Ask its administrator to update Yuva or to turn member apps on.")
        case .otherAddress(let address):
            String(localized: "Use the address \(address).")
        case .denied:
            String(localized: "The sign-in was denied on the server’s page.")
        case .refused(let detail):
            detail
        case .failed:
            String(localized: "The sign-in did not finish. Try again.")
        }
    }
}
