package api

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"uuid"

	"github.com/microcosm-cc/bluemonday"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	gmhtml "github.com/yuin/goldmark/renderer/html"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxMailFilesBytes    = 20 << 20
	maxMarkdownDepth     = 20
	attachmentLinkPrefix = "attachment:"
	inlineContentDomain  = "@inline"
	noBreakSpace         = "\u00a0"
)

var (
	errMailFilesTooLarge = problem(http.StatusRequestEntityTooLarge, "attachments_too_large", "the files are larger than 20 MiB together, the most one e-mail may carry; remove some")
	errFormatUnknown     = errValidation("format must be text or markdown")
	errFormatNotEmailed  = errValidation("format markdown goes only with an outgoing message that is e-mailed")
	errFormatWithHTML    = errValidation("a message in format markdown takes no html; the server renders it")
	errFormatWithDesign  = errValidation("a message in a design is plain text; leave out format markdown")
	errMarkdownDepth     = errValidation("lists and quotes can be nested at most 20 deep")
	errMarkdownTooLarge  = errValidation("the rendered body must be at most 256 KiB")

	// Without the paragraph transformer for link references, so one long address cannot be repeated by short links.
	mailMarkdown = goldmark.New(
		goldmark.WithParser(parser.NewParser(
			parser.WithBlockParsers(
				util.Prioritized(parser.NewListParser(), 300),
				util.Prioritized(parser.NewListItemParser(), 400),
				util.Prioritized(parser.NewBlockquoteParser(), 800),
				util.Prioritized(typedParagraphs{parser.NewParagraphParser()}, 1000),
			),
			parser.WithInlineParsers(
				util.Prioritized(lineCodeSpans{parser.NewCodeSpanParser()}, 100),
				util.Prioritized(parser.NewLinkParser(), 200),
				util.Prioritized(parser.NewAutoLinkParser(), 300),
				util.Prioritized(parser.NewEmphasisParser(), 500),
			),
		)),
		goldmark.WithExtensions(extension.Linkify),
		goldmark.WithRendererOptions(gmhtml.WithHardWraps(), gmhtml.WithWriter(typedWriter{gmhtml.DefaultWriter})),
	)

	// lineStart is the indentation of a line with its quote and list marks.
	lineStart = regexp.MustCompile(`(?m)^(?:[ \t]*(?:>|[-+*]|[0-9]{1,9}[.)]))*[ \t]*`)

	mailMarkdownHTML = func() *bluemonday.Policy {
		p := bluemonday.NewPolicy()
		p.AllowElements("p", "br", "strong", "em", "ul", "ol", "li", "blockquote", "code")
		p.AllowAttrs("start").Matching(bluemonday.Integer).OnElements("ol")
		p.AllowAttrs("value").Matching(bluemonday.Integer).OnElements("li")
		p.AllowAttrs("title").OnElements("a", "img")
		p.AllowAttrs("href").OnElements("a")
		p.AllowAttrs("src").Matching(regexp.MustCompile(`^cid:[0-9a-f-]{36}` + inlineContentDomain + `$`)).OnElements("img")
		p.AllowAttrs("alt").OnElements("img")
		p.AllowStyles("max-width").MatchingEnum("100%").OnElements("img")
		p.AllowURLSchemes("http", "https", "mailto", "tel", "cid")
		p.RequireParseableURLs(true)
		p.AddTargetBlankToFullyQualifiedLinks(true)
		return p
	}()
)

// typedParagraphs takes lines of any indentation, which goldmark leaves to its code block parser and,
// without one, stops reading at.
type typedParagraphs struct{ parser.BlockParser }

func (typedParagraphs) CanAcceptIndentedLine() bool { return true }

func (typedParagraphs) Close(node ast.Node, reader text.Reader, _ parser.Context) {
	lines := node.Lines()
	last := lines.Len() - 1
	line := lines.At(last)
	lines.Set(last, line.TrimRightSpace(reader.Source()))
}

// lineCodeSpans keeps backticks that close on another line, a code fence for one, as typed.
type lineCodeSpans struct{ parser.InlineParser }

