package images

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"

	"golang.org/x/image/webp"
)

const (
	AvatarMaxBytes = 2 << 20
	AvatarSize     = 256
	LogoSize       = 512
	avatarMaxSide  = 4096
)

// Avatar turns a PNG, JPEG or WebP upload into a square PNG of AvatarSize pixels cut from its
// centre, without the upload's metadata.
func Avatar(b []byte) ([]byte, error) { return square(b, AvatarSize) }

// Logo is Avatar at LogoSize pixels.
func Logo(b []byte) ([]byte, error) { return square(b, LogoSize) }

func square(b []byte, size int) ([]byte, error) {
	ct := Sniff(b)
	if ct == "" || ct == "image/gif" {
		return nil, ErrType
	}
	cfg, err := decodeConfig(ct, b)
	if err != nil || cfg.Width < 1 || cfg.Height < 1 {
		return nil, ErrType
	}
	if cfg.Width > avatarMaxSide || cfg.Height > avatarMaxSide {
		return nil, ErrTooLarge
	}
	cost := cfg.Width * cfg.Height
	if ct == "image/jpeg" {
		cost *= 2
	}
	budget.acquire(cost)
	defer budget.release(cost)
	var img image.Image
	switch ct {
	case "image/png":
		img, err = png.Decode(bytes.NewReader(b))
	case "image/jpeg":
		img, err = jpeg.Decode(bytes.NewReader(b))
		if err == nil {
			img = orient(img, jpegOrientation(b))
		}
	default:
		img, err = webp.Decode(bytes.NewReader(b))
	}
	if err != nil {
		return nil, ErrType
	}
	bounds := img.Bounds()
	side := min(bounds.Dx(), bounds.Dy())
	x0 := bounds.Min.X + (bounds.Dx()-side)/2
	y0 := bounds.Min.Y + (bounds.Dy()-side)/2
	crop, ok := img.(interface {
		SubImage(image.Rectangle) image.Image
	})
	if !ok {
		return nil, ErrType
	}
	dst := image.NewNRGBA(image.Rect(0, 0, size, size))
	scale(dst, crop.SubImage(image.Rect(x0, y0, x0+side, y0+side)))
	var buf bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestCompression}).Encode(&buf, dst); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
