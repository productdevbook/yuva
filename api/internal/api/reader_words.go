package api

type ratingWords struct {
	Lang, Title, Question, Good, Bad, Comment, Send, Thanks, ThanksText, Already string
}

var ratingLanguages = map[string]ratingWords{
	"en": {
		Lang: "en", Title: "How did we do?", Question: "How was your conversation with %s?", Good: "Good", Bad: "Not good",
		Comment: "Anything you would like to add? (optional)", Send: "Send", Thanks: "Thank you!",
		ThanksText: "Your rating was sent to %s. You can close this page.", Already: "This conversation has already been rated. Thank you!",
	},
	"tr": {
		Lang: "tr", Title: "Nasıldık?", Question: "%s ile konuşmanız nasıldı?", Good: "İyi", Bad: "İyi değil",
		Comment: "Eklemek istediğiniz bir şey var mı? (isteğe bağlı)", Send: "Gönder", Thanks: "Teşekkürler!",
		ThanksText: "Değerlendirmeniz %s ekibine iletildi. Bu sayfayı kapatabilirsiniz.", Already: "Bu konuşma zaten değerlendirildi. Teşekkürler!",
	},
	"de": {
		Lang: "de", Title: "Wie waren wir?", Question: "Wie war Ihre Unterhaltung mit %s?", Good: "Gut", Bad: "Nicht gut",
		Comment: "Möchten Sie noch etwas hinzufügen? (optional)", Send: "Senden", Thanks: "Vielen Dank!",
		ThanksText: "Ihre Bewertung wurde an %s gesendet. Sie können diese Seite schließen.", Already: "Diese Unterhaltung wurde bereits bewertet. Vielen Dank!",
	},
	"ar": {
		Lang: "ar", Title: "كيف كانت تجربتك معنا؟", Question: "كيف كانت محادثتك مع %s؟", Good: "جيد", Bad: "سيئ", Comment: "هل تريد إضافة شيء؟ (اختياري)",
		Send: "إرسال", Thanks: "شكرًا لك!", ThanksText: "تم إرسال تقييمك إلى %s. يمكنك إغلاق هذه الصفحة.", Already: "سبق تقييم هذه المحادثة. شكرًا لك!",
	},
	"bn": {
		Lang: "bn", Title: "আমরা কেমন করলাম?", Question: "%s-এর সঙ্গে আপনার কথোপকথন কেমন ছিল?", Good: "ভালো", Bad: "ভালো না",
		Comment: "আর কিছু যোগ করতে চান? (ঐচ্ছিক)", Send: "পাঠান", Thanks: "ধন্যবাদ!",
		ThanksText: "আপনার মূল্যায়ন %s-এর কাছে পাঠানো হয়েছে। আপনি এই পৃষ্ঠাটি বন্ধ করতে পারেন।", Already: "এই কথোপকথনের মূল্যায়ন আগেই করা হয়েছে। ধন্যবাদ!",
	},
	"ca": {
		Lang: "ca", Title: "Com ho hem fet?", Question: "Com ha anat la conversa amb %s?", Good: "Bé", Bad: "No és bo",
		Comment: "Vols afegir res més? (opcional)", Send: "Envia", Thanks: "Gràcies!",
		ThanksText: "La teva valoració s'ha enviat a %s. Pots tancar aquesta pàgina.", Already: "Aquesta conversa ja s'ha valorat. Gràcies!",
	},
	"cs": {
		Lang: "cs", Title: "Jak jsme obstáli?", Question: "Jaká byla vaše konverzace s %s?", Good: "Dobré", Bad: "Špatné",
		Comment: "Chcete ještě něco dodat? (nepovinné)", Send: "Odeslat", Thanks: "Děkujeme!",
		ThanksText: "Vaše hodnocení bylo odesláno týmu %s. Tuto stránku můžete zavřít.", Already: "Tato konverzace už byla ohodnocena. Děkujeme!",
	},
	"da": {
		Lang: "da", Title: "Hvordan klarede vi os?", Question: "Hvordan var din samtale med %s?", Good: "Godt", Bad: "Ikke godt",
		Comment: "Er der noget, du vil tilføje? (valgfrit)", Send: "Send", Thanks: "Tak!",
		ThanksText: "Din vurdering er sendt til %s. Du kan lukke denne side.", Already: "Denne samtale er allerede vurderet. Tak!",
	},
	"el": {
		Lang: "el", Title: "Πώς τα πήγαμε;", Question: "Πώς ήταν η συνομιλία σας με %s;", Good: "Καλά", Bad: "Όχι καλό",
		Comment: "Θέλετε να προσθέσετε κάτι; (προαιρετικό)", Send: "Αποστολή", Thanks: "Ευχαριστούμε!",
		ThanksText: "Η αξιολόγησή σας στάλθηκε στην ομάδα %s. Μπορείτε να κλείσετε αυτή τη σελίδα.",
		Already:    "Αυτή η συνομιλία έχει ήδη αξιολογηθεί. Ευχαριστούμε!",
	},
	"es": {
		Lang: "es", Title: "¿Cómo lo hemos hecho?", Question: "¿Qué tal ha ido tu conversación con %s?", Good: "Bien", Bad: "Malo",
		Comment: "¿Quieres añadir algo? (opcional)", Send: "Enviar", Thanks: "¡Gracias!",
		ThanksText: "Tu valoración se ha enviado a %s. Puedes cerrar esta página.", Already: "Esta conversación ya se ha valorado. ¡Gracias!",
	},
	"es-MX": {
		Lang: "es-MX", Title: "¿Cómo lo hemos hecho?", Question: "¿Qué tal estuvo tu conversación con %s?", Good: "Bien", Bad: "Malo",
		Comment: "¿Quieres añadir algo? (opcional)", Send: "Enviar", Thanks: "¡Gracias!",
		ThanksText: "Tu calificación se envió a %s. Puedes cerrar esta página.", Already: "Esta conversación ya fue calificada. ¡Gracias!",
	},
	"fi": {
		Lang: "fi", Title: "Miten meni?", Question: "Millainen keskustelusi oli, kun vastassa oli %s?", Good: "Hyvä", Bad: "Ei hyvä",
		Comment: "Haluatko lisätä jotain? (valinnainen)", Send: "Lähetä", Thanks: "Kiitos!",
		ThanksText: "Arviosi on lähetetty, vastaanottaja: %s. Voit sulkea tämän sivun.", Already: "Tämä keskustelu on jo arvioitu. Kiitos!",
	},
	"fr": {
		Lang: "fr", Title: "Comment avons-nous fait ?", Question: "Comment s’est passée votre conversation avec %s ?", Good: "Bien", Bad: "Pas bien",
		Comment: "Souhaitez-vous ajouter quelque chose ? (facultatif)", Send: "Envoyer", Thanks: "Merci !",
		ThanksText: "Votre évaluation a été envoyée à %s. Vous pouvez fermer cette page.", Already: "Cette conversation a déjà été évaluée. Merci !",
	},
	"fr-CA": {
		Lang: "fr-CA", Title: "Comment avons-nous fait ?", Question: "Comment s’est passée votre conversation avec %s ?", Good: "Bien", Bad: "Pas bien",
		Comment: "Souhaitez-vous ajouter quelque chose ? (facultatif)", Send: "Envoyer", Thanks: "Merci !",
		ThanksText: "Votre évaluation a été envoyée à %s. Vous pouvez fermer cette page.", Already: "Cette conversation a déjà été évaluée. Merci !",
	},
	"gu": {
		Lang: "gu", Title: "અમે કેવું કર્યું?", Question: "%s સાથેની તમારી વાતચીત કેવી રહી?", Good: "સારું", Bad: "સારું નથી",
		Comment: "કંઈ ઉમેરવું છે? (વૈકલ્પિક)", Send: "મોકલો", Thanks: "આભાર!",
		ThanksText: "તમારું રેટિંગ %s ને મોકલવામાં આવ્યું છે. તમે આ પેજ બંધ કરી શકો છો.", Already: "આ વાતચીતને પહેલેથી રેટિંગ અપાયું છે. આભાર!",
	},
	"he": {
		Lang: "he", Title: "איך היינו?", Question: "איך הייתה השיחה שלכם עם %s?", Good: "טוב", Bad: "לא טוב", Comment: "רוצים להוסיף משהו? (אופציונלי)",
		Send: "שליחה", Thanks: "תודה!", ThanksText: "הדירוג שלכם נשלח אל %s. אפשר לסגור את העמוד הזה.", Already: "השיחה הזו כבר דורגה. תודה!",
	},
	"hi": {
		Lang: "hi", Title: "हमारी सेवा कैसी रही?", Question: "%s के साथ आपकी बातचीत कैसी रही?", Good: "अच्छा", Bad: "अच्छा नहीं",
		Comment: "कुछ जोड़ना चाहते हैं? (वैकल्पिक)", Send: "भेजें", Thanks: "धन्यवाद!",
		ThanksText: "आपकी रेटिंग %s को भेज दी गई है। आप यह पेज बंद कर सकते हैं।", Already: "इस बातचीत को पहले ही रेटिंग दी जा चुकी है। धन्यवाद!",
	},
	"hr": {
		Lang: "hr", Title: "Kako smo prošli?", Question: "Kakav je bio vaš razgovor s %s?", Good: "Dobro", Bad: "Nije dobro",
		Comment: "Želite li nešto dodati? (neobavezno)", Send: "Pošalji", Thanks: "Hvala!",
		ThanksText: "Vaša je ocjena poslana timu %s. Možete zatvoriti ovu stranicu.", Already: "Ovaj je razgovor već ocijenjen. Hvala!",
	},
	"hu": {
		Lang: "hu", Title: "Hogy sikerült?", Question: "Milyen volt a beszélgetése a(z) %s csapatával?", Good: "Jó", Bad: "Nem jó",
		Comment: "Szeretne hozzáfűzni valamit? (nem kötelező)", Send: "Küldés", Thanks: "Köszönjük!",
		ThanksText: "Az értékelését elküldtük a(z) %s csapatának. Bezárhatja ezt az oldalt.", Already: "Ezt a beszélgetést már értékelték. Köszönjük!",
	},
	"id": {
		Lang: "id", Title: "Bagaimana pelayanan kami?", Question: "Bagaimana percakapan Anda dengan %s?", Good: "Baik", Bad: "Kurang baik",
		Comment: "Ada yang ingin Anda tambahkan? (opsional)", Send: "Kirim", Thanks: "Terima kasih!",
		ThanksText: "Penilaian Anda sudah dikirim ke %s. Anda dapat menutup halaman ini.", Already: "Percakapan ini sudah dinilai. Terima kasih!",
	},
	"it": {
		Lang: "it", Title: "Come ci siamo comportati?", Question: "Com'è andata la tua conversazione con %s?", Good: "Bene", Bad: "Non buono",
		Comment: "Vuoi aggiungere qualcosa? (facoltativo)", Send: "Invia", Thanks: "Grazie!",
		ThanksText: "La tua valutazione è stata inviata a %s. Puoi chiudere questa pagina.", Already: "Questa conversazione è già stata valutata. Grazie!",
	},
	"ja": {
		Lang: "ja", Title: "いかがでしたか?", Question: "%s とのやり取りはいかがでしたか?", Good: "良い", Bad: "良くない", Comment: "ほかに伝えたいことはありますか?(任意)", Send: "送信",
		Thanks: "ありがとうございます。", ThanksText: "評価を %s に送信しました。このページは閉じてかまいません。", Already: "このやり取りはすでに評価されています。ありがとうございます。",
	},
	"kn": {
		Lang: "kn", Title: "ನಾವು ಹೇಗೆ ಮಾಡಿದೆವು?", Question: "%s ಜೊತೆಗಿನ ನಿಮ್ಮ ಸಂಭಾಷಣೆ ಹೇಗಿತ್ತು?", Good: "ಒಳ್ಳೆಯದು", Bad: "ಚೆನ್ನಾಗಿಲ್ಲ",
		Comment: "ಏನಾದರೂ ಸೇರಿಸಲು ಬಯಸುವಿರಾ? (ಐಚ್ಛಿಕ)", Send: "ಕಳುಹಿಸಿ", Thanks: "ಧನ್ಯವಾದಗಳು!",
		ThanksText: "ನಿಮ್ಮ ರೇಟಿಂಗ್ ಅನ್ನು %s ಗೆ ಕಳುಹಿಸಲಾಗಿದೆ. ನೀವು ಈ ಪುಟವನ್ನು ಮುಚ್ಚಬಹುದು.", Already: "ಈ ಸಂಭಾಷಣೆಗೆ ಈಗಾಗಲೇ ರೇಟಿಂಗ್ ನೀಡಲಾಗಿದೆ. ಧನ್ಯವಾದಗಳು!",
	},
	"ko": {
		Lang: "ko", Title: "어떠셨나요?", Question: "%s와(과)의 대화는 어떠셨나요?", Good: "좋음", Bad: "좋지 않음", Comment: "추가로 하실 말씀이 있나요? (선택 사항)", Send: "보내기",
		Thanks: "감사합니다!", ThanksText: "평가가 %s에 전달되었습니다. 이 페이지를 닫으셔도 됩니다.", Already: "이미 평가된 대화입니다. 감사합니다!",
	},
	"ml": {
		Lang: "ml", Title: "ഞങ്ങൾ എങ്ങനെയായിരുന്നു?", Question: "%s-മായുള്ള നിങ്ങളുടെ സംഭാഷണം എങ്ങനെയുണ്ടായിരുന്നു?", Good: "നല്ലത്", Bad: "നല്ലതല്ല",
		Comment: "എന്തെങ്കിലും ചേർക്കാനുണ്ടോ? (ഓപ്ഷണൽ)", Send: "അയയ്ക്കുക", Thanks: "നന്ദി!",
		ThanksText: "നിങ്ങളുടെ റേറ്റിംഗ് %s-ന് അയച്ചു. നിങ്ങൾക്ക് ഈ പേജ് അടയ്ക്കാം.", Already: "ഈ സംഭാഷണത്തിന് ഇതിനകം റേറ്റിംഗ് നൽകിയിട്ടുണ്ട്. നന്ദി!",
	},
	"mr": {
		Lang: "mr", Title: "आम्ही कसे होतो?", Question: "%s सोबतचे तुमचे संभाषण कसे होते?", Good: "चांगले", Bad: "चांगले नाही",
		Comment: "काही जोडायचे आहे का? (पर्यायी)", Send: "पाठवा", Thanks: "धन्यवाद!",
		ThanksText: "तुमचे मूल्यांकन %s ला पाठवले आहे. तुम्ही हे पान बंद करू शकता.", Already: "या संभाषणाचे मूल्यांकन आधीच झाले आहे. धन्यवाद!",
	},
	"ms": {
		Lang: "ms", Title: "Bagaimana perkhidmatan kami?", Question: "Bagaimanakah perbualan anda dengan %s?", Good: "Bagus", Bad: "Tidak bagus",
		Comment: "Ada apa-apa yang ingin anda tambah? (pilihan)", Send: "Hantar", Thanks: "Terima kasih!",
		ThanksText: "Penilaian anda telah dihantar kepada %s. Anda boleh menutup halaman ini.", Already: "Perbualan ini sudah dinilai. Terima kasih!",
	},
	"nb": {
		Lang: "nb", Title: "Hvordan gikk det?", Question: "Hvordan var samtalen din med %s?", Good: "Bra", Bad: "Ikke bra",
		Comment: "Vil du legge til noe? (valgfritt)", Send: "Send", Thanks: "Takk!", ThanksText: "Vurderingen din er sendt til %s. Du kan lukke denne siden.",
		Already: "Denne samtalen er allerede vurdert. Takk!",
	},
	"nl": {
		Lang: "nl", Title: "Hoe hebben we het gedaan?", Question: "Hoe was je gesprek met %s?", Good: "Goed", Bad: "Niet goed",
		Comment: "Wil je nog iets toevoegen? (optioneel)", Send: "Verstuur", Thanks: "Bedankt!",
		ThanksText: "Je beoordeling is naar %s gestuurd. Je kunt deze pagina sluiten.", Already: "Dit gesprek is al beoordeeld. Bedankt!",
	},
	"or": {
		Lang: "or", Title: "ଆମେ କେମିତି କଲୁ?", Question: "%s ସହ ଆପଣଙ୍କ ବାର୍ତ୍ତାଳାପ କେମିତି ଥିଲା?", Good: "ଭଲ", Bad: "ଭଲ ନୁହେଁ",
		Comment: "କିଛି ଯୋଡ଼ିବାକୁ ଚାହାଁନ୍ତି କି? (ଇଚ୍ଛାଧୀନ)", Send: "ପଠାନ୍ତୁ", Thanks: "ଧନ୍ୟବାଦ!",
		ThanksText: "ଆପଣଙ୍କ ମୂଲ୍ୟାୟନ %s କୁ ପଠାଯାଇଛି। ଆପଣ ଏହି ପୃଷ୍ଠା ବନ୍ଦ କରିପାରନ୍ତି।", Already: "ଏହି ବାର୍ତ୍ତାଳାପର ମୂଲ୍ୟାୟନ ପୂର୍ବରୁ ହୋଇସାରିଛି। ଧନ୍ୟବାଦ!",
	},
	"pa": {
		Lang: "pa", Title: "ਅਸੀਂ ਕਿਵੇਂ ਰਹੇ?", Question: "%s ਨਾਲ ਤੁਹਾਡੀ ਗੱਲਬਾਤ ਕਿਹੋ ਜਿਹੀ ਰਹੀ?", Good: "ਚੰਗਾ", Bad: "ਚੰਗਾ ਨਹੀਂ",
		Comment: "ਕੁਝ ਜੋੜਨਾ ਚਾਹੁੰਦੇ ਹੋ? (ਵਿਕਲਪਿਕ)", Send: "ਭੇਜੋ", Thanks: "ਧੰਨਵਾਦ!",
		ThanksText: "ਤੁਹਾਡੀ ਰੇਟਿੰਗ %s ਨੂੰ ਭੇਜ ਦਿੱਤੀ ਗਈ ਹੈ। ਤੁਸੀਂ ਇਹ ਪੰਨਾ ਬੰਦ ਕਰ ਸਕਦੇ ਹੋ।",
		Already:    "ਇਸ ਗੱਲਬਾਤ ਨੂੰ ਪਹਿਲਾਂ ਹੀ ਰੇਟਿੰਗ ਦਿੱਤੀ ਜਾ ਚੁੱਕੀ ਹੈ। ਧੰਨਵਾਦ!",
	},
	"pl": {
		Lang: "pl", Title: "Jak nam poszło?", Question: "Jak oceniasz rozmowę z %s?", Good: "Dobrze", Bad: "Słabo", Comment: "Chcesz coś dodać? (opcjonalnie)",
		Send: "Wyślij", Thanks: "Dziękujemy!", ThanksText: "Twoja ocena została wysłana do %s. Możesz zamknąć tę stronę.",
		Already: "Ta rozmowa została już oceniona. Dziękujemy!",
	},
	"pt-BR": {
		Lang: "pt-BR", Title: "Como nos saímos?", Question: "Como foi sua conversa com %s?", Good: "Bom", Bad: "Ruim",
		Comment: "Quer acrescentar algo? (opcional)", Send: "Enviar", Thanks: "Obrigado!",
		ThanksText: "Sua avaliação foi enviada para %s. Você pode fechar esta página.", Already: "Esta conversa já foi avaliada. Obrigado!",
	},
	"pt-PT": {
		Lang: "pt-PT", Title: "Como nos saímos?", Question: "Como correu a sua conversa com %s?", Good: "Bom", Bad: "Mau",
		Comment: "Quer acrescentar alguma coisa? (opcional)", Send: "Enviar", Thanks: "Obrigado!",
		ThanksText: "A sua avaliação foi enviada para %s. Pode fechar esta página.", Already: "Esta conversa já foi avaliada. Obrigado!",
	},
	"ro": {
		Lang: "ro", Title: "Cum ne-am descurcat?", Question: "Cum a fost conversația ta cu %s?", Good: "Bine", Bad: "Nu e bine",
		Comment: "Vrei să adaugi ceva? (opțional)", Send: "Trimite", Thanks: "Mulțumim!",
		ThanksText: "Evaluarea ta a fost trimisă către %s. Poți închide această pagină.", Already: "Această conversație a fost deja evaluată. Mulțumim!",
	},
	"ru": {
		Lang: "ru", Title: "Как мы справились?", Question: "Как прошёл ваш разговор с %s?", Good: "Хорошо", Bad: "Плохо",
		Comment: "Хотите что-нибудь добавить? (необязательно)", Send: "Отправить", Thanks: "Спасибо!",
		ThanksText: "Ваша оценка отправлена: %s. Эту страницу можно закрыть.", Already: "Этот разговор уже оценён. Спасибо!",
	},
	"sk": {
		Lang: "sk", Title: "Ako sme obstáli?", Question: "Aká bola vaša konverzácia s %s?", Good: "Dobré", Bad: "Zlé",
		Comment: "Chcete ešte niečo doplniť? (nepovinné)", Send: "Odoslať", Thanks: "Ďakujeme!",
		ThanksText: "Vaše hodnotenie bolo odoslané tímu %s. Túto stránku môžete zavrieť.", Already: "Táto konverzácia už bola ohodnotená. Ďakujeme!",
	},
	"sl": {
		Lang: "sl", Title: "Kako smo se odrezali?", Question: "Kako je potekal vaš pogovor z %s?", Good: "Dobro", Bad: "Ni dobro",
		Comment: "Želite kaj dodati? (neobvezno)", Send: "Pošlji", Thanks: "Hvala!",
		ThanksText: "Vaša ocena je bila poslana ekipi %s. To stran lahko zaprete.", Already: "Ta pogovor je že ocenjen. Hvala!",
	},
	"sv": {
		Lang: "sv", Title: "Hur gick det?", Question: "Hur var din konversation med %s?", Good: "Bra", Bad: "Inte bra",
		Comment: "Vill du lägga till något? (valfritt)", Send: "Skicka", Thanks: "Tack!",
		ThanksText: "Ditt omdöme har skickats till %s. Du kan stänga den här sidan.", Already: "Den här konversationen har redan fått ett omdöme. Tack!",
	},
	"ta": {
		Lang: "ta", Title: "நாங்கள் எப்படிச் செய்தோம்?", Question: "%s உடனான உங்கள் உரையாடல் எப்படி இருந்தது?", Good: "நன்று", Bad: "நன்றாக இல்லை",
		Comment: "ஏதாவது சேர்க்க விரும்புகிறீர்களா? (விருப்பம்)", Send: "அனுப்பு", Thanks: "நன்றி!",
		ThanksText: "உங்கள் மதிப்பீடு %s குழுவுக்கு அனுப்பப்பட்டது. இந்தப் பக்கத்தை மூடலாம்.", Already: "இந்த உரையாடல் ஏற்கெனவே மதிப்பிடப்பட்டுள்ளது. நன்றி!",
	},
	"te": {
		Lang: "te", Title: "మేము ఎలా చేశాము?", Question: "%s తో మీ సంభాషణ ఎలా ఉంది?", Good: "బాగుంది", Bad: "బాగోలేదు",
		Comment: "ఏదైనా జోడించాలనుకుంటున్నారా? (ఐచ్ఛికం)", Send: "పంపండి", Thanks: "ధన్యవాదాలు!",
		ThanksText: "మీ రేటింగ్ %s కు పంపబడింది. మీరు ఈ పేజీని మూసివేయవచ్చు.", Already: "ఈ సంభాషణకు ఇప్పటికే రేటింగ్ ఇవ్వబడింది. ధన్యవాదాలు!",
	},
	"th": {
		Lang: "th", Title: "เราทำได้ดีแค่ไหน", Question: "การสนทนาของคุณกับ %s เป็นอย่างไรบ้าง", Good: "ดี", Bad: "ไม่ดี",
		Comment: "ต้องการเพิ่มเติมอะไรไหม (ไม่บังคับ)", Send: "ส่ง", Thanks: "ขอบคุณ!", ThanksText: "ส่งคะแนนของคุณให้ %s แล้ว คุณปิดหน้านี้ได้",
		Already: "การสนทนานี้ได้รับการให้คะแนนแล้ว ขอบคุณ!",
	},
	"uk": {
		Lang: "uk", Title: "Як ми впоралися?", Question: "Як пройшла ваша розмова з %s?", Good: "Добре", Bad: "Погано",
		Comment: "Хочете щось додати? (необов’язково)", Send: "Надіслати", Thanks: "Дякуємо!",
		ThanksText: "Вашу оцінку надіслано: %s. Цю сторінку можна закрити.", Already: "Цю розмову вже оцінено. Дякуємо!",
	},
	"ur": {
		Lang: "ur", Title: "ہم نے کیسا کام کیا؟", Question: "%s کے ساتھ آپ کی گفتگو کیسی رہی؟", Good: "اچھا", Bad: "اچھا نہیں",
		Comment: "کچھ شامل کرنا چاہتے ہیں؟ (اختیاری)", Send: "بھیجیں", Thanks: "شکریہ!",
		ThanksText: "آپ کی ریٹنگ %s کو بھیج دی گئی ہے۔ آپ یہ صفحہ بند کر سکتے ہیں۔", Already: "اس گفتگو کی ریٹنگ پہلے ہی دی جا چکی ہے۔ شکریہ!",
	},
	"vi": {
		Lang: "vi", Title: "Chúng tôi phục vụ thế nào?", Question: "Cuộc trò chuyện của bạn với %s thế nào?", Good: "Tốt", Bad: "Chưa tốt",
		Comment: "Bạn muốn bổ sung gì không? (không bắt buộc)", Send: "Gửi", Thanks: "Cảm ơn bạn!",
		ThanksText: "Đánh giá của bạn đã được gửi tới %s. Bạn có thể đóng trang này.", Already: "Cuộc trò chuyện này đã được đánh giá. Cảm ơn bạn!",
	},
	"zh-Hans": {
		Lang: "zh-Hans", Title: "我们做得怎么样?", Question: "您与 %s 的对话感觉如何？", Good: "好", Bad: "不好", Comment: "还有什么想补充的吗?(选填)", Send: "发送", Thanks: "谢谢！",
		ThanksText: "您的评价已发送给 %s。您可以关闭此页面。", Already: "此对话已评价过。谢谢！",
	},
	"zh-Hant": {
		Lang: "zh-Hant", Title: "我們表現得如何?", Question: "您與 %s 的對話感覺如何？", Good: "好", Bad: "不好", Comment: "還有什麼想補充的嗎?(選填)", Send: "傳送", Thanks: "謝謝！",
		ThanksText: "您的評價已傳送給 %s。您可以關閉此頁面。", Already: "此對話已評價過。謝謝！",
	},
}