func (p lineCodeSpans) Parse(parent ast.Node, block text.Reader, pc parser.Context) ast.Node {
	line, segment := block.PeekLine()
	opener := backticks(line)
	for rest := line[opener:]; len(rest) > 0; {
		if n := backticks(rest); n == opener {
			return p.InlineParser.Parse(parent, block, pc)
		} else {
			rest = rest[max(n, 1):]
		}
	}
	block.Advance(opener)
	return ast.NewTextSegment(segment.WithStop(segment.Start + opener))
}

func backticks(b []byte) int { return len(b) - len(bytes.TrimLeft(b, "`")) }

// typedWriter leaves character references as typed.
type typedWriter struct{ gmhtml.Writer }

func (w typedWriter) Write(b util.BufWriter, source []byte) {
	w.RawWrite(b, util.UnescapePunctuations(source))
}

// expandTabs turns the tabs a line starts with into the spaces they stand for: goldmark finds an
// address behind part of a tab one byte off.
func expandTabs(start string) string {
	var b strings.Builder
	for _, c := range []byte(start) {
		if c != '\t' {
			b.WriteByte(c)
			continue
		}
		b.WriteString(strings.Repeat(" ", 4-b.Len()%4))
	}
	return b.String()
}

type mailFile struct {
	id                    uuid.UUID
	filename, contentType string
}

func (f mailFile) contentID() string { return f.id.String() + inlineContentDomain }

func (f mailFile) picture() bool {
	return strings.HasPrefix(f.contentType, "image/") && f.contentType != "image/svg+xml"
}

// renderedMarkdown is a Markdown body as the two parts of a mail; inline[i] tells that the text shows files[i].
type renderedMarkdown struct {
	html, text string
	inline     []bool
}

func markdownDepth(line string) int {
	depth := 0
	for {
		line = strings.TrimLeft(line, " \t")
		if rest, ok := strings.CutPrefix(line, ">"); ok {
			depth, line = depth+1, rest
			continue
		}
		rest := strings.TrimLeft(line, "0123456789")
		if rest == line || !strings.HasPrefix(rest, ".") && !strings.HasPrefix(rest, ")") {
			rest = line
		}
		if len(rest) < 2 || !strings.ContainsRune("-+*.)", rune(rest[0])) || rest[1] != ' ' && rest[1] != '\t' {
			return depth
		}
		depth, line = depth+1, rest[1:]
	}
}

func renderMailMarkdown(body string, files []mailFile) (renderedMarkdown, error) {
	out := renderedMarkdown{inline: make([]bool, len(files))}
	for line := range strings.Lines(body) {
		if markdownDepth(line) > maxMarkdownDepth {
			return out, errMarkdownDepth
		}
	}
	src := []byte(lineStart.ReplaceAllStringFunc(strings.ReplaceAll(body, "\r\n", "\n"), expandTabs))
	doc := mailMarkdown.Parser().Parse(text.NewReader(src))
	keepTyped(doc, src)
	var imgs []*ast.Image
	var links []*ast.Link
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if img, ok := n.(*ast.Image); ok && entering {
			imgs = append(imgs, img)
		}
		if link, ok := n.(*ast.Link); ok && entering {
			links = append(links, link)
		}
		return ast.WalkContinue, nil
	})
	for _, img := range imgs {
		ref, ok := strings.CutPrefix(string(img.Destination), attachmentLinkPrefix)
		switch {
		case !ok && linkable(img.Destination):
			if insideLink(img) && len(img.Title) > 0 {
				img.AppendChild(img, typedString(typedTitle(img.Title)))
			}
			imageAsLink(img)
			continue
		case !ok:
			asTyped(img, "![", img.Destination, img.Title)
			continue
		}
		n, err := strconv.Atoi(ref)
		if err != nil || n < 0 || n >= len(files) || !files[n].picture() {
			return out, errValidation(fmt.Sprintf("body: %s%s names no picture of the message; the index counts its files from 0", attachmentLinkPrefix, ref))
		}
		out.inline[n] = true
		img.Destination = []byte("cid:" + files[n].contentID())
		img.SetAttributeString("style", []byte("max-width: 100%"))
		alt := strings.ReplaceAll(markdownInline(img, src), "\n", " ")
		if alt == "" {
			alt = files[n].filename
		}
		img.RemoveChildren(img)
		img.AppendChild(img, typedString(alt))
	}
	for _, link := range links {
		if !linkable(link.Destination) {
			asTyped(link, "[", link.Destination, link.Title)
		} else if !link.HasChildren() {
			link.AppendChild(link, typedString(string(link.Destination)))
		}
	}
	var buf bytes.Buffer
	if err := mailMarkdown.Renderer().Render(&buf, src, doc); err != nil {
		return out, err
	}
	if h := strings.TrimSpace(mailMarkdownHTML.Sanitize(buf.String())); h != "" {
		out.html = `<div dir="auto">` + h + `</div>`
	}
	if len(out.html) > maxMessageHTMLBytes {
		return out, errMarkdownTooLarge
	}
	out.text = strings.TrimRight(strings.Trim(markdownBlocks(doc, src, "\n\n"), "\n"), " \t\n")
	if len([]rune(out.text)) > maxMessageBodyRunes {
		return out, errValidation("body must be at most 65536 characters, with its links written out")
	}
	return out, nil
}

