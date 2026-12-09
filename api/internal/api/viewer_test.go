package api

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"uuid"
)

// Inbox access takes the caller from viewerID(): a grant limited to inboxes is its own viewer, so a
// member id handed to an inbox_viewers read would show it every inbox of its member.
func TestNoRawMemberViewer(t *testing.T) {
	t.Parallel()
	viewerFields := []string{"AllInboxes", "ViewerID", "ViewerMemberID", "CreatorID"}
	storeFields := map[string][]string{}
	storeSet := token.NewFileSet()
	storePkgs, err := parser.ParseDir(storeSet, "../store", func(fi fs.FileInfo) bool { return strings.HasSuffix(fi.Name(), ".gen.go") }, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, pkg := range storePkgs {
		for _, f := range pkg.Files {
			ast.Inspect(f, func(n ast.Node) bool {
				ts, ok := n.(*ast.TypeSpec)
				if !ok {
					return true
				}
				if st, ok := ts.Type.(*ast.StructType); ok {
					for _, fl := range st.Fields.List {
						for _, nm := range fl.Names {
							if slices.Contains(viewerFields, nm.Name) {
								storeFields[ts.Name.Name] = append(storeFields[ts.Name.Name], nm.Name)
							}
						}
					}
				}
				return false
			})
		}
	}
	fset := token.NewFileSet()
	pkgs, err := parser.ParseDir(fset, ".", func(fi fs.FileInfo) bool { return !strings.HasSuffix(fi.Name(), "_test.go") }, 0)
	if err != nil {
		t.Fatal(err)
	}
	namesMember := func(e ast.Expr) bool {
		found := false
		ast.Inspect(e, func(n ast.Node) bool {
			if s, ok := n.(*ast.SelectorExpr); ok && (s.Sel.Name == "memberID" || s.Sel.Name == "memberRef") {
				found = true
			}
			return !found
		})
		return found
	}
	for _, pkg := range pkgs {
		for name, f := range pkg.Files {
			ast.Inspect(f, func(n ast.Node) bool {
				switch n := n.(type) {
				case *ast.CompositeLit:
					sel, ok := n.Type.(*ast.SelectorExpr)
					if !ok {
						return true
					}
					if x, ok := sel.X.(*ast.Ident); !ok || x.Name != "store" {
						return true
					}
					fields := map[string]ast.Expr{}
					for _, el := range n.Elts {
						if kv, ok := el.(*ast.KeyValueExpr); ok {
							if k, ok := kv.Key.(*ast.Ident); ok {
								fields[k.Name] = kv.Value
							}
						}
					}
					at := fset.Position(n.Pos())
					if v, ok := fields["ViewerID"]; ok && namesMember(v) {
						t.Errorf("%s:%d: %s takes a member id as ViewerID; use viewerID()", name, at.Line, sel.Sel.Name)
					}
					all := fields["AllInboxes"]
					if id, ok := all.(*ast.Ident); len(n.Elts) > 0 && !(ok && id.Name == "true") && !strings.HasPrefix(name, "client_") {
						for _, want := range storeFields[sel.Sel.Name] {
							if fields[want] == nil {
								t.Errorf("%s:%d: %s leaves %s out; a zero value there drops or widens the caller's inbox access", name, at.Line, sel.Sel.Name, want)
							}
						}
					}
					if c, ok := fields["CreatorID"].(*ast.CallExpr); ok {
						if f, ok := c.Fun.(*ast.SelectorExpr); !ok || f.Sel.Name != "sightCreator" {
							t.Errorf("%s:%d: %s widens what the caller sees by its rows; use sightCreator()", name, at.Line, sel.Sel.Name)
						}
					}
					if sel.Sel.Name == "MemberReadsInboxParams" && namesMember(fields["MemberID"]) {
						t.Errorf("%s:%d: the caller's inbox access goes through canSeeInbox, not MemberReadsInbox", name, at.Line)
					}
				case *ast.CallExpr:
					if id, ok := n.Fun.(*ast.Ident); ok && id.Name == "memberHasInbox" && len(n.Args) == 4 && namesMember(n.Args[3]) {
						t.Errorf("%s:%d: the caller's inbox access goes through canSeeInbox, not memberHasInbox", name, fset.Position(n.Pos()).Line)
					}
				}
				return true
			})
		}
	}

	memberAsViewer := regexp.MustCompile(`viewer_id\s*=\s*(@member_id|sqlc\.n?arg\(\s*member_id\s*\))`)
	files, err := filepath.Glob("../store/queries/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("no queries: %v", err)
	}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		for _, q := range strings.Split(string(b), "-- name: ")[1:] {
			if memberAsViewer.MatchString(q) {
				t.Errorf("%s: %s reads inbox_viewers with member_id; take a viewer_id", filepath.Base(f), strings.Fields(q)[0])
			}
		}
	}
}

func TestLimitedGrantIsItsOwnViewer(t *testing.T) {
	t.Parallel()
	member, grant := uuid.NewV7(), uuid.NewV7()
	for _, role := range []string{roleOwner, roleAdmin, roleAgent} {
		p := principal{memberID: member, grantID: grant, role: role, limited: true}
		if p.viewerID() != grant || p.seesAllInboxes() || *p.creator() != member || p.actorID() != member || *p.memberRef() != member {
			t.Fatalf("%s: viewer %v, all %v, creator %v, actor %v", role, p.viewerID(), p.seesAllInboxes(), *p.creator(), p.actorID())
		}
		if p.sightCreator() != nil {
			t.Fatalf("%s: a limited grant sees rows by its member's creations", role)
		}
		if requireManagerOrFullKey(p) == nil || seesAllTeamViews(p) || mayEditShared(p, nil) {
			t.Fatalf("%s: a limited grant passes a workspace-wide check", role)
		}
		full := principal{memberID: member, grantID: grant, role: role}
		if full.viewerID() != member || full.seesAllInboxes() != (role != roleAgent) {
			t.Fatalf("%s: unlimited grant viewer %v all %v", role, full.viewerID(), full.seesAllInboxes())
		}
	}
}
