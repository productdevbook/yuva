package api

type changelogWords struct {
	Title, New, Improved, Fixed, All, Older, Empty, Gone, Skip   string
	Back, Feed, PublishedOn, Filter, ReadMore, Labels, Permalink string
}

var changelogLanguages = map[string]changelogWords{
	"en": {
		Title: "What's new", New: "New", Improved: "Improved", Fixed: "Fixed", All: "All", Older: "Older entries", Empty: "Nothing here yet.",
		Gone: "There is nothing here.", Skip: "Skip to content", Back: "Back to What's new", Feed: "Atom feed", PublishedOn: "Published on",
		Filter: "Filter by label", ReadMore: "Open entry", Labels: "Labels", Permalink: "Link to this entry",
	},
	"tr": {
		Title: "Yenilikler", New: "Yeni", Improved: "İyileştirildi", Fixed: "Düzeltildi", All: "Tümü", Older: "Eski girdiler", Empty: "Henüz bir şey yok.",
		Gone: "Burada bir şey yok.", Skip: "İçeriğe geç", Back: "Yeniliklere dön", Feed: "Atom beslemesi", PublishedOn: "Yayın tarihi",
		Filter: "Etikete göre süz", ReadMore: "Girdiyi aç", Labels: "Etiketler", Permalink: "Bu girdinin bağlantısı",
	},
	"de": {
		Title: "Neuigkeiten", New: "Neu", Improved: "Verbessert", Fixed: "Behoben", All: "Alle", Older: "Ältere Einträge", Empty: "Noch nichts hier.",
		Gone: "Hier gibt es nichts.", Skip: "Zum Inhalt springen", Back: "Zurück zu den Neuigkeiten", Feed: "Atom-Feed", PublishedOn: "Veröffentlicht am",
		Filter: "Nach Label filtern", ReadMore: "Eintrag öffnen", Labels: "Labels", Permalink: "Link zu diesem Eintrag",
	},
	"ar": {
		Title: "الجديد", New: "جديد", Improved: "تحسين", Fixed: "تم الإصلاح", All: "الكل", Older: "إدخالات أقدم", Empty: "لا شيء هنا بعد.",
		Gone: "لا يوجد شيء هنا.", Skip: "انتقل إلى المحتوى", Back: "العودة إلى الجديد", Feed: "موجز Atom", PublishedOn: "تاريخ النشر",
		Filter: "تصفية حسب التصنيف", ReadMore: "فتح الإدخال", Labels: "التصنيفات", Permalink: "رابط هذا الإدخال",
	},
	"bn": {
		Title: "নতুন কী", New: "নতুন", Improved: "উন্নত করা হয়েছে", Fixed: "ঠিক করা হয়েছে", All: "সব", Older: "পুরোনো এন্ট্রি", Empty: "এখানে এখনও কিছু নেই।",
		Gone: "এখানে কিছু নেই।", Skip: "মূল বিষয়বস্তুতে যান", Back: "নতুন কী-তে ফিরে যান", Feed: "Atom ফিড", PublishedOn: "প্রকাশের তারিখ",
		Filter: "লেবেল অনুযায়ী ফিল্টার করুন", ReadMore: "এন্ট্রি খুলুন", Labels: "লেবেল", Permalink: "এই এন্ট্রির লিংক",
	},
	"ca": {
		Title: "Novetats", New: "Nou", Improved: "Millorat", Fixed: "Corregit", All: "Tot", Older: "Entrades més antigues", Empty: "Encara no hi ha res aquí.",
		Gone: "Aquí no hi ha res.", Skip: "Ves al contingut", Back: "Torna a les novetats", Feed: "Canal Atom", PublishedOn: "Publicat el",
		Filter: "Filtra per etiqueta", ReadMore: "Obre l'entrada", Labels: "Etiquetes", Permalink: "Enllaç a aquesta entrada",
	},
	"cs": {
		Title: "Novinky", New: "Nové", Improved: "Vylepšeno", Fixed: "Opraveno", All: "Vše", Older: "Starší záznamy", Empty: "Zatím tu nic není.",
		Gone: "Nic tu není.", Skip: "Přejít na obsah", Back: "Zpět na novinky", Feed: "Kanál Atom", PublishedOn: "Zveřejněno",
		Filter: "Filtrovat podle štítku", ReadMore: "Otevřít záznam", Labels: "Štítky", Permalink: "Odkaz na tento záznam",
	},
	"da": {
		Title: "Nyheder", New: "Nyt", Improved: "Forbedret", Fixed: "Rettet", All: "Alle", Older: "Ældre indlæg", Empty: "Der er intet her endnu.",
		Gone: "Der er intet her.", Skip: "Gå til indhold", Back: "Tilbage til nyheder", Feed: "Atom-feed", PublishedOn: "Udgivet den",
		Filter: "Filtrer efter etiket", ReadMore: "Åbn indlæg", Labels: "Etiketter", Permalink: "Link til dette indlæg",
	},
	"el": {
		Title: "Τι νέο υπάρχει", New: "Νέο", Improved: "Βελτιώθηκε", Fixed: "Διορθώθηκε", All: "Όλα", Older: "Παλαιότερες καταχωρίσεις", Empty: "Δεν υπάρχει τίποτα εδώ ακόμη.",
		Gone: "Δεν υπάρχει τίποτα εδώ.", Skip: "Μετάβαση στο περιεχόμενο", Back: "Πίσω στα νέα", Feed: "Ροή Atom", PublishedOn: "Δημοσιεύτηκε στις",
		Filter: "Φιλτράρισμα ανά ετικέτα", ReadMore: "Άνοιγμα καταχώρισης", Labels: "Ετικέτες", Permalink: "Σύνδεσμος σε αυτή την καταχώριση",
	},
	"es": {
		Title: "Novedades", New: "Nuevo", Improved: "Mejorado", Fixed: "Corregido", All: "Todo", Older: "Entradas anteriores", Empty: "Todavía no hay nada aquí.",
		Gone: "Aquí no hay nada.", Skip: "Ir al contenido", Back: "Volver a Novedades", Feed: "Canal Atom", PublishedOn: "Publicado el",
		Filter: "Filtrar por etiqueta", ReadMore: "Abrir la entrada", Labels: "Etiquetas", Permalink: "Enlace a esta entrada",
	},
	"es-MX": {
		Title: "Novedades", New: "Nuevo", Improved: "Mejorado", Fixed: "Corregido", All: "Todo", Older: "Entradas anteriores", Empty: "Todavía no hay nada aquí.",
		Gone: "Aquí no hay nada.", Skip: "Ir al contenido", Back: "Volver a Novedades", Feed: "Canal Atom", PublishedOn: "Publicado el",
		Filter: "Filtrar por etiqueta", ReadMore: "Abrir la entrada", Labels: "Etiquetas", Permalink: "Enlace a esta entrada",
	},
	"fi": {
		Title: "Mitä uutta", New: "Uusi", Improved: "Parannettu", Fixed: "Korjattu", All: "Kaikki", Older: "Vanhemmat merkinnät", Empty: "Täällä ei ole vielä mitään.",
		Gone: "Täällä ei ole mitään.", Skip: "Siirry sisältöön", Back: "Takaisin uutuuksiin", Feed: "Atom-syöte", PublishedOn: "Julkaistu",
		Filter: "Suodata tunnisteen mukaan", ReadMore: "Avaa merkintä", Labels: "Tunnisteet", Permalink: "Linkki tähän merkintään",
	},
	"fr": {
		Title: "Nouveautés", New: "Nouveau", Improved: "Amélioré", Fixed: "Corrigé", All: "Tout", Older: "Entrées plus anciennes", Empty: "Rien ici pour l'instant.",
		Gone: "Il n'y a rien ici.", Skip: "Aller au contenu", Back: "Retour aux nouveautés", Feed: "Flux Atom", PublishedOn: "Publié le",
		Filter: "Filtrer par étiquette", ReadMore: "Ouvrir l'entrée", Labels: "Étiquettes", Permalink: "Lien vers cette entrée",
	},
	"fr-CA": {
		Title: "Nouveautés", New: "Nouveau", Improved: "Amélioré", Fixed: "Corrigé", All: "Tout", Older: "Entrées plus anciennes", Empty: "Rien ici pour l'instant.",
		Gone: "Il n'y a rien ici.", Skip: "Aller au contenu", Back: "Retour aux nouveautés", Feed: "Flux Atom", PublishedOn: "Publié le",
		Filter: "Filtrer par étiquette", ReadMore: "Ouvrir l'entrée", Labels: "Étiquettes", Permalink: "Lien vers cette entrée",
	},
	"gu": {
		Title: "નવું શું છે", New: "નવું", Improved: "સુધારો", Fixed: "સુધારેલ", All: "બધું", Older: "જૂની એન્ટ્રીઓ", Empty: "અહીં હજી કશું નથી.",
		Gone: "અહીં કશું નથી.", Skip: "સામગ્રી પર જાઓ", Back: "નવું શું છે પર પાછા જાઓ", Feed: "Atom ફીડ", PublishedOn: "પ્રકાશનની તારીખ",
		Filter: "લેબલ પ્રમાણે ફિલ્ટર કરો", ReadMore: "એન્ટ્રી ખોલો", Labels: "લેબલ", Permalink: "આ એન્ટ્રીની લિંક",
	},
	"he": {
		Title: "מה חדש", New: "חדש", Improved: "שופר", Fixed: "תוקן", All: "הכול", Older: "רשומות ישנות יותר", Empty: "אין כאן עדיין כלום.",
		Gone: "אין כאן כלום.", Skip: "דילוג לתוכן", Back: "חזרה אל מה חדש", Feed: "פיד Atom", PublishedOn: "פורסם בתאריך",
		Filter: "סינון לפי תווית", ReadMore: "פתיחת הרשומה", Labels: "תוויות", Permalink: "קישור לרשומה הזו",
	},
	"hi": {
		Title: "नया क्या है", New: "नया", Improved: "बेहतर किया गया", Fixed: "ठीक किया गया", All: "सभी", Older: "पुरानी प्रविष्टियाँ", Empty: "यहाँ अभी कुछ नहीं है।",
		Gone: "यहाँ कुछ नहीं है।", Skip: "सामग्री पर जाएँ", Back: "नया क्या है पर वापस जाएँ", Feed: "Atom फ़ीड", PublishedOn: "प्रकाशन की तारीख",
		Filter: "लेबल के अनुसार फ़िल्टर करें", ReadMore: "प्रविष्टि खोलें", Labels: "लेबल", Permalink: "इस प्रविष्टि का लिंक",
	},
	"hr": {
		Title: "Novosti", New: "Novo", Improved: "Poboljšano", Fixed: "Ispravljeno", All: "Sve", Older: "Starije objave", Empty: "Ovdje još nema ničega.",
		Gone: "Ovdje nema ničega.", Skip: "Prijeđi na sadržaj", Back: "Natrag na novosti", Feed: "Atom feed", PublishedOn: "Objavljeno",
		Filter: "Filtriraj po oznaci", ReadMore: "Otvori objavu", Labels: "Oznake", Permalink: "Poveznica na ovu objavu",
	},
	"hu": {
		Title: "Újdonságok", New: "Új", Improved: "Továbbfejlesztve", Fixed: "Javítva", All: "Mind", Older: "Régebbi bejegyzések", Empty: "Itt még nincs semmi.",
		Gone: "Itt nincs semmi.", Skip: "Ugrás a tartalomra", Back: "Vissza az újdonságokhoz", Feed: "Atom-hírfolyam", PublishedOn: "Közzétéve",
		Filter: "Szűrés címke szerint", ReadMore: "Bejegyzés megnyitása", Labels: "Címkék", Permalink: "Hivatkozás erre a bejegyzésre",
	},
	"id": {
		Title: "Yang baru", New: "Baru", Improved: "Ditingkatkan", Fixed: "Diperbaiki", All: "Semua", Older: "Entri lama", Empty: "Belum ada apa pun di sini.",
		Gone: "Tidak ada apa pun di sini.", Skip: "Langsung ke konten", Back: "Kembali ke Yang baru", Feed: "Feed Atom", PublishedOn: "Diterbitkan pada",
		Filter: "Filter menurut label", ReadMore: "Buka entri", Labels: "Label", Permalink: "Tautan ke entri ini",
	},
	"it": {
		Title: "Novità", New: "Nuovo", Improved: "Migliorato", Fixed: "Corretto", All: "Tutti", Older: "Voci precedenti", Empty: "Non c'è ancora nulla qui.",
		Gone: "Qui non c'è nulla.", Skip: "Vai al contenuto", Back: "Torna alle novità", Feed: "Feed Atom", PublishedOn: "Pubblicato il",
		Filter: "Filtra per etichetta", ReadMore: "Apri la voce", Labels: "Etichette", Permalink: "Link a questa voce",
	},
	"ja": {
		Title: "新着情報", New: "新機能", Improved: "改善", Fixed: "修正", All: "すべて", Older: "以前の投稿", Empty: "まだ何もありません。",
		Gone: "ここには何もありません。", Skip: "本文へスキップ", Back: "新着情報に戻る", Feed: "Atom フィード", PublishedOn: "公開日",
		Filter: "ラベルで絞り込む", ReadMore: "投稿を開く", Labels: "ラベル", Permalink: "この投稿へのリンク",
	},
	"kn": {
		Title: "ಹೊಸದೇನಿದೆ", New: "ಹೊಸದು", Improved: "ಸುಧಾರಿಸಲಾಗಿದೆ", Fixed: "ಸರಿಪಡಿಸಲಾಗಿದೆ", All: "ಎಲ್ಲಾ", Older: "ಹಳೆಯ ನಮೂದುಗಳು", Empty: "ಇಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.",
		Gone: "ಇಲ್ಲಿ ಏನೂ ಇಲ್ಲ.", Skip: "ವಿಷಯಕ್ಕೆ ಹೋಗಿ", Back: "ಹೊಸದೇನಿದೆ ಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ", Feed: "Atom ಫೀಡ್", PublishedOn: "ಪ್ರಕಟಣೆಯ ದಿನಾಂಕ",
		Filter: "ಲೇಬಲ್ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ", ReadMore: "ನಮೂದನ್ನು ತೆರೆಯಿರಿ", Labels: "ಲೇಬಲ್‌ಗಳು", Permalink: "ಈ ನಮೂದಿನ ಲಿಂಕ್",
	},
	"ko": {
		Title: "새로운 소식", New: "신규", Improved: "개선됨", Fixed: "수정됨", All: "전체", Older: "이전 항목", Empty: "아직 아무것도 없습니다.",
		Gone: "여기에는 아무것도 없습니다.", Skip: "본문으로 건너뛰기", Back: "새로운 소식으로 돌아가기", Feed: "Atom 피드", PublishedOn: "게시일",
		Filter: "라벨로 필터링", ReadMore: "항목 열기", Labels: "라벨", Permalink: "이 항목의 링크",
	},
	"ml": {
		Title: "പുതിയതെന്താണ്", New: "പുതിയത്", Improved: "മെച്ചപ്പെടുത്തി", Fixed: "പരിഹരിച്ചു", All: "എല്ലാം", Older: "പഴയ കുറിപ്പുകൾ", Empty: "ഇവിടെ ഇതുവരെ ഒന്നുമില്ല.",
		Gone: "ഇവിടെ ഒന്നുമില്ല.", Skip: "ഉള്ളടക്കത്തിലേക്ക് പോകുക", Back: "പുതിയതെന്താണ് എന്നതിലേക്ക് മടങ്ങുക", Feed: "Atom ഫീഡ്", PublishedOn: "പ്രസിദ്ധീകരിച്ച തീയതി",
		Filter: "ലേബൽ അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യുക", ReadMore: "കുറിപ്പ് തുറക്കുക", Labels: "ലേബലുകൾ", Permalink: "ഈ കുറിപ്പിലേക്കുള്ള ലിങ്ക്",
	},
	"mr": {
		Title: "नवीन काय आहे", New: "नवीन", Improved: "सुधारले", Fixed: "दुरुस्त केले", All: "सर्व", Older: "जुन्या नोंदी", Empty: "इथे अजून काही नाही.",
		Gone: "इथे काही नाही.", Skip: "मजकुरावर जा", Back: "नवीन काय आहे वर परत जा", Feed: "Atom फीड", PublishedOn: "प्रकाशनाची तारीख",
		Filter: "लेबलनुसार फिल्टर करा", ReadMore: "नोंद उघडा", Labels: "लेबले", Permalink: "या नोंदीची लिंक",
	},
	"ms": {
		Title: "Yang terbaharu", New: "Baharu", Improved: "Dipertingkatkan", Fixed: "Dibetulkan", All: "Semua", Older: "Entri lama", Empty: "Belum ada apa-apa di sini.",
		Gone: "Tiada apa-apa di sini.", Skip: "Langkau ke kandungan", Back: "Kembali ke Yang terbaharu", Feed: "Suapan Atom", PublishedOn: "Diterbitkan pada",
		Filter: "Tapis mengikut label", ReadMore: "Buka entri", Labels: "Label", Permalink: "Pautan ke entri ini",
	},
	"nb": {
		Title: "Nytt", New: "Nytt", Improved: "Forbedret", Fixed: "Rettet", All: "Alle", Older: "Eldre innlegg", Empty: "Ingenting her ennå.",
		Gone: "Det er ingenting her.", Skip: "Hopp til innholdet", Back: "Tilbake til nytt", Feed: "Atom-feed", PublishedOn: "Publisert",
		Filter: "Filtrer etter etikett", ReadMore: "Åpne innlegget", Labels: "Etiketter", Permalink: "Lenke til dette innlegget",
	},
	"nl": {
		Title: "Nieuw", New: "Nieuw", Improved: "Verbeterd", Fixed: "Opgelost", All: "Alles", Older: "Oudere berichten", Empty: "Hier is nog niets.",
		Gone: "Er is hier niets.", Skip: "Naar de inhoud", Back: "Terug naar het nieuws", Feed: "Atom-feed", PublishedOn: "Gepubliceerd op",
		Filter: "Filteren op label", ReadMore: "Bericht openen", Labels: "Labels", Permalink: "Link naar dit bericht",
	},
	"or": {
		Title: "ନୂଆ କଣ ଅଛି", New: "ନୂଆ", Improved: "ଉନ୍ନତ", Fixed: "ସଂଶୋଧିତ", All: "ସବୁ", Older: "ପୁରୁଣା ଲେଖା", Empty: "ଏଠାରେ ଏପର୍ଯ୍ୟନ୍ତ କିଛି ନାହିଁ।",
		Gone: "ଏଠାରେ କିଛି ନାହିଁ।", Skip: "ବିଷୟବସ୍ତୁକୁ ଯାଆନ୍ତୁ", Back: "ନୂଆ କଣ ଅଛିକୁ ଫେରନ୍ତୁ", Feed: "Atom ଫିଡ୍", PublishedOn: "ପ୍ରକାଶନ ତାରିଖ",
		Filter: "ଲେବଲ୍ ଅନୁସାରେ ଫିଲ୍ଟର୍ କରନ୍ତୁ", ReadMore: "ଲେଖା ଖୋଲନ୍ତୁ", Labels: "ଲେବଲ୍", Permalink: "ଏହି ଲେଖାର ଲିଙ୍କ୍",
	},
	"pa": {
		Title: "ਨਵਾਂ ਕੀ ਹੈ", New: "ਨਵਾਂ", Improved: "ਸੁਧਾਰਿਆ", Fixed: "ਠੀਕ ਕੀਤਾ", All: "ਸਭ", Older: "ਪੁਰਾਣੀਆਂ ਐਂਟਰੀਆਂ", Empty: "ਇੱਥੇ ਹਾਲੇ ਕੁਝ ਨਹੀਂ।",
		Gone: "ਇੱਥੇ ਕੁਝ ਨਹੀਂ ਹੈ।", Skip: "ਸਮੱਗਰੀ 'ਤੇ ਜਾਓ", Back: "ਨਵਾਂ ਕੀ ਹੈ 'ਤੇ ਵਾਪਸ ਜਾਓ", Feed: "Atom ਫ਼ੀਡ", PublishedOn: "ਪ੍ਰਕਾਸ਼ਨ ਦੀ ਮਿਤੀ",
		Filter: "ਲੇਬਲ ਅਨੁਸਾਰ ਫਿਲਟਰ ਕਰੋ", ReadMore: "ਐਂਟਰੀ ਖੋਲ੍ਹੋ", Labels: "ਲੇਬਲ", Permalink: "ਇਸ ਐਂਟਰੀ ਦਾ ਲਿੰਕ",
	},
	"pl": {
		Title: "Nowości", New: "Nowość", Improved: "Ulepszono", Fixed: "Naprawiono", All: "Wszystko", Older: "Starsze wpisy", Empty: "Na razie nic tu nie ma.",
		Gone: "Nic tu nie ma.", Skip: "Przejdź do treści", Back: "Wróć do nowości", Feed: "Kanał Atom", PublishedOn: "Opublikowano",
		Filter: "Filtruj według etykiety", ReadMore: "Otwórz wpis", Labels: "Etykiety", Permalink: "Link do tego wpisu",
	},
	"pt-BR": {
		Title: "Novidades", New: "Novo", Improved: "Melhorado", Fixed: "Corrigido", All: "Todos", Older: "Publicações anteriores", Empty: "Ainda não há nada aqui.",
		Gone: "Não há nada aqui.", Skip: "Ir para o conteúdo", Back: "Voltar para Novidades", Feed: "Feed Atom", PublishedOn: "Publicado em",
		Filter: "Filtrar por etiqueta", ReadMore: "Abrir publicação", Labels: "Etiquetas", Permalink: "Link para esta publicação",
	},
	"pt-PT": {
		Title: "Novidades", New: "Novo", Improved: "Melhorado", Fixed: "Corrigido", All: "Todos", Older: "Publicações anteriores", Empty: "Ainda não há nada aqui.",
		Gone: "Não há nada aqui.", Skip: "Saltar para o conteúdo", Back: "Voltar às novidades", Feed: "Feed Atom", PublishedOn: "Publicado em",
		Filter: "Filtrar por etiqueta", ReadMore: "Abrir publicação", Labels: "Etiquetas", Permalink: "Ligação para esta publicação",
	},
	"ro": {
		Title: "Noutăți", New: "Nou", Improved: "Îmbunătățit", Fixed: "Remediat", All: "Toate", Older: "Noutăți mai vechi", Empty: "Nu este nimic aici încă.",
		Gone: "Nu este nimic aici.", Skip: "Sari la conținut", Back: "Înapoi la noutăți", Feed: "Flux Atom", PublishedOn: "Publicat la",
		Filter: "Filtrează după etichetă", ReadMore: "Deschide noutatea", Labels: "Etichete", Permalink: "Link către această noutate",
	},
	"ru": {
		Title: "Что нового", New: "Новое", Improved: "Улучшено", Fixed: "Исправлено", All: "Все", Older: "Более ранние записи", Empty: "Здесь пока ничего нет.",
		Gone: "Здесь ничего нет.", Skip: "Перейти к содержанию", Back: "Назад к новостям", Feed: "Лента Atom", PublishedOn: "Опубликовано",
		Filter: "Фильтр по метке", ReadMore: "Открыть запись", Labels: "Метки", Permalink: "Ссылка на эту запись",
	},
	"sk": {
		Title: "Novinky", New: "Nové", Improved: "Vylepšené", Fixed: "Opravené", All: "Všetko", Older: "Staršie záznamy", Empty: "Zatiaľ tu nič nie je.",
		Gone: "Nič tu nie je.", Skip: "Prejsť na obsah", Back: "Späť na novinky", Feed: "Kanál Atom", PublishedOn: "Zverejnené",
		Filter: "Filtrovať podľa štítka", ReadMore: "Otvoriť záznam", Labels: "Štítky", Permalink: "Odkaz na tento záznam",
	},
	"sl": {
		Title: "Novosti", New: "Novo", Improved: "Izboljšano", Fixed: "Popravljeno", All: "Vse", Older: "Starejši vnosi", Empty: "Tu še ni ničesar.",
		Gone: "Tukaj ni ničesar.", Skip: "Skoči na vsebino", Back: "Nazaj na novosti", Feed: "Vir Atom", PublishedOn: "Objavljeno",
		Filter: "Filtriraj po oznaki", ReadMore: "Odpri vnos", Labels: "Oznake", Permalink: "Povezava do tega vnosa",
	},
	"sv": {
		Title: "Nytt", New: "Nytt", Improved: "Förbättrat", Fixed: "Åtgärdat", All: "Alla", Older: "Äldre inlägg", Empty: "Inget här ännu.",
		Gone: "Det finns inget här.", Skip: "Hoppa till innehållet", Back: "Tillbaka till nyheterna", Feed: "Atom-flöde", PublishedOn: "Publicerat",
		Filter: "Filtrera efter etikett", ReadMore: "Öppna inlägget", Labels: "Etiketter", Permalink: "Länk till det här inlägget",
	},
	"ta": {
		Title: "புதியவை", New: "புதியது", Improved: "மேம்படுத்தப்பட்டது", Fixed: "சரிசெய்யப்பட்டது", All: "அனைத்தும்", Older: "பழைய பதிவுகள்", Empty: "இங்கே இன்னும் எதுவும் இல்லை.",
		Gone: "இங்கே எதுவும் இல்லை.", Skip: "உள்ளடக்கத்திற்குச் செல்", Back: "புதியவைக்குத் திரும்பு", Feed: "Atom ஃபீட்", PublishedOn: "வெளியிட்ட தேதி",
		Filter: "லேபிள் வாரியாக வடிகட்டு", ReadMore: "பதிவைத் திற", Labels: "லேபிள்கள்", Permalink: "இந்தப் பதிவுக்கான இணைப்பு",
	},
	"te": {
		Title: "కొత్తగా ఏముంది", New: "కొత్తది", Improved: "మెరుగుపరచబడింది", Fixed: "సరిచేయబడింది", All: "అన్నీ", Older: "పాత ఎంట్రీలు", Empty: "ఇక్కడ ఇంకా ఏమీ లేదు.",
		Gone: "ఇక్కడ ఏమీ లేదు.", Skip: "కంటెంట్‌కు వెళ్లండి", Back: "కొత్తగా ఏముందికి తిరిగి వెళ్లండి", Feed: "Atom ఫీడ్", PublishedOn: "ప్రచురించిన తేదీ",
		Filter: "లేబుల్ ప్రకారం ఫిల్టర్ చేయండి", ReadMore: "ఎంట్రీని తెరవండి", Labels: "లేబుల్‌లు", Permalink: "ఈ ఎంట్రీకి లింక్",
	},
	"th": {
		Title: "มีอะไรใหม่", New: "ใหม่", Improved: "ปรับปรุงแล้ว", Fixed: "แก้ไขแล้ว", All: "ทั้งหมด", Older: "รายการที่เก่ากว่า", Empty: "ยังไม่มีอะไรที่นี่",
		Gone: "ไม่มีอะไรที่นี่", Skip: "ข้ามไปยังเนื้อหา", Back: "กลับไปที่มีอะไรใหม่", Feed: "ฟีด Atom", PublishedOn: "เผยแพร่เมื่อ",
		Filter: "กรองตามป้ายกำกับ", ReadMore: "เปิดรายการ", Labels: "ป้ายกำกับ", Permalink: "ลิงก์ไปยังรายการนี้",
	},
	"uk": {
		Title: "Що нового", New: "Нове", Improved: "Покращено", Fixed: "Виправлено", All: "Усі", Older: "Старіші записи", Empty: "Тут поки нічого немає.",
		Gone: "Тут нічого немає.", Skip: "Перейти до вмісту", Back: "Назад до новин", Feed: "Стрічка Atom", PublishedOn: "Опубліковано",
		Filter: "Фільтр за міткою", ReadMore: "Відкрити запис", Labels: "Мітки", Permalink: "Посилання на цей запис",
	},
	"ur": {
		Title: "نیا کیا ہے", New: "نیا", Improved: "بہتر بنایا گیا", Fixed: "درست کیا گیا", All: "سب", Older: "پرانے اندراجات", Empty: "یہاں ابھی کچھ نہیں ہے۔",
		Gone: "یہاں کچھ نہیں ہے۔", Skip: "مواد پر جائیں", Back: "نیا کیا ہے پر واپس جائیں", Feed: "Atom فیڈ", PublishedOn: "اشاعت کی تاریخ",
		Filter: "لیبل کے لحاظ سے فلٹر کریں", ReadMore: "اندراج کھولیں", Labels: "لیبل", Permalink: "اس اندراج کا لنک",
	},
	"vi": {
		Title: "Có gì mới", New: "Mới", Improved: "Đã cải thiện", Fixed: "Đã sửa", All: "Tất cả", Older: "Mục cũ hơn", Empty: "Chưa có gì ở đây.",
		Gone: "Không có gì ở đây.", Skip: "Chuyển đến nội dung", Back: "Quay lại Có gì mới", Feed: "Nguồn cấp Atom", PublishedOn: "Ngày đăng",
		Filter: "Lọc theo nhãn", ReadMore: "Mở mục", Labels: "Nhãn", Permalink: "Liên kết đến mục này",
	},
	"zh-Hans": {
		Title: "新鲜事", New: "新增", Improved: "已改进", Fixed: "已修复", All: "全部", Older: "更早的内容", Empty: "这里还没有内容。",
		Gone: "这里什么都没有。", Skip: "跳到正文", Back: "返回新鲜事", Feed: "Atom 订阅源", PublishedOn: "发布于",
		Filter: "按标签筛选", ReadMore: "打开条目", Labels: "标签", Permalink: "此条目的链接",
	},
	"zh-Hant": {
		Title: "最新消息", New: "新增", Improved: "已改進", Fixed: "已修正", All: "全部", Older: "更早的內容", Empty: "這裡還沒有內容。",
		Gone: "這裡什麼都沒有。", Skip: "跳至內容", Back: "返回最新消息", Feed: "Atom 訂閱源", PublishedOn: "發布於",
		Filter: "依標籤篩選", ReadMore: "開啟項目", Labels: "標籤", Permalink: "此項目的連結",
	},
}

func changelogWordsFor(locale string) changelogWords {
	code, _ := publicLanguage(locale)
	return changelogLanguages[code]
}

func (w changelogWords) label(l string) string {
	switch l {
	case "new":
		return w.New
	case "improved":
		return w.Improved
	case "fixed":
		return w.Fixed
	}
	return l
}