func typedString(v string) *ast.String {
	s := ast.NewString([]byte(v))
	s.SetRaw(true)
	return s
}

// linkable reports whether a mail may link to dest; the sanitizer would drop any other target.
func linkable(dest []byte) bool {
	u, err := url.Parse(string(dest))
	if err != nil {
		return false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
		return u.Host != ""
	case "mailto", "tel":
		return true
	}
	return false
}

// asTyped puts back the marks of a link or picture that cannot be one.
func asTyped(n ast.Node, opening string, dest, title []byte) {
	parent := n.Parent()
	parent.InsertBefore(parent, n, typedString(opening))
	for c := n.FirstChild(); c != nil; {
		next := c.NextSibling()
		parent.InsertBefore(parent, n, c)
		c = next
	}
	closing := "](" + string(dest)
	if len(title) > 0 {
		closing += ` "` + string(title) + `"`
	}
	parent.InsertBefore(parent, n, typedString(closing+")"))
	parent.RemoveChild(parent, n)
}

// keepTyped makes what Markdown would drop part of the tree: the spaces a line starts with, as no-break
// spaces, and the number of a list item that does not follow from the one before.
func keepTyped(doc ast.Node, src []byte) {
	starts := map[int]bool{}
	var texts []*ast.Text
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch t := n.(type) {
		case *ast.Paragraph, *ast.TextBlock:
			for _, l := range t.Lines().Sliced(0, t.Lines().Len()) {
				starts[l.Start] = true
			}
		case *ast.Text:
			texts = append(texts, t)
		case *ast.List:
			if t.IsOrdered() {
				numberItems(t, src)
			}
		}
		return ast.WalkContinue, nil
	})
	for _, t := range texts {
		if !starts[t.Segment.Start] {
			continue
		}
		if width, _ := util.IndentWidth(t.Segment.Value(src), 0); width > 0 {
			t.Parent().InsertBefore(t.Parent(), t, typedString(strings.Repeat(noBreakSpace, width)))
			t.Segment = t.Segment.TrimLeftSpace(src)
			if t.Segment.IsEmpty() {
				starts[t.Segment.Stop] = true
			}
		}
	}
}

// numberItems gives a list item the number it was typed with, unless it repeats the one before, the
// way to let Markdown count.
func numberItems(l *ast.List, src []byte) {
	shown, before := l.Start, l.Start
	for n := l.FirstChild().NextSibling(); n != nil; n = n.NextSibling() {
		digits := src[n.Pos():]
		digits = digits[:len(digits)-len(bytes.TrimLeft(digits, "0123456789"))]
		typed, err := strconv.Atoi(string(digits))
		shown++
		if err == nil && typed != before && typed != shown {
			shown = typed
			n.SetAttributeString("value", []byte(strconv.Itoa(shown)))
		}
		if err == nil {
			before = typed
		}
	}
}

