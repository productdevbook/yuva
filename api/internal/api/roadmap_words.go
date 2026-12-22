package api

import (
	"strconv"
	"strings"
)

type roadmapWords struct {
	Roadmap, Ideas, Planned, InProgress, Shipped, Closed            string
	VoteOne, VoteMany, CommentOne, CommentMany                      string
	PlannedOn, InProgressOn, ShippedOn, ClosedOn, SuggestedOn       string
	AllShipped, RecentShipped, Vote, Suggest, Empty, Gone, Skip     string
	Home, History, Comments, NoComments, Stage, Votes, Reader, Back string
}

var roadmapLanguages = map[string]roadmapWords{
	"en": {
		Roadmap: "Roadmap", Ideas: "Ideas", Planned: "Planned", InProgress: "In progress", Shipped: "Shipped", Closed: "Closed",
		VoteOne: "1 vote", VoteMany: "%d votes", CommentOne: "1 comment", CommentMany: "%d comments",
		PlannedOn: "Planned on", InProgressOn: "In progress since", ShippedOn: "Shipped on", ClosedOn: "Closed on", SuggestedOn: "Suggested on",
		AllShipped: "All shipped", RecentShipped: "Shipped in the last 90 days", Vote: "Vote", Suggest: "Suggest an idea",
		Empty: "Nothing here yet.", Gone: "There is no roadmap here.", Skip: "Skip to content", Home: "Roadmap", History: "History",
		Comments: "Comments", NoComments: "No comments yet.", Stage: "Stage", Votes: "Votes", Reader: "A reader", Back: "Back to the roadmap",
	},
	"tr": {
		Roadmap: "Yol haritası", Ideas: "Fikirler", Planned: "Planlandı", InProgress: "Geliştiriliyor", Shipped: "Yayınlandı", Closed: "Kapatıldı",
		VoteOne: "1 oy", VoteMany: "%d oy", CommentOne: "1 yorum", CommentMany: "%d yorum",
		PlannedOn: "Planlanma tarihi", InProgressOn: "Geliştirme başlangıcı", ShippedOn: "Yayın tarihi", ClosedOn: "Kapanış tarihi", SuggestedOn: "Önerilme tarihi",
		AllShipped: "Tüm yayınlananlar", RecentShipped: "Son 90 günde yayınlananlar", Vote: "Oy ver", Suggest: "Fikir öner",
		Empty: "Henüz bir şey yok.", Gone: "Burada bir yol haritası yok.", Skip: "İçeriğe geç", Home: "Yol haritası", History: "Geçmiş",
		Comments: "Yorumlar", NoComments: "Henüz yorum yok.", Stage: "Aşama", Votes: "Oylar", Reader: "Bir okuyucu", Back: "Yol haritasına dön",
	},
	"de": {
		Roadmap: "Roadmap", Ideas: "Ideen", Planned: "Geplant", InProgress: "In Arbeit", Shipped: "Ausgeliefert", Closed: "Geschlossen",
		VoteOne: "1 Stimme", VoteMany: "%d Stimmen", CommentOne: "1 Kommentar", CommentMany: "%d Kommentare",
		PlannedOn: "Geplant am", InProgressOn: "In Arbeit seit", ShippedOn: "Ausgeliefert am", ClosedOn: "Geschlossen am", SuggestedOn: "Vorgeschlagen am",
		AllShipped: "Alles Ausgelieferte", RecentShipped: "In den letzten 90 Tagen ausgeliefert", Vote: "Abstimmen", Suggest: "Idee vorschlagen",
		Empty: "Noch nichts hier.", Gone: "Hier gibt es keine Roadmap.", Skip: "Zum Inhalt springen", Home: "Roadmap", History: "Verlauf",
		Comments: "Kommentare", NoComments: "Noch keine Kommentare.", Stage: "Stand", Votes: "Stimmen", Reader: "Jemand aus der Leserschaft", Back: "Zurück zur Roadmap",
	},
	"ar": {
		Roadmap: "خارطة الطريق", Ideas: "الأفكار", Planned: "مخطط له", InProgress: "قيد التنفيذ", Shipped: "تم الإطلاق", Closed: "مغلق",
		VoteOne: "صوت واحد", VoteMany: "الأصوات: %d", CommentOne: "تعليق واحد", CommentMany: "التعليقات: %d",
		PlannedOn: "خُطط له في", InProgressOn: "قيد التنفيذ منذ", ShippedOn: "أُطلق في", ClosedOn: "أُغلق في", SuggestedOn: "اقتُرح في",
		AllShipped: "كل ما تم إطلاقه", RecentShipped: "أُطلق خلال آخر 90 يومًا", Vote: "تصويت", Suggest: "اقترح فكرة",
		Empty: "لا شيء هنا بعد.", Gone: "لا توجد خارطة طريق هنا.", Skip: "انتقل إلى المحتوى", Home: "خارطة الطريق", History: "السجل",
		Comments: "التعليقات", NoComments: "لا توجد تعليقات بعد.", Stage: "المرحلة", Votes: "الأصوات", Reader: "قارئ", Back: "العودة إلى خارطة الطريق",
	},
	"bn": {
		Roadmap: "রোডম্যাপ", Ideas: "ধারণা", Planned: "পরিকল্পিত", InProgress: "চলছে", Shipped: "প্রকাশিত", Closed: "বন্ধ",
		VoteOne: "১টি ভোট", VoteMany: "%dটি ভোট", CommentOne: "১টি মন্তব্য", CommentMany: "%dটি মন্তব্য",
		PlannedOn: "পরিকল্পনার তারিখ", InProgressOn: "কাজ শুরু", ShippedOn: "প্রকাশের তারিখ", ClosedOn: "বন্ধের তারিখ", SuggestedOn: "প্রস্তাবের তারিখ",
		AllShipped: "প্রকাশিত সবকিছু", RecentShipped: "গত ৯০ দিনে প্রকাশিত", Vote: "ভোট দিন", Suggest: "একটি ধারণা প্রস্তাব করুন",
		Empty: "এখানে এখনও কিছু নেই।", Gone: "এখানে কোনো রোডম্যাপ নেই।", Skip: "মূল বিষয়বস্তুতে যান", Home: "রোডম্যাপ", History: "ইতিহাস",
		Comments: "মন্তব্য", NoComments: "এখনও কোনো মন্তব্য নেই।", Stage: "পর্যায়", Votes: "ভোট", Reader: "পাঠক", Back: "রোডম্যাপে ফিরে যান",
	},
	"ca": {
		Roadmap: "Full de ruta", Ideas: "Idees", Planned: "Planificat", InProgress: "En curs", Shipped: "Publicat", Closed: "Tancat",
		VoteOne: "1 vot", VoteMany: "%d vots", CommentOne: "1 comentari", CommentMany: "%d comentaris",
		PlannedOn: "Planificat el", InProgressOn: "En curs des del", ShippedOn: "Publicat el", ClosedOn: "Tancat el", SuggestedOn: "Proposat el",
		AllShipped: "Tot el que s'ha publicat", RecentShipped: "Publicat en els últims 90 dies", Vote: "Vota", Suggest: "Proposa una idea",
		Empty: "Encara no hi ha res aquí.", Gone: "Aquí no hi ha cap full de ruta.", Skip: "Ves al contingut", Home: "Full de ruta", History: "Historial",
		Comments: "Comentaris", NoComments: "Encara no hi ha comentaris.", Stage: "Fase", Votes: "Vots", Reader: "Lector", Back: "Torna al full de ruta",
	},
	"cs": {
		Roadmap: "Plán vývoje", Ideas: "Nápady", Planned: "Plánováno", InProgress: "Probíhá", Shipped: "Vydáno", Closed: "Uzavřeno",
		VoteOne: "1 hlas", VoteMany: "Hlasy: %d", CommentOne: "1 komentář", CommentMany: "Komentáře: %d",
		PlannedOn: "Naplánováno", InProgressOn: "Probíhá od", ShippedOn: "Vydáno", ClosedOn: "Uzavřeno", SuggestedOn: "Navrženo",
		AllShipped: "Vše vydané", RecentShipped: "Vydáno za posledních 90 dní", Vote: "Hlasovat", Suggest: "Navrhnout nápad",
		Empty: "Zatím tu nic není.", Gone: "Žádný plán vývoje tu není.", Skip: "Přejít na obsah", Home: "Plán vývoje", History: "Historie",
		Comments: "Komentáře", NoComments: "Zatím žádné komentáře.", Stage: "Fáze", Votes: "Hlasy", Reader: "Čtenář", Back: "Zpět na plán vývoje",
	},
	"da": {
		Roadmap: "Køreplan", Ideas: "Idéer", Planned: "Planlagt", InProgress: "I gang", Shipped: "Udgivet", Closed: "Lukket",
		VoteOne: "1 stemme", VoteMany: "%d stemmer", CommentOne: "1 kommentar", CommentMany: "%d kommentarer",
		PlannedOn: "Planlagt den", InProgressOn: "I gang siden", ShippedOn: "Udgivet den", ClosedOn: "Lukket den", SuggestedOn: "Foreslået den",
		AllShipped: "Alt udgivet", RecentShipped: "Udgivet inden for de seneste 90 dage", Vote: "Stem", Suggest: "Foreslå en idé",
		Empty: "Der er intet her endnu.", Gone: "Der er ingen køreplan her.", Skip: "Gå til indhold", Home: "Køreplan", History: "Historik",
		Comments: "Kommentarer", NoComments: "Ingen kommentarer endnu.", Stage: "Fase", Votes: "Stemmer", Reader: "Læser", Back: "Tilbage til køreplanen",
	},
	"el": {
		Roadmap: "Οδικός χάρτης", Ideas: "Ιδέες", Planned: "Προγραμματισμένο", InProgress: "Σε εξέλιξη", Shipped: "Κυκλοφόρησε", Closed: "Έκλεισε",
		VoteOne: "1 ψήφος", VoteMany: "%d ψήφοι", CommentOne: "1 σχόλιο", CommentMany: "%d σχόλια",
		PlannedOn: "Προγραμματίστηκε στις", InProgressOn: "Σε εξέλιξη από", ShippedOn: "Κυκλοφόρησε στις", ClosedOn: "Έκλεισε στις", SuggestedOn: "Προτάθηκε στις",
		AllShipped: "Όλα όσα κυκλοφόρησαν", RecentShipped: "Κυκλοφόρησαν τις τελευταίες 90 ημέρες", Vote: "Ψηφίστε", Suggest: "Προτείνετε μια ιδέα",
		Empty: "Δεν υπάρχει τίποτα εδώ ακόμη.", Gone: "Δεν υπάρχει οδικός χάρτης εδώ.", Skip: "Μετάβαση στο περιεχόμενο", Home: "Οδικός χάρτης", History: "Ιστορικό",
		Comments: "Σχόλια", NoComments: "Δεν υπάρχουν ακόμη σχόλια.", Stage: "Στάδιο", Votes: "Ψήφοι", Reader: "Αναγνώστης", Back: "Πίσω στον οδικό χάρτη",
	},
	"es": {
		Roadmap: "Hoja de ruta", Ideas: "Ideas", Planned: "Planificado", InProgress: "En curso", Shipped: "Publicado", Closed: "Cerrado",
		VoteOne: "1 voto", VoteMany: "%d votos", CommentOne: "1 comentario", CommentMany: "%d comentarios",
		PlannedOn: "Planificado el", InProgressOn: "En curso desde el", ShippedOn: "Publicado el", ClosedOn: "Cerrado el", SuggestedOn: "Sugerido el",
		AllShipped: "Todo lo publicado", RecentShipped: "Publicado en los últimos 90 días", Vote: "Votar", Suggest: "Sugerir una idea",
		Empty: "Todavía no hay nada aquí.", Gone: "Aquí no hay ninguna hoja de ruta.", Skip: "Ir al contenido", Home: "Hoja de ruta", History: "Historial",
		Comments: "Comentarios", NoComments: "Todavía no hay comentarios.", Stage: "Fase", Votes: "Votos", Reader: "Lector", Back: "Volver a la hoja de ruta",
	},
	"es-MX": {
		Roadmap: "Hoja de ruta", Ideas: "Ideas", Planned: "Planificado", InProgress: "En curso", Shipped: "Publicado", Closed: "Cerrado",
		VoteOne: "1 voto", VoteMany: "%d votos", CommentOne: "1 comentario", CommentMany: "%d comentarios",
		PlannedOn: "Planificado el", InProgressOn: "En curso desde el", ShippedOn: "Publicado el", ClosedOn: "Cerrado el", SuggestedOn: "Sugerido el",
		AllShipped: "Todo lo publicado", RecentShipped: "Publicado en los últimos 90 días", Vote: "Votar", Suggest: "Sugerir una idea",
		Empty: "Todavía no hay nada aquí.", Gone: "Aquí no hay ninguna hoja de ruta.", Skip: "Ir al contenido", Home: "Hoja de ruta", History: "Historial",
		Comments: "Comentarios", NoComments: "Todavía no hay comentarios.", Stage: "Fase", Votes: "Votos", Reader: "Lector", Back: "Volver a la hoja de ruta",
	},
	"fi": {
		Roadmap: "Tiekartta", Ideas: "Ideat", Planned: "Suunniteltu", InProgress: "Käynnissä", Shipped: "Julkaistu", Closed: "Suljettu",
		VoteOne: "1 ääni", VoteMany: "%d ääntä", CommentOne: "1 kommentti", CommentMany: "%d kommenttia",
		PlannedOn: "Suunniteltu", InProgressOn: "Käynnissä alkaen", ShippedOn: "Julkaistu", ClosedOn: "Suljettu", SuggestedOn: "Ehdotettu",
		AllShipped: "Kaikki julkaistut", RecentShipped: "Julkaistu viimeisten 90 päivän aikana", Vote: "Äänestä", Suggest: "Ehdota ideaa",
		Empty: "Täällä ei ole vielä mitään.", Gone: "Täällä ei ole tiekarttaa.", Skip: "Siirry sisältöön", Home: "Tiekartta", History: "Historia",
		Comments: "Kommentit", NoComments: "Ei vielä kommentteja.", Stage: "Vaihe", Votes: "Äänet", Reader: "Lukija", Back: "Takaisin tiekarttaan",
	},
	"fr": {
		Roadmap: "Feuille de route", Ideas: "Idées", Planned: "Planifié", InProgress: "En cours", Shipped: "Livré", Closed: "Fermé",
		VoteOne: "1 vote", VoteMany: "%d votes", CommentOne: "1 commentaire", CommentMany: "%d commentaires",
		PlannedOn: "Planifié le", InProgressOn: "En cours depuis le", ShippedOn: "Livré le", ClosedOn: "Fermé le", SuggestedOn: "Suggéré le",
		AllShipped: "Tout ce qui a été livré", RecentShipped: "Livré au cours des 90 derniers jours", Vote: "Voter", Suggest: "Suggérer une idée",
		Empty: "Rien ici pour l'instant.", Gone: "Il n'y a pas de feuille de route ici.", Skip: "Aller au contenu", Home: "Feuille de route", History: "Historique",
		Comments: "Commentaires", NoComments: "Pas encore de commentaires.", Stage: "Étape", Votes: "Votes", Reader: "Lecteur", Back: "Retour à la feuille de route",
	},
	"fr-CA": {
		Roadmap: "Feuille de route", Ideas: "Idées", Planned: "Planifié", InProgress: "En cours", Shipped: "Livré", Closed: "Fermé",
		VoteOne: "1 vote", VoteMany: "%d votes", CommentOne: "1 commentaire", CommentMany: "%d commentaires",
		PlannedOn: "Planifié le", InProgressOn: "En cours depuis le", ShippedOn: "Livré le", ClosedOn: "Fermé le", SuggestedOn: "Suggéré le",
		AllShipped: "Tout ce qui a été livré", RecentShipped: "Livré au cours des 90 derniers jours", Vote: "Voter", Suggest: "Suggérer une idée",
		Empty: "Rien ici pour l'instant.", Gone: "Il n'y a pas de feuille de route ici.", Skip: "Aller au contenu", Home: "Feuille de route", History: "Historique",
		Comments: "Commentaires", NoComments: "Pas encore de commentaires.", Stage: "Étape", Votes: "Votes", Reader: "Lecteur", Back: "Retour à la feuille de route",
	},
	"gu": {
		Roadmap: "રોડમેપ", Ideas: "વિચારો", Planned: "આયોજિત", InProgress: "ચાલુ છે", Shipped: "રજૂ થયું", Closed: "બંધ",
		VoteOne: "1 મત", VoteMany: "%d મત", CommentOne: "1 ટિપ્પણી", CommentMany: "%d ટિપ્પણીઓ",
		PlannedOn: "આયોજનની તારીખ", InProgressOn: "ચાલુ થયાની તારીખ", ShippedOn: "રજૂ થયાની તારીખ", ClosedOn: "બંધ થયાની તારીખ", SuggestedOn: "સૂચવ્યાની તારીખ",
		AllShipped: "રજૂ થયેલું બધું", RecentShipped: "છેલ્લા 90 દિવસમાં રજૂ થયેલું", Vote: "મત આપો", Suggest: "વિચાર સૂચવો",
		Empty: "અહીં હજી કશું નથી.", Gone: "અહીં કોઈ રોડમેપ નથી.", Skip: "સામગ્રી પર જાઓ", Home: "રોડમેપ", History: "ઇતિહાસ",
		Comments: "ટિપ્પણીઓ", NoComments: "હજી કોઈ ટિપ્પણી નથી.", Stage: "તબક્કો", Votes: "મત", Reader: "વાચક", Back: "રોડમેપ પર પાછા જાઓ",
	},
	"he": {
		Roadmap: "מפת דרכים", Ideas: "רעיונות", Planned: "מתוכנן", InProgress: "בתהליך", Shipped: "שוחרר", Closed: "סגור",
		VoteOne: "הצבעה אחת", VoteMany: "%d הצבעות", CommentOne: "תגובה אחת", CommentMany: "%d תגובות",
		PlannedOn: "תוכנן בתאריך", InProgressOn: "בתהליך מאז", ShippedOn: "שוחרר בתאריך", ClosedOn: "נסגר בתאריך", SuggestedOn: "הוצע בתאריך",
		AllShipped: "כל מה ששוחרר", RecentShipped: "שוחרר ב-90 הימים האחרונים", Vote: "הצבעה", Suggest: "הציעו רעיון",
		Empty: "אין כאן עדיין כלום.", Gone: "אין כאן מפת דרכים.", Skip: "דילוג לתוכן", Home: "מפת דרכים", History: "היסטוריה",
		Comments: "תגובות", NoComments: "אין עדיין תגובות.", Stage: "שלב", Votes: "הצבעות", Reader: "קורא", Back: "חזרה למפת הדרכים",
	},
	"hi": {
		Roadmap: "रोडमैप", Ideas: "विचार", Planned: "नियोजित", InProgress: "जारी है", Shipped: "जारी किया गया", Closed: "बंद",
		VoteOne: "1 वोट", VoteMany: "%d वोट", CommentOne: "1 टिप्पणी", CommentMany: "%d टिप्पणियाँ",
		PlannedOn: "नियोजन की तारीख", InProgressOn: "काम जारी, शुरुआत", ShippedOn: "जारी करने की तारीख", ClosedOn: "बंद होने की तारीख", SuggestedOn: "सुझाव की तारीख",
		AllShipped: "जारी की गई सभी चीज़ें", RecentShipped: "पिछले 90 दिनों में जारी", Vote: "वोट दें", Suggest: "कोई विचार सुझाएँ",
		Empty: "यहाँ अभी कुछ नहीं है।", Gone: "यहाँ कोई रोडमैप नहीं है।", Skip: "सामग्री पर जाएँ", Home: "रोडमैप", History: "इतिहास",
		Comments: "टिप्पणियाँ", NoComments: "अभी कोई टिप्पणी नहीं है।", Stage: "चरण", Votes: "वोट", Reader: "पाठक", Back: "रोडमैप पर वापस जाएँ",
	},
	"hr": {
		Roadmap: "Plan razvoja", Ideas: "Ideje", Planned: "Planirano", InProgress: "U tijeku", Shipped: "Isporučeno", Closed: "Zatvoreno",
		VoteOne: "1 glas", VoteMany: "Glasovi: %d", CommentOne: "1 komentar", CommentMany: "Komentari: %d",
		PlannedOn: "Planirano", InProgressOn: "U tijeku od", ShippedOn: "Isporučeno", ClosedOn: "Zatvoreno", SuggestedOn: "Predloženo",
		AllShipped: "Sve isporučeno", RecentShipped: "Isporučeno u zadnjih 90 dana", Vote: "Glasaj", Suggest: "Predloži ideju",
		Empty: "Ovdje još nema ničega.", Gone: "Ovdje nema plana razvoja.", Skip: "Prijeđi na sadržaj", Home: "Plan razvoja", History: "Povijest",
		Comments: "Komentari", NoComments: "Još nema komentara.", Stage: "Faza", Votes: "Glasovi", Reader: "Čitatelj", Back: "Natrag na plan razvoja",
	},
	"hu": {
		Roadmap: "Útiterv", Ideas: "Ötletek", Planned: "Tervezett", InProgress: "Folyamatban", Shipped: "Kiadva", Closed: "Lezárva",
		VoteOne: "1 szavazat", VoteMany: "%d szavazat", CommentOne: "1 hozzászólás", CommentMany: "%d hozzászólás",
		PlannedOn: "Betervezve", InProgressOn: "Folyamatban ettől:", ShippedOn: "Kiadva", ClosedOn: "Lezárva", SuggestedOn: "Javasolva",
		AllShipped: "Minden kiadott", RecentShipped: "Az elmúlt 90 napban kiadva", Vote: "Szavazás", Suggest: "Ötlet javaslata",
		Empty: "Itt még nincs semmi.", Gone: "Itt nincs útiterv.", Skip: "Ugrás a tartalomra", Home: "Útiterv", History: "Előzmények",
		Comments: "Hozzászólások", NoComments: "Még nincs hozzászólás.", Stage: "Szakasz", Votes: "Szavazatok", Reader: "Olvasó", Back: "Vissza az útitervhez",
	},
	"id": {
		Roadmap: "Peta jalan", Ideas: "Ide", Planned: "Direncanakan", InProgress: "Sedang berlangsung", Shipped: "Dirilis", Closed: "Ditutup",
		VoteOne: "1 suara", VoteMany: "%d suara", CommentOne: "1 komentar", CommentMany: "%d komentar",
		PlannedOn: "Direncanakan pada", InProgressOn: "Berlangsung sejak", ShippedOn: "Dirilis pada", ClosedOn: "Ditutup pada", SuggestedOn: "Diusulkan pada",
		AllShipped: "Semua yang dirilis", RecentShipped: "Dirilis dalam 90 hari terakhir", Vote: "Beri suara", Suggest: "Usulkan ide",
		Empty: "Belum ada apa pun di sini.", Gone: "Tidak ada peta jalan di sini.", Skip: "Langsung ke konten", Home: "Peta jalan", History: "Riwayat",
		Comments: "Komentar", NoComments: "Belum ada komentar.", Stage: "Tahap", Votes: "Suara", Reader: "Pembaca", Back: "Kembali ke peta jalan",
	},
	"it": {
		Roadmap: "Roadmap", Ideas: "Idee", Planned: "Pianificato", InProgress: "In corso", Shipped: "Rilasciato", Closed: "Chiuso",
		VoteOne: "1 voto", VoteMany: "%d voti", CommentOne: "1 commento", CommentMany: "%d commenti",
		PlannedOn: "Pianificato il", InProgressOn: "In corso dal", ShippedOn: "Rilasciato il", ClosedOn: "Chiuso il", SuggestedOn: "Suggerito il",
		AllShipped: "Tutto ciò che è stato rilasciato", RecentShipped: "Rilasciato negli ultimi 90 giorni", Vote: "Vota", Suggest: "Suggerisci un'idea",
		Empty: "Non c'è ancora nulla qui.", Gone: "Qui non c'è nessuna roadmap.", Skip: "Vai al contenuto", Home: "Roadmap", History: "Cronologia",
		Comments: "Commenti", NoComments: "Ancora nessun commento.", Stage: "Fase", Votes: "Voti", Reader: "Lettore", Back: "Torna alla roadmap",
	},
	"ja": {
		Roadmap: "ロードマップ", Ideas: "アイデア", Planned: "計画中", InProgress: "進行中", Shipped: "リリース済み", Closed: "終了",
		VoteOne: "1票", VoteMany: "%d票", CommentOne: "1件のコメント", CommentMany: "%d件のコメント",
		PlannedOn: "計画日", InProgressOn: "着手日", ShippedOn: "リリース日", ClosedOn: "終了日", SuggestedOn: "提案日",
		AllShipped: "リリース済みをすべて表示", RecentShipped: "過去90日間のリリース", Vote: "投票", Suggest: "アイデアを提案",
		Empty: "まだ何もありません。", Gone: "ここにロードマップはありません。", Skip: "本文へスキップ", Home: "ロードマップ", History: "履歴",
		Comments: "コメント", NoComments: "まだコメントはありません。", Stage: "段階", Votes: "票数", Reader: "閲覧者", Back: "ロードマップに戻る",
	},
	"kn": {
		Roadmap: "ರೋಡ್‌ಮ್ಯಾಪ್", Ideas: "ಆಲೋಚನೆಗಳು", Planned: "ಯೋಜಿತ", InProgress: "ಪ್ರಗತಿಯಲ್ಲಿದೆ", Shipped: "ಬಿಡುಗಡೆಯಾಗಿದೆ", Closed: "ಮುಚ್ಚಲಾಗಿದೆ",
		VoteOne: "1 ಮತ", VoteMany: "%d ಮತಗಳು", CommentOne: "1 ಕಾಮೆಂಟ್", CommentMany: "%d ಕಾಮೆಂಟ್‌ಗಳು",
		PlannedOn: "ಯೋಜಿಸಿದ ದಿನಾಂಕ", InProgressOn: "ಆರಂಭವಾದ ದಿನಾಂಕ", ShippedOn: "ಬಿಡುಗಡೆಯಾದ ದಿನಾಂಕ", ClosedOn: "ಮುಚ್ಚಿದ ದಿನಾಂಕ", SuggestedOn: "ಸೂಚಿಸಿದ ದಿನಾಂಕ",
		AllShipped: "ಬಿಡುಗಡೆಯಾದ ಎಲ್ಲವೂ", RecentShipped: "ಕಳೆದ 90 ದಿನಗಳಲ್ಲಿ ಬಿಡುಗಡೆಯಾದವು", Vote: "ಮತ ಹಾಕಿ", Suggest: "ಆಲೋಚನೆಯನ್ನು ಸೂಚಿಸಿ",
		Empty: "ಇಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.", Gone: "ಇಲ್ಲಿ ಯಾವುದೇ ರೋಡ್‌ಮ್ಯಾಪ್ ಇಲ್ಲ.", Skip: "ವಿಷಯಕ್ಕೆ ಹೋಗಿ", Home: "ರೋಡ್‌ಮ್ಯಾಪ್", History: "ಇತಿಹಾಸ",
		Comments: "ಕಾಮೆಂಟ್‌ಗಳು", NoComments: "ಇನ್ನೂ ಯಾವುದೇ ಕಾಮೆಂಟ್‌ಗಳಿಲ್ಲ.", Stage: "ಹಂತ", Votes: "ಮತಗಳು", Reader: "ಓದುಗ", Back: "ರೋಡ್‌ಮ್ಯಾಪ್‌ಗೆ ಹಿಂತಿರುಗಿ",
	},
	"ko": {
		Roadmap: "로드맵", Ideas: "아이디어", Planned: "계획됨", InProgress: "진행 중", Shipped: "출시됨", Closed: "종료됨",
		VoteOne: "1표", VoteMany: "%d표", CommentOne: "댓글 1개", CommentMany: "댓글 %d개",
		PlannedOn: "계획일", InProgressOn: "진행 시작일", ShippedOn: "출시일", ClosedOn: "종료일", SuggestedOn: "제안일",
		AllShipped: "출시된 항목 모두 보기", RecentShipped: "최근 90일 동안 출시됨", Vote: "투표", Suggest: "아이디어 제안",
		Empty: "아직 아무것도 없습니다.", Gone: "여기에는 로드맵이 없습니다.", Skip: "본문으로 건너뛰기", Home: "로드맵", History: "기록",
		Comments: "댓글", NoComments: "아직 댓글이 없습니다.", Stage: "단계", Votes: "투표", Reader: "독자", Back: "로드맵으로 돌아가기",
	},
	"ml": {
		Roadmap: "റോഡ്‌മാപ്പ്", Ideas: "ആശയങ്ങൾ", Planned: "ആസൂത്രണം ചെയ്തത്", InProgress: "പുരോഗമിക്കുന്നു", Shipped: "പുറത്തിറക്കി", Closed: "അടച്ചു",
		VoteOne: "1 വോട്ട്", VoteMany: "%d വോട്ടുകൾ", CommentOne: "1 അഭിപ്രായം", CommentMany: "%d അഭിപ്രായങ്ങൾ",
		PlannedOn: "ആസൂത്രണം ചെയ്ത തീയതി", InProgressOn: "തുടങ്ങിയ തീയതി", ShippedOn: "പുറത്തിറക്കിയ തീയതി", ClosedOn: "അടച്ച തീയതി", SuggestedOn: "നിർദ്ദേശിച്ച തീയതി",
		AllShipped: "പുറത്തിറക്കിയവയെല്ലാം", RecentShipped: "കഴിഞ്ഞ 90 ദിവസത്തിനുള്ളിൽ പുറത്തിറക്കിയവ", Vote: "വോട്ട് ചെയ്യുക", Suggest: "ഒരു ആശയം നിർദ്ദേശിക്കുക",
		Empty: "ഇവിടെ ഇതുവരെ ഒന്നുമില്ല.", Gone: "ഇവിടെ റോഡ്‌മാപ്പ് ഇല്ല.", Skip: "ഉള്ളടക്കത്തിലേക്ക് പോകുക", Home: "റോഡ്‌മാപ്പ്", History: "ചരിത്രം",
		Comments: "അഭിപ്രായങ്ങൾ", NoComments: "ഇതുവരെ അഭിപ്രായങ്ങളൊന്നുമില്ല.", Stage: "ഘട്ടം", Votes: "വോട്ടുകൾ", Reader: "വായനക്കാരൻ", Back: "റോഡ്‌മാപ്പിലേക്ക് മടങ്ങുക",
	},
	"mr": {
		Roadmap: "रोडमॅप", Ideas: "कल्पना", Planned: "नियोजित", InProgress: "सुरू आहे", Shipped: "प्रकाशित केले", Closed: "बंद",
		VoteOne: "1 मत", VoteMany: "%d मते", CommentOne: "1 टिप्पणी", CommentMany: "%d टिप्पण्या",
		PlannedOn: "नियोजनाची तारीख", InProgressOn: "काम सुरू झाल्याची तारीख", ShippedOn: "प्रकाशित केल्याची तारीख", ClosedOn: "बंद केल्याची तारीख", SuggestedOn: "सुचवल्याची तारीख",
		AllShipped: "प्रकाशित केलेले सर्व", RecentShipped: "गेल्या 90 दिवसांत प्रकाशित", Vote: "मत द्या", Suggest: "कल्पना सुचवा",
		Empty: "इथे अजून काही नाही.", Gone: "इथे रोडमॅप नाही.", Skip: "मजकुरावर जा", Home: "रोडमॅप", History: "इतिहास",
		Comments: "टिप्पण्या", NoComments: "अजून टिप्पण्या नाहीत.", Stage: "टप्पा", Votes: "मते", Reader: "वाचक", Back: "रोडमॅपवर परत जा",
	},
	"ms": {
		Roadmap: "Peta hala tuju", Ideas: "Idea", Planned: "Dirancang", InProgress: "Sedang berjalan", Shipped: "Telah dilancarkan", Closed: "Ditutup",
		VoteOne: "1 undi", VoteMany: "%d undi", CommentOne: "1 komen", CommentMany: "%d komen",
		PlannedOn: "Dirancang pada", InProgressOn: "Berjalan sejak", ShippedOn: "Dilancarkan pada", ClosedOn: "Ditutup pada", SuggestedOn: "Dicadangkan pada",
		AllShipped: "Semua yang dilancarkan", RecentShipped: "Dilancarkan dalam 90 hari yang lalu", Vote: "Undi", Suggest: "Cadangkan idea",
		Empty: "Belum ada apa-apa di sini.", Gone: "Tiada peta hala tuju di sini.", Skip: "Langkau ke kandungan", Home: "Peta hala tuju", History: "Sejarah",
		Comments: "Komen", NoComments: "Belum ada komen.", Stage: "Peringkat", Votes: "Undi", Reader: "Pembaca", Back: "Kembali ke peta hala tuju",
	},
	"nb": {
		Roadmap: "Veikart", Ideas: "Ideer", Planned: "Planlagt", InProgress: "Pågår", Shipped: "Utgitt", Closed: "Lukket",
		VoteOne: "1 stemme", VoteMany: "%d stemmer", CommentOne: "1 kommentar", CommentMany: "%d kommentarer",
		PlannedOn: "Planlagt", InProgressOn: "Pågår siden", ShippedOn: "Utgitt", ClosedOn: "Lukket", SuggestedOn: "Foreslått",
		AllShipped: "Alt som er utgitt", RecentShipped: "Utgitt de siste 90 dagene", Vote: "Stem", Suggest: "Foreslå en idé",
		Empty: "Ingenting her ennå.", Gone: "Det er ikke noe veikart her.", Skip: "Hopp til innholdet", Home: "Veikart", History: "Historikk",
		Comments: "Kommentarer", NoComments: "Ingen kommentarer ennå.", Stage: "Fase", Votes: "Stemmer", Reader: "Leser", Back: "Tilbake til veikartet",
	},
	"nl": {
		Roadmap: "Roadmap", Ideas: "Ideeën", Planned: "Gepland", InProgress: "Bezig", Shipped: "Uitgebracht", Closed: "Gesloten",
		VoteOne: "1 stem", VoteMany: "%d stemmen", CommentOne: "1 reactie", CommentMany: "%d reacties",
		PlannedOn: "Gepland op", InProgressOn: "Bezig sinds", ShippedOn: "Uitgebracht op", ClosedOn: "Gesloten op", SuggestedOn: "Voorgesteld op",
		AllShipped: "Alles wat is uitgebracht", RecentShipped: "Uitgebracht in de afgelopen 90 dagen", Vote: "Stemmen", Suggest: "Een idee voorstellen",
		Empty: "Hier is nog niets.", Gone: "Er is hier geen roadmap.", Skip: "Naar de inhoud", Home: "Roadmap", History: "Geschiedenis",
		Comments: "Reacties", NoComments: "Nog geen reacties.", Stage: "Fase", Votes: "Stemmen", Reader: "Lezer", Back: "Terug naar de roadmap",
	},
	"or": {
		Roadmap: "ରୋଡମ୍ୟାପ୍", Ideas: "ଧାରଣା", Planned: "ଯୋଜନାବଦ୍ଧ", InProgress: "ଚାଲିଛି", Shipped: "ପ୍ରକାଶିତ", Closed: "ବନ୍ଦ",
		VoteOne: "1ଟି ଭୋଟ୍", VoteMany: "%dଟି ଭୋଟ୍", CommentOne: "1ଟି ମନ୍ତବ୍ୟ", CommentMany: "%dଟି ମନ୍ତବ୍ୟ",
		PlannedOn: "ଯୋଜନା ତାରିଖ", InProgressOn: "ଆରମ୍ଭ ତାରିଖ", ShippedOn: "ପ୍ରକାଶନ ତାରିଖ", ClosedOn: "ବନ୍ଦ ତାରିଖ", SuggestedOn: "ପ୍ରସ୍ତାବ ତାରିଖ",
		AllShipped: "ପ୍ରକାଶିତ ସବୁକିଛି", RecentShipped: "ଗତ 90 ଦିନରେ ପ୍ରକାଶିତ", Vote: "ଭୋଟ୍ ଦିଅନ୍ତୁ", Suggest: "ଏକ ଧାରଣା ପ୍ରସ୍ତାବ କରନ୍ତୁ",
		Empty: "ଏଠାରେ ଏପର୍ଯ୍ୟନ୍ତ କିଛି ନାହିଁ।", Gone: "ଏଠାରେ କୌଣସି ରୋଡମ୍ୟାପ୍ ନାହିଁ।", Skip: "ବିଷୟବସ୍ତୁକୁ ଯାଆନ୍ତୁ", Home: "ରୋଡମ୍ୟାପ୍", History: "ଇତିହାସ",
		Comments: "ମନ୍ତବ୍ୟ", NoComments: "ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ମନ୍ତବ୍ୟ ନାହିଁ।", Stage: "ପର୍ଯ୍ୟାୟ", Votes: "ଭୋଟ୍", Reader: "ପାଠକ", Back: "ରୋଡମ୍ୟାପ୍‌କୁ ଫେରନ୍ତୁ",
	},
	"pa": {
		Roadmap: "ਰੋਡਮੈਪ", Ideas: "ਵਿਚਾਰ", Planned: "ਯੋਜਨਾਬੱਧ", InProgress: "ਜਾਰੀ ਹੈ", Shipped: "ਜਾਰੀ ਕੀਤਾ", Closed: "ਬੰਦ",
		VoteOne: "1 ਵੋਟ", VoteMany: "%d ਵੋਟਾਂ", CommentOne: "1 ਟਿੱਪਣੀ", CommentMany: "%d ਟਿੱਪਣੀਆਂ",
		PlannedOn: "ਯੋਜਨਾ ਦੀ ਮਿਤੀ", InProgressOn: "ਸ਼ੁਰੂ ਹੋਣ ਦੀ ਮਿਤੀ", ShippedOn: "ਜਾਰੀ ਕਰਨ ਦੀ ਮਿਤੀ", ClosedOn: "ਬੰਦ ਕਰਨ ਦੀ ਮਿਤੀ", SuggestedOn: "ਸੁਝਾਅ ਦੀ ਮਿਤੀ",
		AllShipped: "ਜਾਰੀ ਕੀਤਾ ਸਭ ਕੁਝ", RecentShipped: "ਪਿਛਲੇ 90 ਦਿਨਾਂ ਵਿੱਚ ਜਾਰੀ ਕੀਤਾ", Vote: "ਵੋਟ ਦਿਓ", Suggest: "ਕੋਈ ਵਿਚਾਰ ਸੁਝਾਓ",
		Empty: "ਇੱਥੇ ਹਾਲੇ ਕੁਝ ਨਹੀਂ।", Gone: "ਇੱਥੇ ਕੋਈ ਰੋਡਮੈਪ ਨਹੀਂ ਹੈ।", Skip: "ਸਮੱਗਰੀ 'ਤੇ ਜਾਓ", Home: "ਰੋਡਮੈਪ", History: "ਇਤਿਹਾਸ",
		Comments: "ਟਿੱਪਣੀਆਂ", NoComments: "ਹਾਲੇ ਕੋਈ ਟਿੱਪਣੀ ਨਹੀਂ।", Stage: "ਪੜਾਅ", Votes: "ਵੋਟਾਂ", Reader: "ਪਾਠਕ", Back: "ਰੋਡਮੈਪ 'ਤੇ ਵਾਪਸ ਜਾਓ",
	},
	"pl": {
		Roadmap: "Plan rozwoju", Ideas: "Pomysły", Planned: "Planowane", InProgress: "W toku", Shipped: "Wydane", Closed: "Zamknięte",
		VoteOne: "1 głos", VoteMany: "Głosy: %d", CommentOne: "1 komentarz", CommentMany: "Komentarze: %d",
		PlannedOn: "Zaplanowano", InProgressOn: "W toku od", ShippedOn: "Wydano", ClosedOn: "Zamknięto", SuggestedOn: "Zaproponowano",
		AllShipped: "Wszystkie wydane", RecentShipped: "Wydane w ciągu ostatnich 90 dni", Vote: "Zagłosuj", Suggest: "Zaproponuj pomysł",
		Empty: "Na razie nic tu nie ma.", Gone: "Nie ma tu planu rozwoju.", Skip: "Przejdź do treści", Home: "Plan rozwoju", History: "Historia",
		Comments: "Komentarze", NoComments: "Nie ma jeszcze komentarzy.", Stage: "Etap", Votes: "Głosy", Reader: "Czytelnik", Back: "Wróć do planu rozwoju",
	},
	"pt-BR": {
		Roadmap: "Roteiro", Ideas: "Ideias", Planned: "Planejado", InProgress: "Em andamento", Shipped: "Lançado", Closed: "Encerrado",
		VoteOne: "1 voto", VoteMany: "%d votos", CommentOne: "1 comentário", CommentMany: "%d comentários",
		PlannedOn: "Planejado em", InProgressOn: "Em andamento desde", ShippedOn: "Lançado em", ClosedOn: "Encerrado em", SuggestedOn: "Sugerido em",
		AllShipped: "Tudo o que foi lançado", RecentShipped: "Lançado nos últimos 90 dias", Vote: "Votar", Suggest: "Sugerir uma ideia",
		Empty: "Ainda não há nada aqui.", Gone: "Não há nenhum roteiro aqui.", Skip: "Ir para o conteúdo", Home: "Roteiro", History: "Histórico",
		Comments: "Comentários", NoComments: "Ainda não há comentários.", Stage: "Etapa", Votes: "Votos", Reader: "Leitor", Back: "Voltar para o roteiro",
	},
	"pt-PT": {
		Roadmap: "Roteiro", Ideas: "Ideias", Planned: "Planeado", InProgress: "Em curso", Shipped: "Lançado", Closed: "Fechado",
		VoteOne: "1 voto", VoteMany: "%d votos", CommentOne: "1 comentário", CommentMany: "%d comentários",
		PlannedOn: "Planeado em", InProgressOn: "Em curso desde", ShippedOn: "Lançado em", ClosedOn: "Fechado em", SuggestedOn: "Sugerido em",
		AllShipped: "Tudo o que foi lançado", RecentShipped: "Lançado nos últimos 90 dias", Vote: "Votar", Suggest: "Sugerir uma ideia",
		Empty: "Ainda não há nada aqui.", Gone: "Não há nenhum roteiro aqui.", Skip: "Saltar para o conteúdo", Home: "Roteiro", History: "Histórico",
		Comments: "Comentários", NoComments: "Ainda não há comentários.", Stage: "Fase", Votes: "Votos", Reader: "Leitor", Back: "Voltar ao roteiro",
	},
	"ro": {
		Roadmap: "Foaie de parcurs", Ideas: "Idei", Planned: "Planificat", InProgress: "În desfășurare", Shipped: "Lansat", Closed: "Închis",
		VoteOne: "1 vot", VoteMany: "Voturi: %d", CommentOne: "1 comentariu", CommentMany: "Comentarii: %d",
		PlannedOn: "Planificat la", InProgressOn: "În desfășurare din", ShippedOn: "Lansat la", ClosedOn: "Închis la", SuggestedOn: "Sugerat la",
		AllShipped: "Tot ce s-a lansat", RecentShipped: "Lansat în ultimele 90 de zile", Vote: "Votează", Suggest: "Sugerează o idee",
		Empty: "Nu este nimic aici încă.", Gone: "Nu există nicio foaie de parcurs aici.", Skip: "Sari la conținut", Home: "Foaie de parcurs", History: "Istoric",
		Comments: "Comentarii", NoComments: "Încă nu există comentarii.", Stage: "Etapă", Votes: "Voturi", Reader: "Cititor", Back: "Înapoi la foaia de parcurs",
	},
	"ru": {
		Roadmap: "Дорожная карта", Ideas: "Идеи", Planned: "Запланировано", InProgress: "В процессе", Shipped: "Выпущено", Closed: "Закрыто",
		VoteOne: "1 голос", VoteMany: "Голосов: %d", CommentOne: "1 комментарий", CommentMany: "Комментариев: %d",
		PlannedOn: "Запланировано", InProgressOn: "В процессе с", ShippedOn: "Выпущено", ClosedOn: "Закрыто", SuggestedOn: "Предложено",
		AllShipped: "Всё выпущенное", RecentShipped: "Выпущено за последние 90 дней", Vote: "Проголосовать", Suggest: "Предложить идею",
		Empty: "Здесь пока ничего нет.", Gone: "Здесь нет дорожной карты.", Skip: "Перейти к содержанию", Home: "Дорожная карта", History: "История",
		Comments: "Комментарии", NoComments: "Комментариев пока нет.", Stage: "Этап", Votes: "Голоса", Reader: "Читатель", Back: "Назад к дорожной карте",
	},
	"sk": {
		Roadmap: "Plán vývoja", Ideas: "Nápady", Planned: "Plánované", InProgress: "Prebieha", Shipped: "Vydané", Closed: "Uzavreté",
		VoteOne: "1 hlas", VoteMany: "Hlasy: %d", CommentOne: "1 komentár", CommentMany: "Komentáre: %d",
		PlannedOn: "Naplánované", InProgressOn: "Prebieha od", ShippedOn: "Vydané", ClosedOn: "Uzavreté", SuggestedOn: "Navrhnuté",
		AllShipped: "Všetko vydané", RecentShipped: "Vydané za posledných 90 dní", Vote: "Hlasovať", Suggest: "Navrhnúť nápad",
		Empty: "Zatiaľ tu nič nie je.", Gone: "Žiadny plán vývoja tu nie je.", Skip: "Prejsť na obsah", Home: "Plán vývoja", History: "História",
		Comments: "Komentáre", NoComments: "Zatiaľ žiadne komentáre.", Stage: "Fáza", Votes: "Hlasy", Reader: "Čitateľ", Back: "Späť na plán vývoja",
	},
	"sl": {
		Roadmap: "Načrt razvoja", Ideas: "Ideje", Planned: "Načrtovano", InProgress: "V teku", Shipped: "Izdano", Closed: "Zaprto",
		VoteOne: "1 glas", VoteMany: "Glasovi: %d", CommentOne: "1 komentar", CommentMany: "Komentarji: %d",
		PlannedOn: "Načrtovano", InProgressOn: "V teku od", ShippedOn: "Izdano", ClosedOn: "Zaprto", SuggestedOn: "Predlagano",
		AllShipped: "Vse izdano", RecentShipped: "Izdano v zadnjih 90 dneh", Vote: "Glasuj", Suggest: "Predlagaj idejo",
		Empty: "Tu še ni ničesar.", Gone: "Tukaj ni načrta razvoja.", Skip: "Skoči na vsebino", Home: "Načrt razvoja", History: "Zgodovina",
		Comments: "Komentarji", NoComments: "Komentarjev še ni.", Stage: "Faza", Votes: "Glasovi", Reader: "Bralec", Back: "Nazaj na načrt razvoja",
	},
	"sv": {
		Roadmap: "Färdplan", Ideas: "Idéer", Planned: "Planerad", InProgress: "Pågår", Shipped: "Släppt", Closed: "Stängd",
		VoteOne: "1 röst", VoteMany: "%d röster", CommentOne: "1 kommentar", CommentMany: "%d kommentarer",
		PlannedOn: "Planerad den", InProgressOn: "Pågår sedan", ShippedOn: "Släppt den", ClosedOn: "Stängd den", SuggestedOn: "Föreslagen den",
		AllShipped: "Allt som släppts", RecentShipped: "Släppt de senaste 90 dagarna", Vote: "Rösta", Suggest: "Föreslå en idé",
		Empty: "Inget här ännu.", Gone: "Det finns ingen färdplan här.", Skip: "Hoppa till innehållet", Home: "Färdplan", History: "Historik",
		Comments: "Kommentarer", NoComments: "Inga kommentarer än.", Stage: "Fas", Votes: "Röster", Reader: "Läsare", Back: "Tillbaka till färdplanen",
	},
	"ta": {
		Roadmap: "வழித்தடம்", Ideas: "யோசனைகள்", Planned: "திட்டமிடப்பட்டது", InProgress: "நடைபெறுகிறது", Shipped: "வெளியிடப்பட்டது", Closed: "மூடப்பட்டது",
		VoteOne: "1 வாக்கு", VoteMany: "%d வாக்குகள்", CommentOne: "1 கருத்து", CommentMany: "%d கருத்துகள்",
		PlannedOn: "திட்டமிட்ட தேதி", InProgressOn: "தொடங்கிய தேதி", ShippedOn: "வெளியிட்ட தேதி", ClosedOn: "மூடிய தேதி", SuggestedOn: "பரிந்துரைத்த தேதி",
		AllShipped: "வெளியிடப்பட்ட அனைத்தும்", RecentShipped: "கடந்த 90 நாட்களில் வெளியிடப்பட்டவை", Vote: "வாக்களி", Suggest: "ஒரு யோசனையைப் பரிந்துரைக்கவும்",
		Empty: "இங்கே இன்னும் எதுவும் இல்லை.", Gone: "இங்கே வழித்தடம் எதுவும் இல்லை.", Skip: "உள்ளடக்கத்திற்குச் செல்", Home: "வழித்தடம்", History: "வரலாறு",
		Comments: "கருத்துகள்", NoComments: "இன்னும் கருத்துகள் இல்லை.", Stage: "நிலை", Votes: "வாக்குகள்", Reader: "வாசகர்", Back: "வழித்தடத்திற்குத் திரும்பு",
	},
	"te": {
		Roadmap: "రోడ్‌మ్యాప్", Ideas: "ఆలోచనలు", Planned: "ప్రణాళికలో ఉంది", InProgress: "కొనసాగుతోంది", Shipped: "విడుదలైంది", Closed: "మూసివేయబడింది",
		VoteOne: "1 ఓటు", VoteMany: "%d ఓట్లు", CommentOne: "1 వ్యాఖ్య", CommentMany: "%d వ్యాఖ్యలు",
		PlannedOn: "ప్రణాళిక చేసిన తేదీ", InProgressOn: "ప్రారంభించిన తేదీ", ShippedOn: "విడుదలైన తేదీ", ClosedOn: "మూసివేసిన తేదీ", SuggestedOn: "సూచించిన తేదీ",
		AllShipped: "విడుదలైనవన్నీ", RecentShipped: "గత 90 రోజుల్లో విడుదలైనవి", Vote: "ఓటు వేయండి", Suggest: "ఒక ఆలోచనను సూచించండి",
		Empty: "ఇక్కడ ఇంకా ఏమీ లేదు.", Gone: "ఇక్కడ రోడ్‌మ్యాప్ లేదు.", Skip: "కంటెంట్‌కు వెళ్లండి", Home: "రోడ్‌మ్యాప్", History: "చరిత్ర",
		Comments: "వ్యాఖ్యలు", NoComments: "ఇంకా వ్యాఖ్యలు లేవు.", Stage: "దశ", Votes: "ఓట్లు", Reader: "పాఠకుడు", Back: "రోడ్‌మ్యాప్‌కు తిరిగి వెళ్లండి",
	},
	"th": {
		Roadmap: "โรดแมป", Ideas: "ไอเดีย", Planned: "วางแผนไว้", InProgress: "กำลังดำเนินการ", Shipped: "เปิดตัวแล้ว", Closed: "ปิดแล้ว",
		VoteOne: "1 โหวต", VoteMany: "%d โหวต", CommentOne: "1 ความคิดเห็น", CommentMany: "%d ความคิดเห็น",
		PlannedOn: "วางแผนเมื่อ", InProgressOn: "ดำเนินการตั้งแต่", ShippedOn: "เปิดตัวเมื่อ", ClosedOn: "ปิดเมื่อ", SuggestedOn: "เสนอเมื่อ",
		AllShipped: "ทั้งหมดที่เปิดตัวแล้ว", RecentShipped: "เปิดตัวใน 90 วันที่ผ่านมา", Vote: "โหวต", Suggest: "เสนอไอเดีย",
		Empty: "ยังไม่มีอะไรที่นี่", Gone: "ไม่มีโรดแมปที่นี่", Skip: "ข้ามไปยังเนื้อหา", Home: "โรดแมป", History: "ประวัติ",
		Comments: "ความคิดเห็น", NoComments: "ยังไม่มีความคิดเห็น", Stage: "ขั้นตอน", Votes: "โหวต", Reader: "ผู้อ่าน", Back: "กลับไปที่โรดแมป",
	},
	"uk": {
		Roadmap: "Дорожня карта", Ideas: "Ідеї", Planned: "Заплановано", InProgress: "Триває", Shipped: "Випущено", Closed: "Закрито",
		VoteOne: "1 голос", VoteMany: "Голосів: %d", CommentOne: "1 коментар", CommentMany: "Коментарів: %d",
		PlannedOn: "Заплановано", InProgressOn: "Триває з", ShippedOn: "Випущено", ClosedOn: "Закрито", SuggestedOn: "Запропоновано",
		AllShipped: "Усе випущене", RecentShipped: "Випущено за останні 90 днів", Vote: "Проголосувати", Suggest: "Запропонувати ідею",
		Empty: "Тут поки нічого немає.", Gone: "Тут немає дорожньої карти.", Skip: "Перейти до вмісту", Home: "Дорожня карта", History: "Історія",
		Comments: "Коментарі", NoComments: "Коментарів поки немає.", Stage: "Етап", Votes: "Голоси", Reader: "Читач", Back: "Назад до дорожньої карти",
	},
	"ur": {
		Roadmap: "روڈ میپ", Ideas: "خیالات", Planned: "منصوبہ بند", InProgress: "جاری ہے", Shipped: "جاری ہو گیا", Closed: "بند",
		VoteOne: "1 ووٹ", VoteMany: "%d ووٹ", CommentOne: "1 تبصرہ", CommentMany: "%d تبصرے",
		PlannedOn: "منصوبہ بندی کی تاریخ", InProgressOn: "کام شروع ہونے کی تاریخ", ShippedOn: "جاری ہونے کی تاریخ", ClosedOn: "بند ہونے کی تاریخ", SuggestedOn: "تجویز کی تاریخ",
		AllShipped: "جاری ہونے والا سب کچھ", RecentShipped: "پچھلے 90 دنوں میں جاری ہوا", Vote: "ووٹ دیں", Suggest: "کوئی خیال تجویز کریں",
		Empty: "یہاں ابھی کچھ نہیں ہے۔", Gone: "یہاں کوئی روڈ میپ نہیں ہے۔", Skip: "مواد پر جائیں", Home: "روڈ میپ", History: "تاریخچہ",
		Comments: "تبصرے", NoComments: "ابھی تک کوئی تبصرہ نہیں۔", Stage: "مرحلہ", Votes: "ووٹ", Reader: "قاری", Back: "روڈ میپ پر واپس جائیں",
	},
	"vi": {
		Roadmap: "Lộ trình", Ideas: "Ý tưởng", Planned: "Đã lên kế hoạch", InProgress: "Đang diễn ra", Shipped: "Đã phát hành", Closed: "Đã đóng",
		VoteOne: "1 phiếu bầu", VoteMany: "%d phiếu bầu", CommentOne: "1 bình luận", CommentMany: "%d bình luận",
		PlannedOn: "Lên kế hoạch ngày", InProgressOn: "Thực hiện từ ngày", ShippedOn: "Phát hành ngày", ClosedOn: "Đóng ngày", SuggestedOn: "Đề xuất ngày",
		AllShipped: "Tất cả đã phát hành", RecentShipped: "Phát hành trong 90 ngày qua", Vote: "Bình chọn", Suggest: "Đề xuất một ý tưởng",
		Empty: "Chưa có gì ở đây.", Gone: "Không có lộ trình nào ở đây.", Skip: "Chuyển đến nội dung", Home: "Lộ trình", History: "Lịch sử",
		Comments: "Bình luận", NoComments: "Chưa có bình luận nào.", Stage: "Giai đoạn", Votes: "Phiếu bầu", Reader: "Người đọc", Back: "Quay lại lộ trình",
	},
	"zh-Hans": {
		Roadmap: "路线图", Ideas: "想法", Planned: "已计划", InProgress: "进行中", Shipped: "已发布", Closed: "已关闭",
		VoteOne: "1 票", VoteMany: "%d 票", CommentOne: "1 条评论", CommentMany: "%d 条评论",
		PlannedOn: "计划于", InProgressOn: "开始于", ShippedOn: "发布于", ClosedOn: "关闭于", SuggestedOn: "提出于",
		AllShipped: "全部已发布内容", RecentShipped: "过去 90 天内发布", Vote: "投票", Suggest: "提出想法",
		Empty: "这里还没有内容。", Gone: "这里没有路线图。", Skip: "跳到正文", Home: "路线图", History: "历史记录",
		Comments: "评论", NoComments: "暂无评论。", Stage: "阶段", Votes: "票数", Reader: "读者", Back: "返回路线图",
	},
	"zh-Hant": {
		Roadmap: "路線圖", Ideas: "想法", Planned: "已規劃", InProgress: "進行中", Shipped: "已發布", Closed: "已關閉",
		VoteOne: "1 票", VoteMany: "%d 票", CommentOne: "1 則留言", CommentMany: "%d 則留言",
		PlannedOn: "規劃於", InProgressOn: "開始於", ShippedOn: "發布於", ClosedOn: "關閉於", SuggestedOn: "提出於",
		AllShipped: "所有已發布內容", RecentShipped: "過去 90 天內發布", Vote: "投票", Suggest: "提出想法",
		Empty: "這裡還沒有內容。", Gone: "這裡沒有路線圖。", Skip: "跳至內容", Home: "路線圖", History: "歷史紀錄",
		Comments: "留言", NoComments: "目前沒有留言。", Stage: "階段", Votes: "票數", Reader: "讀者", Back: "返回路線圖",
	},
}

func roadmapWordsFor(locale string) roadmapWords {
	code, _ := publicLanguage(locale)
	return roadmapLanguages[code]
}

func (w roadmapWords) votes(n int32) string {
	if n == 1 {
		return w.VoteOne
	}
	return strings.Replace(w.VoteMany, "%d", strconv.Itoa(int(n)), 1)
}

func (w roadmapWords) comments(n int32) string {
	if n == 1 {
		return w.CommentOne
	}
	return strings.Replace(w.CommentMany, "%d", strconv.Itoa(int(n)), 1)
}

func (w roadmapWords) stage(stage string) string {
	switch stage {
	case stagePlanned:
		return w.Planned
	case stageInProgress:
		return w.InProgress
	case stageShipped:
		return w.Shipped
	case stageClosed:
		return w.Closed
	}
	return w.Ideas
}

func (w roadmapWords) stageOn(stage string) string {
	switch stage {
	case stagePlanned:
		return w.PlannedOn
	case stageInProgress:
		return w.InProgressOn
	case stageShipped:
		return w.ShippedOn
	case stageClosed:
		return w.ClosedOn
	}
	return w.SuggestedOn
}
