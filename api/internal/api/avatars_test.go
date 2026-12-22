package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"testing"
)

func (c *client) putAvatar(data []byte) response {
	c.h.t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	hdr := textproto.MIMEHeader{}
	hdr.Set("Content-Disposition", `form-data; name="file"; filename="me.jpg"`)
	hdr.Set("Content-Type", "image/jpeg")
	pw, _ := w.CreatePart(hdr)
	_, _ = pw.Write(data)
	_ = w.Close()
	req, _ := http.NewRequest("PUT", c.h.url+"/v1/me/avatar", &buf)
	req.Header.Set("Content-Type", w.FormDataContentType())
	req.Header.Set("X-Forwarded-For", c.ip)
	if c.bearer != "" {
		req.Header.Set("Authorization", "Bearer "+c.bearer)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.h.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := response{status: res.StatusCode, raw: raw, header: res.Header}
	_ = json.Unmarshal(raw, &out.body)
	return out
}

// jpegWithExif is a 640×480 JPEG carrying an APP1 Exif segment with a GPS marker.
func jpegWithExif(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 640, 480))
	for y := range 480 {
		for x := range 640 {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 90, 255})
		}
	}
	var enc bytes.Buffer
	if err := jpeg.Encode(&enc, img, nil); err != nil {
		t.Fatal(err)
	}
	payload := append([]byte("Exif\x00\x00"), []byte("GPSLatitude 41.0082 GPSLongitude 28.9784")...)
	seg := []byte{0xff, 0xe1, byte((len(payload) + 2) >> 8), byte(len(payload) + 2)}
	b := enc.Bytes()
	out := append([]byte{}, b[:2]...)
	out = append(out, seg...)
	out = append(out, payload...)
	return append(out, b[2:]...)
}

func TestAvatar(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)

	if r := tm.agent.putAvatar([]byte("not an image at all")); r.status != http.StatusBadRequest || r.str("code") != "invalid_image" {
		t.Fatalf("bad image: %d %s", r.status, r.raw)
	}
	if r := tm.agent.putAvatar(make([]byte, 2<<20+1)); r.status != http.StatusRequestEntityTooLarge {
		t.Fatalf("over 2 MiB: %d %s", r.status, r.raw)
	}

	r := tm.agent.putAvatar(jpegWithExif(t))
	if r.status != http.StatusOK {
		t.Fatalf("upload: %d %s", r.status, r.raw)
	}
	person := r.body["person"].(map[string]any)
	url, _ := person["avatar_url"].(string)
	if want := fmt.Sprintf("/v1/people/%s/avatar?v=1", person["id"]); url != want {
		t.Fatalf("avatar_url %q, want %q", url, want)
	}

	got := tm.owner.expect(http.StatusOK, "GET", url, nil)
	if ct := got.header.Get("Content-Type"); ct != "image/png" {
		t.Fatalf("content type %q", ct)
	}
	if cc := got.header.Get("Cache-Control"); cc != "private, max-age=31536000, immutable" {
		t.Fatalf("cache control %q", cc)
	}
	if bytes.Contains(got.raw, []byte("Exif")) || bytes.Contains(got.raw, []byte("GPSLatitude")) {
		t.Fatal("the stored avatar keeps the upload's metadata")
	}
	pic, err := png.Decode(bytes.NewReader(got.raw))
	if err != nil {
		t.Fatal(err)
	}
	if b := pic.Bounds(); b.Dx() != 256 || b.Dy() != 256 {
		t.Fatalf("avatar is %v", b)
	}

	members := tm.owner.expect(http.StatusOK, "GET", "/v1/members", nil)
	found := false
	for _, m := range members.body["items"].([]any) {
		if m.(map[string]any)["id"] == tm.agentID {
			found = m.(map[string]any)["avatar_url"] == url
		}
	}
	if !found {
		t.Fatalf("member avatar_url: %s", members.raw)
	}

	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", url, nil)
	h.client().expect(http.StatusUnauthorized, "GET", url, nil)

	r = tm.agent.putAvatar(jpegWithExif(t))
	if r.status != http.StatusOK || r.body["person"].(map[string]any)["avatar_url"] == url {
		t.Fatalf("second upload: %d %s", r.status, r.raw)
	}
	if cc := tm.owner.expect(http.StatusOK, "GET", url, nil).header.Get("Cache-Control"); cc != "private, no-cache" {
		t.Fatalf("an old version is cached as immutable: %q", cc)
	}

	tm.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/avatar", nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", url, nil)
	if p := tm.agent.expect(http.StatusOK, "GET", "/v1/me", nil).body["person"].(map[string]any); p["avatar_url"] != nil {
		t.Fatalf("avatar_url after delete: %v", p)
	}
	tm.agent.expect(http.StatusNoContent, "DELETE", "/v1/me/avatar", nil)
}