func markdownBlocks(parent ast.Node, src []byte, sep string) string {
	var parts []string
	for n := parent.FirstChild(); n != nil; n = n.NextSibling() {
		switch b := n.(type) {
		case *ast.Blockquote:
			lines := strings.Split(markdownBlocks(b, src, "\n\n"), "\n")
			for i, l := range lines {
				lines[i] = strings.TrimRight("> "+l, " ")
			}
			parts = append(parts, strings.Join(lines, "\n"))
		case *ast.List:
			parts = append(parts, markdownList(b, src))
		default:
			parts = append(parts, strings.Trim(markdownInline(n, src), "\n"))
		}
	}
	return strings.Join(parts, sep)
}

func markdownList(l *ast.List, src []byte) string {
	sep := "\n"
	if !l.IsTight {
		sep = "\n\n"
	}
	var items []string
	for n, i := l.FirstChild(), l.Start; n != nil; n, i = n.NextSibling(), i+1 {
		marker := "- "
		if l.IsOrdered() {
			if v, ok := n.AttributeString("value"); ok {
				i, _ = strconv.Atoi(string(v.([]byte)))
			}
			marker = strconv.Itoa(i) + string(l.Marker) + " "
		}
		item := markdownBlocks(n, src, sep)
		items = append(items, marker+strings.ReplaceAll(item, "\n", "\n"+strings.Repeat(" ", len(marker))))
	}
	return strings.Join(items, sep)
}

func markdownInline(parent ast.Node, src []byte) string {
	var b strings.Builder
	for n := parent.FirstChild(); n != nil; n = n.NextSibling() {
		switch t := n.(type) {
		case *ast.Text:
			v := t.Segment.Value(src)
			if _, code := parent.(*ast.CodeSpan); code {
				b.Write(bytes.ReplaceAll(v, []byte("\n"), []byte(" ")))
				continue
			}
			b.Write(util.UnescapePunctuations(v))
			if t.SoftLineBreak() || t.HardLineBreak() {
				b.WriteByte('\n')
			}
		case *ast.String:
			b.WriteString(strings.ReplaceAll(string(t.Value), noBreakSpace, " "))
		case *ast.AutoLink:
			b.Write(t.Label(src))
		case *ast.Image:
			b.WriteString("[" + markdownInline(t, src) + typedTitle(t.Title) + "]")
		case *ast.Link:
			label, href := markdownInline(t, src), string(t.Destination)
			b.WriteString(label + typedTitle(t.Title))
			if href != "" && strings.TrimPrefix(href, "mailto:") != label && strings.TrimRight(href, "/") != strings.TrimRight(label, "/") {
				if label != "" {
					b.WriteByte(' ')
				}
				b.WriteString("<" + href + ">")
			}
		default:
			b.WriteString(markdownInline(n, src))
		}
	}
	return b.String()
}

func typedTitle(title []byte) string {
	if len(title) == 0 {
		return ""
	}
	return ` "` + string(util.UnescapePunctuations(title)) + `"`
}

func messageFormat(v string) (string, error) {
	switch v {
	case "":
		return string(oas.MessageFormatText), nil
	case string(oas.MessageFormatText), string(oas.MessageFormatMarkdown):
		return v, nil
	}
	return "", errFormatUnknown
}

func isMarkdown(format string) bool { return format == string(oas.MessageFormatMarkdown) }

// render makes the HTML of a Markdown message and marks the pictures its text shows. The body of a
// message that goes now becomes the plain text; a draft keeps the Markdown.
func (in *messageInput) render() error {
	if !isMarkdown(in.format) {
		return nil
	}
	files := make([]mailFile, len(in.files))
	for i, f := range in.files {
		files[i] = mailFile{id: f.id, filename: f.filename, contentType: f.contentType}
	}
	r, err := renderMailMarkdown(in.body, files)
	if err != nil {
		return err
	}
	if r.html != "" {
		in.html = &r.html
	}
	for i, f := range in.files {
		if r.inline[i] {
			id := files[i].contentID()
			f.contentID = &id
		}
	}
	if in.draft {
		return nil
	}
	in.body = r.text
	if in.body == "" && len(in.files) == 0 && len(in.articles) == 0 {
		return errValidation("body is required unless files or articles are attached")
	}
	return nil
}

