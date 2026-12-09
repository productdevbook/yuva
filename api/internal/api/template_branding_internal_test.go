package api

import (
	"reflect"
	"testing"

	"github.com/productdevbook/yuva/api/internal/mail/design"
)

func TestTemplateBrandingWithoutLogoBlock(t *testing.T) {
	d := design.Document{Blocks: []design.Block{{ID: "hero", Type: "image", Asset: "hero.jpg", Alt: "A harbour"}}}
	want := design.Document{Blocks: []design.Block{{ID: "hero", Type: "image", Asset: "hero.jpg", Alt: "A harbour"}}}
	templateBranding{logo: "0193b7a8-3c2e-7000-8000-000000000001", logoAlt: "Acme"}.apply(&d)
	if !reflect.DeepEqual(d, want) {
		t.Fatalf("a document without a logo block changed: %+v", d)
	}
}