func (w ratingWords) Dir() string { return publicDirection(w.Lang) }

func ratingWordsFor(locale string) ratingWords {
	code, _ := publicLanguage(locale)
	return ratingLanguages[code]
}

type unsubscribeWords struct {
	Lang, Title, Question, Button, Done string
}

var unsubscribeLanguages = map[string]unsubscribeWords{
	"en": {Lang: "en", Title: "Stop e-mails about this thread", Question: "You follow “%s”. Stop getting e-mails about new replies there?", Button: "Stop following", Done: "You no longer follow this thread."},
	"tr": {Lang: "tr", Title: "Bu konuyla ilgili e-postaları durdurun", Question: "“%s” konusunu takip ediyorsunuz. Yeni yanıtlar için e-posta almayı bırakmak istiyor musunuz?", Button: "Takibi bırak", Done: "Bu konuyu artık takip etmiyorsunuz."},
	"de": {Lang: "de", Title: "Keine E-Mails mehr zu diesem Thema", Question: "Sie folgen „%s“. Keine E-Mails mehr zu neuen Antworten erhalten?", Button: "Nicht mehr folgen", Done: "Sie folgen diesem Thema nicht mehr."},
	"ar": {
		Lang: "ar", Title: "إيقاف رسائل هذا الموضوع", Question: "أنت تتابع «%s». هل تريد التوقف عن تلقي رسائل عن الردود الجديدة فيه؟",
		Button: "إلغاء المتابعة", Done: "لم تعد تتابع هذا الموضوع.",
	},
	"bn": {
		Lang: "bn", Title: "এই আলোচনার ইমেইল বন্ধ করুন", Question: "আপনি “%s” অনুসরণ করছেন। সেখানে নতুন উত্তরের ইমেইল পাওয়া বন্ধ করবেন?",
		Button: "অনুসরণ বন্ধ করুন", Done: "আপনি আর এই আলোচনা অনুসরণ করছেন না।",
	},
	"ca": {
		Lang: "ca", Title: "Atura els correus sobre aquest fil", Question: "Segueixes «%s». Vols deixar de rebre correus sobre les respostes noves?",
		Button: "Deixa de seguir", Done: "Ja no segueixes aquest fil.",
	},
	"cs": {
		Lang: "cs", Title: "Zastavit e-maily o tomto vlákně", Question: "Sledujete „%s“. Nechcete už dostávat e-maily o nových odpovědích?",
		Button: "Přestat sledovat", Done: "Toto vlákno už nesledujete.",
	},
	"da": {
		Lang: "da", Title: "Stop mails om denne tråd", Question: "Du følger “%s”. Vil du ikke længere have mails om nye svar der?",
		Button: "Følg ikke længere", Done: "Du følger ikke længere denne tråd.",
	},
	"el": {
		Lang: "el", Title: "Διακοπή email για αυτή τη συζήτηση",
		Question: "Παρακολουθείτε τη συζήτηση «%s». Θέλετε να μη λαμβάνετε πλέον email για νέες απαντήσεις;", Button: "Διακοπή παρακολούθησης",
		Done: "Δεν παρακολουθείτε πλέον αυτή τη συζήτηση.",
	},
	"es": {
		Lang: "es", Title: "Dejar de recibir correos sobre este hilo", Question: "Sigues «%s». ¿Quieres dejar de recibir correos sobre las respuestas nuevas?",
		Button: "Dejar de seguir", Done: "Ya no sigues este hilo.",
	},
	"es-MX": {
		Lang: "es-MX", Title: "Dejar de recibir correos sobre este hilo",
		Question: "Sigues “%s”. ¿Quieres dejar de recibir correos sobre las respuestas nuevas?", Button: "Dejar de seguir", Done: "Ya no sigues este hilo.",
	},
	"fi": {
		Lang: "fi", Title: "Lopeta tämän ketjun sähköpostit", Question: "Seuraat ketjua “%s”. Haluatko lopettaa sähköpostit uusista vastauksista?",
		Button: "Lopeta seuraaminen", Done: "Et enää seuraa tätä ketjua.",
	},
	"fr": {
		Lang: "fr", Title: "Ne plus recevoir d’e-mails sur ce fil", Question: "Vous suivez « %s ». Ne plus recevoir d’e-mails sur les nouvelles réponses ?",
		Button: "Ne plus suivre", Done: "Vous ne suivez plus ce fil.",
	},
	"fr-CA": {
		Lang: "fr-CA", Title: "Ne plus recevoir de courriels sur ce fil",
		Question: "Vous suivez « %s ». Ne plus recevoir de courriels sur les nouvelles réponses ?", Button: "Ne plus suivre",
		Done: "Vous ne suivez plus ce fil.",
	},
	"gu": {
		Lang: "gu", Title: "આ ચર્ચાના ઈમેલ બંધ કરો", Question: "તમે “%s” ફોલો કરો છો. ત્યાંના નવા જવાબોના ઈમેલ મેળવવાનું બંધ કરવું છે?",
		Button: "ફોલો કરવાનું બંધ કરો", Done: "તમે હવે આ ચર્ચા ફોલો કરતા નથી.",
	},
	"he": {
		Lang: "he", Title: "הפסקת אימיילים על השרשור הזה", Question: "אתם עוקבים אחרי „%s”. להפסיק לקבל אימיילים על תשובות חדשות?", Button: "הפסקת המעקב",
		Done: "אתם כבר לא עוקבים אחרי השרשור הזה.",
	},
	"hi": {
		Lang: "hi", Title: "इस चर्चा के ईमेल बंद करें", Question: "आप “%s” को फ़ॉलो करते हैं। वहाँ के नए जवाबों के ईमेल पाना बंद करें?",
		Button: "फ़ॉलो करना बंद करें", Done: "आप अब इस चर्चा को फ़ॉलो नहीं करते।",
	},
	"hr": {
		Lang: "hr", Title: "Zaustavi e-poruke o ovoj raspravi", Question: "Pratite „%s”. Želite li prestati primati e-poruke o novim odgovorima?",
		Button: "Prestani pratiti", Done: "Više ne pratite ovu raspravu.",
	},
	"hu": {
		Lang: "hu", Title: "E-mailek leállítása erről a témáról", Question: "Ön követi ezt: „%s”. Ne kapjon több e-mailt az új válaszokról?",
		Button: "Követés leállítása", Done: "Már nem követi ezt a témát.",
	},
	"id": {
		Lang: "id", Title: "Hentikan e-mail tentang utas ini", Question: "Anda mengikuti “%s”. Berhenti menerima e-mail tentang balasan baru di sana?",
		Button: "Berhenti mengikuti", Done: "Anda tidak lagi mengikuti utas ini.",
	},
	"it": {
		Lang: "it", Title: "Non ricevere più e-mail su questa discussione", Question: "Segui «%s». Vuoi smettere di ricevere e-mail sulle nuove risposte?",
		Button: "Smetti di seguire", Done: "Non segui più questa discussione.",
	},
	"ja": {
		Lang: "ja", Title: "このスレッドのメールを停止する", Question: "「%s」をフォローしています。新しい返信のメールを停止しますか?", Button: "フォローをやめる", Done: "このスレッドのフォローを解除しました。",
	},
	"kn": {
		Lang: "kn", Title: "ಈ ಚರ್ಚೆಯ ಇಮೇಲ್‌ಗಳನ್ನು ನಿಲ್ಲಿಸಿ", Question: "ನೀವು “%s” ಅನುಸರಿಸುತ್ತಿದ್ದೀರಿ. ಅಲ್ಲಿನ ಹೊಸ ಉತ್ತರಗಳ ಇಮೇಲ್‌ಗಳನ್ನು ನಿಲ್ಲಿಸಬೇಕೇ?",
		Button: "ಅನುಸರಿಸುವುದನ್ನು ನಿಲ್ಲಿಸಿ", Done: "ನೀವು ಈಗ ಈ ಚರ್ಚೆಯನ್ನು ಅನುಸರಿಸುತ್ತಿಲ್ಲ.",
	},
	"ko": {
		Lang: "ko", Title: "이 스레드의 이메일 그만 받기", Question: "“%s”을(를) 팔로우 중입니다. 새 답변 이메일을 그만 받으시겠어요?", Button: "팔로우 취소", Done: "더 이상 이 스레드를 팔로우하지 않습니다.",
	},
	"ml": {
		Lang: "ml", Title: "ഈ ചർച്ചയെക്കുറിച്ചുള്ള ഇമെയിലുകൾ നിർത്തുക",
		Question: "നിങ്ങൾ “%s” പിന്തുടരുന്നു. അവിടത്തെ പുതിയ മറുപടികളെക്കുറിച്ചുള്ള ഇമെയിലുകൾ നിർത്തണോ?", Button: "പിന്തുടരുന്നത് നിർത്തുക",
		Done: "നിങ്ങൾ ഇനി ഈ ചർച്ച പിന്തുടരുന്നില്ല.",
	},
	"mr": {
		Lang: "mr", Title: "या चर्चेचे ईमेल थांबवा", Question: "तुम्ही “%s” फॉलो करत आहात. तिथल्या नवीन उत्तरांचे ईमेल थांबवायचे का?",
		Button: "फॉलो करणे थांबवा", Done: "तुम्ही आता ही चर्चा फॉलो करत नाही.",
	},
	"ms": {
		Lang: "ms", Title: "Hentikan e-mel tentang perbincangan ini", Question: "Anda mengikuti “%s”. Berhenti menerima e-mel tentang balasan baharu di situ?",
		Button: "Berhenti mengikuti", Done: "Anda tidak lagi mengikuti perbincangan ini.",
	},
	"nb": {
		Lang: "nb", Title: "Stopp e-post om denne tråden", Question: "Du følger «%s». Vil du slutte å få e-post om nye svar der?", Button: "Slutt å følge",
		Done: "Du følger ikke lenger denne tråden.",
	},
	"nl": {
		Lang: "nl", Title: "Geen e-mails meer over dit onderwerp", Question: "Je volgt “%s”. Geen e-mails meer krijgen over nieuwe antwoorden daar?",
		Button: "Niet meer volgen", Done: "Je volgt dit onderwerp niet meer.",
	},
	"or": {
		Lang: "or", Title: "ଏହି ଆଲୋଚନାର ଇମେଲ୍ ବନ୍ଦ କରନ୍ତୁ", Question: "ଆପଣ “%s” ଅନୁସରଣ କରୁଛନ୍ତି। ସେଠାରେ ନୂଆ ଉତ୍ତର ବିଷୟରେ ଇମେଲ୍ ପାଇବା ବନ୍ଦ କରିବେ କି?",
		Button: "ଅନୁସରଣ ବନ୍ଦ କରନ୍ତୁ", Done: "ଆପଣ ଆଉ ଏହି ଆଲୋଚନା ଅନୁସରଣ କରୁନାହାଁନ୍ତି।",
	},
	"pa": {
		Lang: "pa", Title: "ਇਸ ਚਰਚਾ ਦੀਆਂ ਈਮੇਲਾਂ ਬੰਦ ਕਰੋ", Question: "ਤੁਸੀਂ “%s” ਨੂੰ ਫਾਲੋ ਕਰਦੇ ਹੋ। ਉੱਥੇ ਨਵੇਂ ਜਵਾਬਾਂ ਦੀਆਂ ਈਮੇਲਾਂ ਬੰਦ ਕਰਨੀਆਂ ਹਨ?",
		Button: "ਫਾਲੋ ਕਰਨਾ ਬੰਦ ਕਰੋ", Done: "ਤੁਸੀਂ ਹੁਣ ਇਸ ਚਰਚਾ ਨੂੰ ਫਾਲੋ ਨਹੀਂ ਕਰਦੇ।",
	},
	"pl": {
		Lang: "pl", Title: "Wyłącz e-maile o tym wątku", Question: "Obserwujesz „%s”. Nie chcesz już otrzymywać e-maili o nowych odpowiedziach?",
		Button: "Przestań obserwować", Done: "Nie obserwujesz już tego wątku.",
	},
	"pt-BR": {
		Lang: "pt-BR", Title: "Parar os e-mails sobre esta discussão", Question: "Você segue “%s”. Quer parar de receber e-mails sobre novas respostas?",
		Button: "Deixar de seguir", Done: "Você não segue mais esta discussão.",
	},
	"pt-PT": {
		Lang: "pt-PT", Title: "Parar os e-mails sobre esta discussão", Question: "Segue «%s». Quer deixar de receber e-mails sobre novas respostas?",
		Button: "Deixar de seguir", Done: "Já não segue esta discussão.",
	},
	"ro": {
		Lang: "ro", Title: "Oprește e-mailurile despre această discuție", Question: "Urmărești „%s”. Nu mai vrei e-mailuri despre răspunsurile noi?",
		Button: "Nu mai urmări", Done: "Nu mai urmărești această discuție.",
	},
	"ru": {
		Lang: "ru", Title: "Отключить письма об этом обсуждении", Question: "Вы следите за обсуждением «%s». Больше не получать писем о новых ответах?",
		Button: "Не следить", Done: "Вы больше не следите за этим обсуждением.",
	},
	"sk": {
		Lang: "sk", Title: "Zastaviť e-maily o tomto vlákne", Question: "Sledujete „%s“. Nechcete už dostávať e-maily o nových odpovediach?",
		Button: "Prestať sledovať", Done: "Toto vlákno už nesledujete.",
	},
	"sl": {
		Lang: "sl", Title: "Ustavi e-pošto o tej razpravi", Question: "Sledite »%s«. Ne želite več prejemati e-pošte o novih odgovorih?",
		Button: "Prenehaj slediti", Done: "Tej razpravi ne sledite več.",
	},
	"sv": {
		Lang: "sv", Title: "Stoppa e-post om den här tråden", Question: "Du följer ”%s”. Vill du sluta få e-post om nya svar där?", Button: "Sluta följa",
		Done: "Du följer inte längre den här tråden.",
	},
	"ta": {
		Lang: "ta", Title: "இந்த விவாதம் பற்றிய மின்னஞ்சல்களை நிறுத்துங்கள்",
		Question: "நீங்கள் “%s” விவாதத்தைப் பின்தொடர்கிறீர்கள். புதிய பதில்கள் பற்றிய மின்னஞ்சல்களை நிறுத்தவா?", Button: "பின்தொடர்வதை நிறுத்து",
		Done: "இந்த விவாதத்தை இனி நீங்கள் பின்தொடரவில்லை.",
	},
	"te": {
		Lang: "te", Title: "ఈ చర్చ గురించిన ఇమెయిల్‌లను ఆపండి", Question: "మీరు “%s” ను ఫాలో అవుతున్నారు. అక్కడి కొత్త సమాధానాల ఇమెయిల్‌లను ఆపాలా?",
		Button: "ఫాలో అవడం ఆపండి", Done: "మీరు ఇకపై ఈ చర్చను ఫాలో అవడం లేదు.",
	},
	"th": {
		Lang: "th", Title: "หยุดรับอีเมลเกี่ยวกับกระทู้นี้", Question: "คุณกำลังติดตาม “%s” ต้องการหยุดรับอีเมลเกี่ยวกับคำตอบใหม่หรือไม่",
		Button: "เลิกติดตาม", Done: "คุณไม่ได้ติดตามกระทู้นี้แล้ว",
	},
	"uk": {
		Lang: "uk", Title: "Вимкнути листи про це обговорення", Question: "Ви стежите за обговоренням «%s». Більше не отримувати листів про нові відповіді?",
		Button: "Не стежити", Done: "Ви більше не стежите за цим обговоренням.",
	},
	"ur": {
		Lang: "ur", Title: "اس بحث کی ای میلز بند کریں", Question: "آپ “%s” کو فالو کر رہے ہیں۔ کیا وہاں نئے جوابات کی ای میلز بند کر دی جائیں؟",
		Button: "فالو کرنا بند کریں", Done: "آپ اب اس بحث کو فالو نہیں کر رہے۔",
	},
	"vi": {
		Lang: "vi", Title: "Dừng email về chủ đề này", Question: "Bạn đang theo dõi “%s”. Bạn muốn ngừng nhận email về các phản hồi mới ở đó?",
		Button: "Bỏ theo dõi", Done: "Bạn không còn theo dõi chủ đề này.",
	},
	"zh-Hans": {
		Lang: "zh-Hans", Title: "停止接收此讨论的邮件", Question: "您正在关注“%s”。要停止接收新回复的邮件吗？", Button: "取消关注", Done: "您已不再关注此讨论。",
	},
	"zh-Hant": {
		Lang: "zh-Hant", Title: "停止接收此討論的郵件", Question: "您正在追蹤「%s」。要停止接收新回覆的郵件嗎？", Button: "取消追蹤", Done: "您已不再追蹤此討論。",
	},
}

