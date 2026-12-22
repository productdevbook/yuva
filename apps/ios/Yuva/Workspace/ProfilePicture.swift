import UIKit

/// A photo as the server takes it: a square JPEG, small enough at any quality.
enum ProfilePicture {
    static let side: CGFloat = 512

    @concurrent static func jpeg(from data: Data) async -> Data? {
        guard let image = UIImage(data: data), image.size.width > 0, image.size.height > 0 else { return nil }
        let scale = side / min(image.size.width, image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).jpegData(withCompressionQuality: 0.85) {
            UIColor.white.setFill()
            $0.fill(CGRect(x: 0, y: 0, width: side, height: side))
            image.draw(in: CGRect(origin: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2), size: size))
        }
    }
}