// renderDraft renders a stored Markdown draft and gives the pictures its text shows, and only those,
// a content id. text is the body it goes out with, the help cards' lines included.
func renderDraft(ctx context.Context, q *store.Queries, ws, id uuid.UUID, body string, cards []oas.MessageCard, atts []store.Attachment) (htmlPart *string, text string, err error) {
	files := make([]mailFile, len(atts))
	for i, a := range atts {
		files[i] = mailFile{id: a.ID, filename: a.Filename, contentType: a.ContentType}
	}
	written := withoutHelpCards(body, cards)
	r, err := renderMailMarkdown(written, files)
	if err != nil {
		return nil, "", err
	}
	if err := setInline(ctx, q, ws, id, atts, func(i int) *string {
		if !r.inline[i] {
			return nil
		}
		return new(files[i].contentID())
	}); err != nil {
		return nil, "", err
	}
	if r.html != "" {
		htmlPart = &r.html
	}
	if written != body {
		r.text = withHelpCards(r.text, cards)
	}
	return htmlPart, r.text, nil
}

func setInline(ctx context.Context, q *store.Queries, ws, id uuid.UUID, atts []store.Attachment, contentID func(int) *string) error {
	for i := range atts {
		want := contentID(i)
		if atts[i].Inline == (want != nil) {
			continue
		}
		if err := q.SetAttachmentInline(ctx, store.SetAttachmentInlineParams{
			WorkspaceID: ws, MessageID: id, ID: atts[i].ID, ContentID: want, Inline: want != nil,
		}); err != nil {
			return err
		}
		atts[i].Inline, atts[i].ContentID = want != nil, want
	}
	return nil
}

func mailFilesFit(sizes ...int64) error {
	var total int64
	for _, n := range sizes {
		if total += n; total > maxMailFilesBytes {
			return errMailFilesTooLarge
		}
	}
	return nil
}

func attachmentSizes(atts []store.Attachment) []int64 {
	out := make([]int64, len(atts))
	for i, a := range atts {
		out[i] = a.SizeBytes
	}
	return out
}

func (in *messageInput) fileSizes() []int64 {
	out := make([]int64, len(in.files))
	for i, f := range in.files {
		out[i] = f.size
	}
	return out
}

// checkMailFiles refuses a draft whose files are too large together for the e-mail it becomes.
func checkMailFiles(ctx context.Context, q *store.Queries, c store.Conversation, id uuid.UUID) error {
	emailed, err := isEmailConversation(ctx, q, c)
	if err != nil || !emailed {
		return err
	}
	atts, err := q.ListAttachmentsOfMessage(ctx, store.ListAttachmentsOfMessageParams{WorkspaceID: c.WorkspaceID, MessageID: id})
	if err != nil {
		return err
	}
	return mailFilesFit(attachmentSizes(atts)...)
}

// markdownGoes turns the body of a Markdown draft that is sent now into the plain text it goes out with.
func markdownGoes(ctx context.Context, q *store.Queries, c store.Conversation, m store.GetMessageRow) error {
	if !isMarkdown(m.Format) {
		return nil
	}
	emailed, err := isEmailConversation(ctx, q, c)
	if err != nil {
		return err
	}
	if !emailed {
		return errFormatNotEmailed
	}
	atts, err := q.ListAttachmentsOfMessage(ctx, store.ListAttachmentsOfMessageParams{WorkspaceID: c.WorkspaceID, MessageID: m.ID})
	if err != nil {
		return err
	}
	htmlPart, body, err := renderDraft(ctx, q, c.WorkspaceID, m.ID, m.Body, helpCardsOf(m.HelpCards), atts)
	if err != nil {
		return err
	}
	_, err = q.UpdateDraft(ctx, store.UpdateDraftParams{WorkspaceID: c.WorkspaceID, ID: m.ID, Body: body, Html: htmlPart, Format: m.Format})
	return err
}