func (w unsubscribeWords) Dir() string { return publicDirection(w.Lang) }

func unsubscribeWordsFor(locale string) unsubscribeWords {
	code, _ := publicLanguage(locale)
	return unsubscribeLanguages[code]
}

type confirmWords struct {
	Lang, Title, Text, Button, GoneTitle, GoneText, DoneTitle, DoneText string
}

var confirmLanguages = map[string]confirmWords{
	"en": {
		Lang: "en", Title: "Confirm your e-mail address", Text: "Confirm that replies for %s may be linked to your conversations.", Button: "Confirm",
		GoneTitle: "Link expired", GoneText: "This confirmation link is no longer valid. Leave your address in the chat again to get a new one.",
		DoneTitle: "Address confirmed", DoneText: "Thank you. You can close this page.",
	},
	"tr": {
		Lang: "tr", Title: "E-posta adresinizi onaylayın", Text: "%s için gelen yanıtların konuşmalarınıza bağlanabileceğini onaylayın.", Button: "Onayla",
		GoneTitle: "Bağlantının süresi doldu", GoneText: "Bu onay bağlantısı artık geçerli değil. Yenisini almak için adresinizi sohbette yeniden bırakın.",
		DoneTitle: "Adres onaylandı", DoneText: "Teşekkürler. Bu sayfayı kapatabilirsiniz.",
	},
	"de": {
		Lang: "de", Title: "Bestätigen Sie Ihre E-Mail-Adresse",
		Text: "Bestätigen Sie, dass Antworten für %s mit Ihren Unterhaltungen verknüpft werden dürfen.", Button: "Bestätigen", GoneTitle: "Link abgelaufen",
		GoneText:  "Dieser Bestätigungslink ist nicht mehr gültig. Hinterlassen Sie Ihre Adresse erneut im Chat, um einen neuen zu erhalten.",
		DoneTitle: "Adresse bestätigt", DoneText: "Vielen Dank. Sie können diese Seite schließen.",
	},
	"ar": {
		Lang: "ar", Title: "أكّد عنوان بريدك الإلكتروني", Text: "أكّد أنه يمكن ربط الردود المرسلة إلى %s بمحادثاتك.", Button: "تأكيد",
		GoneTitle: "انتهت صلاحية الرابط", GoneText: "لم يعد رابط التأكيد هذا صالحًا. اترك عنوانك في الدردشة مرة أخرى للحصول على رابط جديد.",
		DoneTitle: "تم تأكيد العنوان", DoneText: "شكرًا لك. يمكنك إغلاق هذه الصفحة.",
	},
	"bn": {
		Lang: "bn", Title: "আপনার ইমেইল ঠিকানা নিশ্চিত করুন", Text: "নিশ্চিত করুন যে %s ঠিকানার উত্তরগুলো আপনার কথোপকথনের সঙ্গে যুক্ত করা যাবে।",
		Button: "নিশ্চিত করুন", GoneTitle: "লিংকের মেয়াদ শেষ", GoneText: "এই নিশ্চিতকরণ লিংকটি আর কার্যকর নেই। নতুন লিংক পেতে চ্যাটে আবার আপনার ঠিকানা দিন।",
		DoneTitle: "ঠিকানা নিশ্চিত হয়েছে", DoneText: "ধন্যবাদ। আপনি এই পৃষ্ঠাটি বন্ধ করতে পারেন।",
	},
	"ca": {
		Lang: "ca", Title: "Confirma la teva adreça electrònica", Text: "Confirma que les respostes per a %s es poden vincular a les teves converses.",
		Button: "Confirma", GoneTitle: "L'enllaç ha caducat",
		GoneText: "Aquest enllaç de confirmació ja no és vàlid. Torna a deixar la teva adreça al xat per rebre'n un de nou.", DoneTitle: "Adreça confirmada",
		DoneText: "Gràcies. Pots tancar aquesta pàgina.",
	},
	"cs": {
		Lang: "cs", Title: "Potvrďte svou e-mailovou adresu", Text: "Potvrďte, že odpovědi pro %s smějí být propojeny s vašimi konverzacemi.",
		Button: "Potvrdit", GoneTitle: "Platnost odkazu vypršela",
		GoneText: "Tento potvrzovací odkaz už není platný. Zadejte svou adresu v chatu znovu a dostanete nový.", DoneTitle: "Adresa potvrzena",
		DoneText: "Děkujeme. Tuto stránku můžete zavřít.",
	},
	"da": {
		Lang: "da", Title: "Bekræft din e-mailadresse", Text: "Bekræft, at svar til %s må knyttes til dine samtaler.", Button: "Bekræft",
		GoneTitle: "Linket er udløbet", GoneText: "Dette bekræftelseslink er ikke længere gyldigt. Skriv din adresse i chatten igen for at få et nyt.",
		DoneTitle: "Adressen er bekræftet", DoneText: "Tak. Du kan lukke denne side.",
	},
	"el": {
		Lang: "el", Title: "Επιβεβαιώστε τη διεύθυνση email σας", Text: "Επιβεβαιώστε ότι οι απαντήσεις για %s μπορούν να συνδεθούν με τις συνομιλίες σας.",
		Button: "Επιβεβαίωση", GoneTitle: "Ο σύνδεσμος έληξε",
		GoneText:  "Αυτός ο σύνδεσμος επιβεβαίωσης δεν ισχύει πλέον. Αφήστε ξανά τη διεύθυνσή σας στη συνομιλία για να λάβετε νέο.",
		DoneTitle: "Η διεύθυνση επιβεβαιώθηκε", DoneText: "Ευχαριστούμε. Μπορείτε να κλείσετε αυτή τη σελίδα.",
	},
	"es": {
		Lang: "es", Title: "Confirma tu correo electrónico", Text: "Confirma que las respuestas para %s pueden vincularse a tus conversaciones.",
		Button: "Confirmar", GoneTitle: "El enlace ha caducado",
		GoneText: "Este enlace de confirmación ya no es válido. Vuelve a dejar tu dirección en el chat para recibir otro.", DoneTitle: "Dirección confirmada",
		DoneText: "Gracias. Puedes cerrar esta página.",
	},
	"es-MX": {
		Lang: "es-MX", Title: "Confirma tu correo electrónico", Text: "Confirma que las respuestas para %s pueden vincularse a tus conversaciones.",
		Button: "Confirmar", GoneTitle: "El enlace venció",
		GoneText: "Este enlace de confirmación ya no es válido. Vuelve a dejar tu dirección en el chat para recibir otro.", DoneTitle: "Dirección confirmada",
		DoneText: "Gracias. Puedes cerrar esta página.",
	},
	"fi": {
		Lang: "fi", Title: "Vahvista sähköpostiosoitteesi", Text: "Vahvista, että osoitteen %s vastaukset saa liittää keskusteluihisi.", Button: "Vahvista",
		GoneTitle: "Linkki on vanhentunut", GoneText: "Tämä vahvistuslinkki ei ole enää voimassa. Jätä osoitteesi chatiin uudelleen, niin saat uuden.",
		DoneTitle: "Osoite vahvistettu", DoneText: "Kiitos. Voit sulkea tämän sivun.",
	},
	"fr": {
		Lang: "fr", Title: "Confirmez votre adresse e-mail", Text: "Confirmez que les réponses destinées à %s peuvent être associées à vos conversations.",
		Button: "Confirmer", GoneTitle: "Lien expiré",
		GoneText:  "Ce lien de confirmation n’est plus valable. Laissez à nouveau votre adresse dans le chat pour en recevoir un autre.",
		DoneTitle: "Adresse confirmée", DoneText: "Merci. Vous pouvez fermer cette page.",
	},
	"fr-CA": {
		Lang: "fr-CA", Title: "Confirmez votre adresse courriel",
		Text: "Confirmez que les réponses destinées à %s peuvent être associées à vos conversations.", Button: "Confirmer", GoneTitle: "Lien expiré",
		GoneText:  "Ce lien de confirmation n’est plus valable. Laissez à nouveau votre adresse dans le clavardage pour en recevoir un autre.",
		DoneTitle: "Adresse confirmée", DoneText: "Merci. Vous pouvez fermer cette page.",
	},
	"gu": {
		Lang: "gu", Title: "તમારા ઈમેલ સરનામાની પુષ્ટિ કરો", Text: "પુષ્ટિ કરો કે %s માટેના જવાબો તમારી વાતચીતો સાથે જોડી શકાય.", Button: "પુષ્ટિ કરો",
		GoneTitle: "લિંકની મુદત પૂરી થઈ", GoneText: "આ પુષ્ટિની લિંક હવે માન્ય નથી. નવી લિંક મેળવવા ચેટમાં ફરી તમારું સરનામું આપો.",
		DoneTitle: "સરનામાની પુષ્ટિ થઈ", DoneText: "આભાર. તમે આ પેજ બંધ કરી શકો છો.",
	},
	"he": {
		Lang: "he", Title: "אשרו את כתובת האימייל שלכם", Text: "אשרו שאפשר לקשר תשובות עבור %s לשיחות שלכם.", Button: "אישור", GoneTitle: "פג תוקף הקישור",
		GoneText: "קישור האישור הזה כבר לא בתוקף. השאירו שוב את הכתובת שלכם בצ׳אט כדי לקבל קישור חדש.", DoneTitle: "הכתובת אושרה",
		DoneText: "תודה. אפשר לסגור את העמוד הזה.",
	},
	"hi": {
		Lang: "hi", Title: "अपने ईमेल पते की पुष्टि करें", Text: "पुष्टि करें कि %s के जवाब आपकी बातचीत से जोड़े जा सकते हैं।", Button: "पुष्टि करें",
		GoneTitle: "लिंक की समय-सीमा समाप्त", GoneText: "यह पुष्टि लिंक अब मान्य नहीं है। नया लिंक पाने के लिए चैट में अपना पता फिर से दें।",
		DoneTitle: "पते की पुष्टि हो गई", DoneText: "धन्यवाद। आप यह पेज बंद कर सकते हैं।",
	},
	"hr": {
		Lang: "hr", Title: "Potvrdite svoju e-adresu", Text: "Potvrdite da se odgovori za %s smiju povezati s vašim razgovorima.", Button: "Potvrdi",
		GoneTitle: "Poveznica je istekla", GoneText: "Ova poveznica za potvrdu više nije valjana. Ponovno ostavite svoju adresu u chatu da biste dobili novu.",
		DoneTitle: "Adresa je potvrđena", DoneText: "Hvala. Možete zatvoriti ovu stranicu.",
	},
	"hu": {
		Lang: "hu", Title: "Erősítse meg az e-mail-címét", Text: "Erősítse meg, hogy a(z) %s címre küldött válaszok összekapcsolhatók a beszélgetéseivel.",
		Button: "Megerősítés", GoneTitle: "A hivatkozás lejárt",
		GoneText: "Ez a megerősítő hivatkozás már nem érvényes. Adja meg újra a címét a csevegésben, hogy újat kapjon.", DoneTitle: "A cím megerősítve",
		DoneText: "Köszönjük. Bezárhatja ezt az oldalt.",
	},
	"id": {
		Lang: "id", Title: "Konfirmasi alamat e-mail Anda", Text: "Konfirmasikan bahwa balasan untuk %s boleh ditautkan ke percakapan Anda.",
		Button: "Konfirmasi", GoneTitle: "Tautan kedaluwarsa",
		GoneText:  "Tautan konfirmasi ini sudah tidak berlaku. Tinggalkan lagi alamat Anda di chat untuk mendapatkan yang baru.",
		DoneTitle: "Alamat dikonfirmasi", DoneText: "Terima kasih. Anda dapat menutup halaman ini.",
	},
	"it": {
		Lang: "it", Title: "Conferma il tuo indirizzo e-mail", Text: "Conferma che le risposte per %s possono essere collegate alle tue conversazioni.",
		Button: "Conferma", GoneTitle: "Link scaduto",
		GoneText:  "Questo link di conferma non è più valido. Lascia di nuovo il tuo indirizzo nella chat per riceverne uno nuovo.",
		DoneTitle: "Indirizzo confermato", DoneText: "Grazie. Puoi chiudere questa pagina.",
	},
	"ja": {
		Lang: "ja", Title: "メールアドレスを確認してください", Text: "%s 宛ての返信を、あなたの会話に関連付けてよいことを確認してください。", Button: "確認する", GoneTitle: "リンクの有効期限が切れています",
		GoneText: "この確認リンクは無効になりました。新しいリンクを受け取るには、チャットでもう一度アドレスを入力してください。", DoneTitle: "アドレスを確認しました", DoneText: "ありがとうございます。このページは閉じてかまいません。",
	},
	"kn": {
		Lang: "kn", Title: "ನಿಮ್ಮ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ದೃಢೀಕರಿಸಿ", Text: "%s ಗೆ ಬರುವ ಉತ್ತರಗಳನ್ನು ನಿಮ್ಮ ಸಂಭಾಷಣೆಗಳಿಗೆ ಜೋಡಿಸಬಹುದೆಂದು ದೃಢೀಕರಿಸಿ.", Button: "ದೃಢೀಕರಿಸಿ",
		GoneTitle: "ಲಿಂಕ್‌ನ ಅವಧಿ ಮುಗಿದಿದೆ", GoneText: "ಈ ದೃಢೀಕರಣ ಲಿಂಕ್ ಈಗ ಮಾನ್ಯವಾಗಿಲ್ಲ. ಹೊಸದನ್ನು ಪಡೆಯಲು ಚಾಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ ವಿಳಾಸವನ್ನು ಮತ್ತೆ ನೀಡಿ.",
		DoneTitle: "ವಿಳಾಸ ದೃಢೀಕರಿಸಲಾಗಿದೆ", DoneText: "ಧನ್ಯವಾದಗಳು. ನೀವು ಈ ಪುಟವನ್ನು ಮುಚ್ಚಬಹುದು.",
	},
	"ko": {
		Lang: "ko", Title: "이메일 주소를 확인해 주세요", Text: "%s 주소로 온 답변을 내 대화에 연결해도 되는지 확인해 주세요.", Button: "확인", GoneTitle: "링크 만료됨",
		GoneText: "이 확인 링크는 더 이상 유효하지 않습니다. 새 링크를 받으려면 채팅에 주소를 다시 남겨 주세요.", DoneTitle: "주소가 확인되었습니다", DoneText: "감사합니다. 이 페이지를 닫으셔도 됩니다.",
	},
	"ml": {
		Lang: "ml", Title: "നിങ്ങളുടെ ഇമെയിൽ വിലാസം സ്ഥിരീകരിക്കുക",
		Text: "%s എന്നതിനുള്ള മറുപടികൾ നിങ്ങളുടെ സംഭാഷണങ്ങളുമായി ബന്ധിപ്പിക്കാമെന്ന് സ്ഥിരീകരിക്കുക.", Button: "സ്ഥിരീകരിക്കുക",
		GoneTitle: "ലിങ്കിന്റെ കാലാവധി കഴിഞ്ഞു", GoneText: "ഈ സ്ഥിരീകരണ ലിങ്ക് ഇനി സാധുവല്ല. പുതിയത് ലഭിക്കാൻ ചാറ്റിൽ നിങ്ങളുടെ വിലാസം വീണ്ടും നൽകുക.",
		DoneTitle: "വിലാസം സ്ഥിരീകരിച്ചു", DoneText: "നന്ദി. നിങ്ങൾക്ക് ഈ പേജ് അടയ്ക്കാം.",
	},
	"mr": {
		Lang: "mr", Title: "तुमच्या ईमेल पत्त्याची पुष्टी करा", Text: "%s साठीची उत्तरे तुमच्या संभाषणांशी जोडता येतील याची पुष्टी करा.", Button: "पुष्टी करा",
		GoneTitle: "लिंकची मुदत संपली", GoneText: "ही पुष्टीची लिंक आता वैध नाही. नवीन लिंक मिळवण्यासाठी चॅटमध्ये तुमचा पत्ता पुन्हा द्या.",
		DoneTitle: "पत्त्याची पुष्टी झाली", DoneText: "धन्यवाद. तुम्ही हे पान बंद करू शकता.",
	},
	"ms": {
		Lang: "ms", Title: "Sahkan alamat e-mel anda", Text: "Sahkan bahawa balasan untuk %s boleh dipautkan kepada perbualan anda.", Button: "Sahkan",
		GoneTitle: "Pautan tamat tempoh",
		GoneText:  "Pautan pengesahan ini tidak lagi sah. Berikan alamat anda dalam sembang sekali lagi untuk mendapatkan pautan baharu.",
		DoneTitle: "Alamat disahkan", DoneText: "Terima kasih. Anda boleh menutup halaman ini.",
	},
	"nb": {
		Lang: "nb", Title: "Bekreft e-postadressen din", Text: "Bekreft at svar til %s kan knyttes til samtalene dine.", Button: "Bekreft",
		GoneTitle: "Lenken er utløpt", GoneText: "Denne bekreftelseslenken er ikke lenger gyldig. Legg igjen adressen din i chatten på nytt for å få en ny.",
		DoneTitle: "Adressen er bekreftet", DoneText: "Takk. Du kan lukke denne siden.",
	},
	"nl": {
		Lang: "nl", Title: "Bevestig je e-mailadres", Text: "Bevestig dat antwoorden voor %s aan je gesprekken gekoppeld mogen worden.", Button: "Bevestigen",
		GoneTitle: "Link verlopen", GoneText: "Deze bevestigingslink is niet meer geldig. Laat je adres opnieuw achter in de chat om een nieuwe te krijgen.",
		DoneTitle: "Adres bevestigd", DoneText: "Bedankt. Je kunt deze pagina sluiten.",
	},
	"or": {
		Lang: "or", Title: "ଆପଣଙ୍କ ଇମେଲ୍ ଠିକଣା ନିଶ୍ଚିତ କରନ୍ତୁ", Text: "%s ପାଇଁ ଉତ୍ତରଗୁଡ଼ିକ ଆପଣଙ୍କ ବାର୍ତ୍ତାଳାପ ସହ ଯୋଡ଼ାଯାଇପାରିବ ବୋଲି ନିଶ୍ଚିତ କରନ୍ତୁ।",
		Button: "ନିଶ୍ଚିତ କରନ୍ତୁ", GoneTitle: "ଲିଙ୍କର ସମୟସୀମା ସରିଯାଇଛି",
		GoneText: "ଏହି ନିଶ୍ଚିତକରଣ ଲିଙ୍କ୍ ଆଉ ବୈଧ ନୁହେଁ। ନୂଆ ଲିଙ୍କ୍ ପାଇବାକୁ ଚାଟ୍‌ରେ ପୁଣି ଆପଣଙ୍କ ଠିକଣା ଦିଅନ୍ତୁ।", DoneTitle: "ଠିକଣା ନିଶ୍ଚିତ ହୋଇଛି",
		DoneText: "ଧନ୍ୟବାଦ। ଆପଣ ଏହି ପୃଷ୍ଠା ବନ୍ଦ କରିପାରନ୍ତି।",
	},
	"pa": {
		Lang: "pa", Title: "ਆਪਣੇ ਈਮੇਲ ਪਤੇ ਦੀ ਪੁਸ਼ਟੀ ਕਰੋ", Text: "ਪੁਸ਼ਟੀ ਕਰੋ ਕਿ %s ਲਈ ਜਵਾਬ ਤੁਹਾਡੀਆਂ ਗੱਲਬਾਤਾਂ ਨਾਲ ਜੋੜੇ ਜਾ ਸਕਦੇ ਹਨ।", Button: "ਪੁਸ਼ਟੀ ਕਰੋ",
		GoneTitle: "ਲਿੰਕ ਦੀ ਮਿਆਦ ਪੁੱਗ ਗਈ", GoneText: "ਇਹ ਪੁਸ਼ਟੀ ਲਿੰਕ ਹੁਣ ਵੈਧ ਨਹੀਂ ਹੈ। ਨਵਾਂ ਲਿੰਕ ਲੈਣ ਲਈ ਚੈਟ ਵਿੱਚ ਆਪਣਾ ਪਤਾ ਦੁਬਾਰਾ ਦਿਓ।",
		DoneTitle: "ਪਤੇ ਦੀ ਪੁਸ਼ਟੀ ਹੋ ਗਈ", DoneText: "ਧੰਨਵਾਦ। ਤੁਸੀਂ ਇਹ ਪੰਨਾ ਬੰਦ ਕਰ ਸਕਦੇ ਹੋ।",
	},
	"pl": {
		Lang: "pl", Title: "Potwierdź swój adres e-mail", Text: "Potwierdź, że odpowiedzi dla %s mogą być powiązane z Twoimi rozmowami.", Button: "Potwierdź",
		GoneTitle: "Link wygasł", GoneText: "Ten link potwierdzający nie jest już ważny. Podaj ponownie swój adres na czacie, aby otrzymać nowy.",
		DoneTitle: "Adres potwierdzony", DoneText: "Dziękujemy. Możesz zamknąć tę stronę.",
	},
	"pt-BR": {
		Lang: "pt-BR", Title: "Confirme seu endereço de e-mail", Text: "Confirme que as respostas para %s podem ser vinculadas às suas conversas.",
		Button: "Confirmar", GoneTitle: "Link expirado",
		GoneText: "Este link de confirmação não é mais válido. Deixe seu endereço no chat novamente para receber um novo.", DoneTitle: "Endereço confirmado",
		DoneText: "Obrigado. Você pode fechar esta página.",
	},
	"pt-PT": {
		Lang: "pt-PT", Title: "Confirme o seu endereço de e-mail", Text: "Confirme que as respostas para %s podem ser associadas às suas conversas.",
		Button: "Confirmar", GoneTitle: "Ligação expirada",
		GoneText:  "Esta ligação de confirmação já não é válida. Deixe novamente o seu endereço no chat para receber uma nova.",
		DoneTitle: "Endereço confirmado", DoneText: "Obrigado. Pode fechar esta página.",
	},
	"ro": {
		Lang: "ro", Title: "Confirmă-ți adresa de e-mail", Text: "Confirmă că răspunsurile pentru %s pot fi asociate conversațiilor tale.", Button: "Confirmă",
		GoneTitle: "Link expirat", GoneText: "Acest link de confirmare nu mai este valabil. Lasă-ți din nou adresa în chat ca să primești altul.",
		DoneTitle: "Adresă confirmată", DoneText: "Mulțumim. Poți închide această pagină.",
	},
	"ru": {
		Lang: "ru", Title: "Подтвердите адрес e-mail", Text: "Подтвердите, что ответы для %s можно связать с вашими разговорами.", Button: "Подтвердить",
		GoneTitle: "Срок действия ссылки истёк",
		GoneText:  "Эта ссылка для подтверждения больше не действует. Оставьте свой адрес в чате ещё раз, чтобы получить новую.",
		DoneTitle: "Адрес подтверждён", DoneText: "Спасибо. Эту страницу можно закрыть.",
	},
	"sk": {
		Lang: "sk", Title: "Potvrďte svoju e-mailovú adresu", Text: "Potvrďte, že odpovede pre %s sa môžu prepojiť s vašimi konverzáciami.",
		Button: "Potvrdiť", GoneTitle: "Platnosť odkazu vypršala",
		GoneText: "Tento potvrdzovací odkaz už nie je platný. Zadajte svoju adresu v chate znova a dostanete nový.", DoneTitle: "Adresa potvrdená",
		DoneText: "Ďakujeme. Túto stránku môžete zavrieť.",
	},
	"sl": {
		Lang: "sl", Title: "Potrdite svoj e-poštni naslov", Text: "Potrdite, da se odgovori za %s lahko povežejo z vašimi pogovori.", Button: "Potrdi",
		GoneTitle: "Povezava je potekla", GoneText: "Ta potrditvena povezava ni več veljavna. Za novo znova vpišite svoj naslov v klepet.",
		DoneTitle: "Naslov potrjen", DoneText: "Hvala. To stran lahko zaprete.",
	},
	"sv": {
		Lang: "sv", Title: "Bekräfta din e-postadress", Text: "Bekräfta att svar till %s får kopplas till dina konversationer.", Button: "Bekräfta",
		GoneTitle: "Länken har gått ut", GoneText: "Den här bekräftelselänken gäller inte längre. Lämna din adress i chatten igen för att få en ny.",
		DoneTitle: "Adressen är bekräftad", DoneText: "Tack. Du kan stänga den här sidan.",
	},
	"ta": {
		Lang: "ta", Title: "உங்கள் மின்னஞ்சல் முகவரியை உறுதிப்படுத்துங்கள்",
		Text: "%s முகவரிக்கான பதில்களை உங்கள் உரையாடல்களுடன் இணைக்கலாம் என்பதை உறுதிப்படுத்துங்கள்.", Button: "உறுதிப்படுத்து",
		GoneTitle: "இணைப்பு காலாவதியானது", GoneText: "இந்த உறுதிப்படுத்தல் இணைப்பு இனி செல்லாது. புதியதைப் பெற அரட்டையில் உங்கள் முகவரியை மீண்டும் கொடுங்கள்.",
		DoneTitle: "முகவரி உறுதிப்படுத்தப்பட்டது", DoneText: "நன்றி. இந்தப் பக்கத்தை மூடலாம்.",
	},
	"te": {
		Lang: "te", Title: "మీ ఇమెయిల్ చిరునామాను నిర్ధారించండి", Text: "%s కు వచ్చే సమాధానాలను మీ సంభాషణలకు జోడించవచ్చని నిర్ధారించండి.",
		Button: "నిర్ధారించండి", GoneTitle: "లింక్ గడువు ముగిసింది",
		GoneText: "ఈ నిర్ధారణ లింక్ ఇకపై చెల్లదు. కొత్తది పొందడానికి చాట్‌లో మీ చిరునామాను మళ్లీ ఇవ్వండి.", DoneTitle: "చిరునామా నిర్ధారించబడింది",
		DoneText: "ధన్యవాదాలు. మీరు ఈ పేజీని మూసివేయవచ్చు.",
	},
	"th": {
		Lang: "th", Title: "ยืนยันอีเมลของคุณ", Text: "ยืนยันว่าเชื่อมโยงคำตอบสำหรับ %s กับการสนทนาของคุณได้", Button: "ยืนยัน", GoneTitle: "ลิงก์หมดอายุ",
		GoneText: "ลิงก์ยืนยันนี้ใช้ไม่ได้แล้ว กรอกอีเมลของคุณในแชทอีกครั้งเพื่อรับลิงก์ใหม่", DoneTitle: "ยืนยันอีเมลแล้ว",
		DoneText: "ขอบคุณ คุณปิดหน้านี้ได้",
	},
	"uk": {
		Lang: "uk", Title: "Підтвердьте свою електронну адресу", Text: "Підтвердьте, що відповіді для %s можна пов’язати з вашими розмовами.",
		Button: "Підтвердити", GoneTitle: "Термін дії посилання минув",
		GoneText: "Це посилання для підтвердження більше не дійсне. Залиште свою адресу в чаті ще раз, щоб отримати нове.", DoneTitle: "Адресу підтверджено",
		DoneText: "Дякуємо. Цю сторінку можна закрити.",
	},
	"ur": {
		Lang: "ur", Title: "اپنے ای میل پتے کی تصدیق کریں", Text: "تصدیق کریں کہ %s کے جوابات آپ کی گفتگو سے جوڑے جا سکتے ہیں۔", Button: "تصدیق کریں",
		GoneTitle: "لنک کی میعاد ختم ہو گئی", GoneText: "یہ تصدیقی لنک اب کارآمد نہیں رہا۔ نیا لنک حاصل کرنے کے لیے چیٹ میں اپنا پتہ دوبارہ دیں۔",
		DoneTitle: "پتے کی تصدیق ہو گئی", DoneText: "شکریہ۔ آپ یہ صفحہ بند کر سکتے ہیں۔",
	},
	"vi": {
		Lang: "vi", Title: "Xác nhận địa chỉ email của bạn", Text: "Xác nhận rằng các phản hồi cho %s có thể được liên kết với cuộc trò chuyện của bạn.",
		Button: "Xác nhận", GoneTitle: "Liên kết đã hết hạn",
		GoneText:  "Liên kết xác nhận này không còn hiệu lực. Hãy để lại địa chỉ của bạn trong khung chat một lần nữa để nhận liên kết mới.",
		DoneTitle: "Đã xác nhận địa chỉ", DoneText: "Cảm ơn bạn. Bạn có thể đóng trang này.",
	},
	"zh-Hans": {
		Lang: "zh-Hans", Title: "确认您的电子邮件地址", Text: "请确认发给 %s 的回复可以关联到您的对话。", Button: "确认", GoneTitle: "链接已过期", GoneText: "此确认链接已失效。请在聊天中再次留下您的地址以获取新链接。",
		DoneTitle: "地址已确认", DoneText: "谢谢。您可以关闭此页面。",
	},
	"zh-Hant": {
		Lang: "zh-Hant", Title: "確認您的電子郵件地址", Text: "請確認寄給 %s 的回覆可以連結到您的對話。", Button: "確認", GoneTitle: "連結已過期", GoneText: "此確認連結已失效。請在聊天中再次留下您的地址以取得新連結。",
		DoneTitle: "地址已確認", DoneText: "謝謝。您可以關閉此頁面。",
	},
}

func (w confirmWords) Dir() string { return publicDirection(w.Lang) }

func confirmWordsFor(locale string) confirmWords {
	code, _ := publicLanguage(locale)
	return confirmLanguages[code]
}
