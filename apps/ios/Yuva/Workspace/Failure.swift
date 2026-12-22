import Foundation

/// Why something could not be loaded or done, as a screen shows it.
enum Failure: Error, Equatable {
    case offline
    case notFound
    case refused(String?)

    init?(_ error: any Error) {
        switch error {
        case let failure as Failure: self = failure
        case is CancellationError: return nil
        case let error as URLError where error.code == .cancelled: return nil
        case is URLError: self = .offline
        case let error as APIError where error.status == 404: self = .notFound
        case APIError.problem(let problem): self = .refused(problem.detail)
        default: self = .refused(nil)
        }
    }
}
