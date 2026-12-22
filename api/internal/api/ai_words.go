package api

// aiNotice is what the customer reads when the AI agent hands over: while the team is there, and outside business
// hours.
type aiNotice struct{ Open, Closed string }

var aiNotices = map[string]aiNotice{
	"en":      {"I've passed this to the team. A person will answer here.", "The team is away right now. A person will answer here when they are back."},
	"ar":      {"لقد حوّلت محادثتك إلى الفريق. سيجيبك شخص هنا.", "الفريق غير متاح الآن. سيجيبك شخص هنا عند عودته."},
	"bn":      {"আমি এটি টিমের কাছে পাঠিয়ে দিয়েছি। একজন ব্যক্তি এখানে উত্তর দেবেন।", "টিম এখন উপস্থিত নেই। ফিরে এলে একজন ব্যক্তি এখানে উত্তর দেবেন।"},
	"ca":      {"Ho he passat a l'equip. Una persona us respondrà aquí.", "L'equip no hi és ara mateix. Una persona us respondrà aquí quan torni."},
	"cs":      {"Předáno týmu. Odpoví vám tady člověk.", "Tým teď není k dispozici. Až se vrátí, odpoví vám tady člověk."},
	"da":      {"Jeg har givet det videre til teamet. En person svarer her.", "Teamet er ikke til stede lige nu. En person svarer her, når de er tilbage."},
	"de":      {"Ich habe das an das Team weitergegeben. Eine Person antwortet Ihnen hier.", "Das Team ist gerade nicht da. Eine Person antwortet Ihnen hier, sobald es zurück ist."},
	"el":      {"Το προώθησα στην ομάδα. Θα σας απαντήσει εδώ ένας άνθρωπος.", "Η ομάδα λείπει αυτή τη στιγμή. Θα σας απαντήσει εδώ ένας άνθρωπος όταν επιστρέψει."},
	"es":      {"He pasado esto al equipo. Una persona le responderá aquí.", "El equipo no está disponible ahora. Una persona le responderá aquí cuando vuelva."},
	"es-MX":   {"Pasé esto al equipo. Una persona le responderá aquí.", "El equipo no está disponible en este momento. Una persona le responderá aquí cuando regrese."},
	"fi":      {"Välitin tämän tiimille. Ihminen vastaa sinulle täällä.", "Tiimi ei ole nyt paikalla. Ihminen vastaa sinulle täällä, kun tiimi palaa."},
	"fr":      {"J'ai transmis votre demande à l'équipe. Une personne vous répondra ici.", "L'équipe est absente pour le moment. Une personne vous répondra ici à son retour."},
	"fr-CA":   {"J'ai transmis votre demande à l'équipe. Une personne vous répondra ici.", "L'équipe est absente en ce moment. Une personne vous répondra ici à son retour."},
	"gu":      {"મેં આ ટીમને સોંપ્યું છે. એક વ્યક્તિ અહીં જવાબ આપશે.", "ટીમ હમણાં ઉપલબ્ધ નથી. તેઓ પાછા આવશે ત્યારે એક વ્યક્તિ અહીં જવાબ આપશે."},
	"he":      {"העברתי את זה לצוות. אדם יענה לך כאן.", "הצוות לא זמין כרגע. אדם יענה לך כאן כשהצוות יחזור."},
	"hi":      {"यह टीम को सौंप दिया गया है। एक व्यक्ति यहीं जवाब देगा।", "टीम अभी उपलब्ध नहीं है। उनके लौटने पर एक व्यक्ति यहीं जवाब देगा।"},
	"hr":      {"Ovo je proslijeđeno timu. Osoba će vam odgovoriti ovdje.", "Tim trenutačno nije dostupan. Osoba će vam odgovoriti ovdje kad se vrati."},
	"hu":      {"Továbbítottam a csapatnak. Itt egy munkatárs fog válaszolni.", "A csapat most nem elérhető. Itt egy munkatárs fog válaszolni, amikor visszatértek."},
	"id":      {"Saya sudah meneruskan ini ke tim. Seseorang akan menjawab di sini.", "Tim sedang tidak di tempat. Seseorang akan menjawab di sini saat mereka kembali."},
	"it":      {"Ho passato la richiesta al team. Una persona le risponderà qui.", "Il team al momento non è disponibile. Una persona le risponderà qui al suo ritorno."},
	"ja":      {"チームに引き継ぎました。担当者がこちらで回答します。", "ただいまチームは不在です。戻り次第、担当者がこちらで回答します。"},
	"kn":      {"ನಾನು ಇದನ್ನು ತಂಡಕ್ಕೆ ವರ್ಗಾಯಿಸಿದ್ದೇನೆ. ಒಬ್ಬ ವ್ಯಕ್ತಿ ಇಲ್ಲಿ ಉತ್ತರಿಸುತ್ತಾರೆ.", "ತಂಡ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ಅವರು ಹಿಂತಿರುಗಿದಾಗ ಒಬ್ಬ ವ್ಯಕ್ತಿ ಇಲ್ಲಿ ಉತ್ತರಿಸುತ್ತಾರೆ."},
	"ko":      {"팀에 전달했습니다. 담당자가 여기에서 답변해 드립니다.", "지금은 팀이 자리에 없습니다. 돌아오면 담당자가 여기에서 답변해 드립니다."},
	"ml":      {"ഞാൻ ഇത് ടീമിന് കൈമാറി. ഒരു വ്യക്തി ഇവിടെ മറുപടി നൽകും.", "ടീം ഇപ്പോൾ ലഭ്യമല്ല. അവർ തിരിച്ചെത്തുമ്പോൾ ഒരു വ്യക്തി ഇവിടെ മറുപടി നൽകും."},
	"mr":      {"मी हे टीमकडे सोपवले आहे. एक व्यक्ती इथे उत्तर देईल.", "टीम सध्या उपलब्ध नाही. ते परत आल्यावर एक व्यक्ती इथे उत्तर देईल."},
	"ms":      {"Saya telah menyerahkan perkara ini kepada pasukan. Seseorang akan menjawab di sini.", "Pasukan tiada buat masa ini. Seseorang akan menjawab di sini apabila mereka kembali."},
	"nb":      {"Jeg har sendt dette videre til teamet. En person svarer her.", "Teamet er ikke til stede akkurat nå. En person svarer her når de er tilbake."},
	"nl":      {"Ik heb dit doorgegeven aan het team. Een medewerker antwoordt hier.", "Het team is nu niet aanwezig. Een medewerker antwoordt hier zodra het team terug is."},
	"or":      {"ମୁଁ ଏହାକୁ ଟିମ୍‌କୁ ପଠାଇଦେଇଛି। ଜଣେ ବ୍ୟକ୍ତି ଏଠାରେ ଉତ୍ତର ଦେବେ।", "ଟିମ୍ ବର୍ତ୍ତମାନ ଉପଲବ୍ଧ ନାହିଁ। ସେମାନେ ଫେରିଲେ ଜଣେ ବ୍ୟକ୍ତି ଏଠାରେ ଉତ୍ତର ଦେବେ।"},
	"pa":      {"ਮੈਂ ਇਹ ਟੀਮ ਨੂੰ ਸੌਂਪ ਦਿੱਤਾ ਹੈ। ਇੱਕ ਵਿਅਕਤੀ ਇੱਥੇ ਜਵਾਬ ਦੇਵੇਗਾ।", "ਟੀਮ ਇਸ ਵੇਲੇ ਉਪਲਬਧ ਨਹੀਂ ਹੈ। ਉਨ੍ਹਾਂ ਦੇ ਵਾਪਸ ਆਉਣ 'ਤੇ ਇੱਕ ਵਿਅਕਤੀ ਇੱਥੇ ਜਵਾਬ ਦੇਵੇਗਾ।"},
	"pl":      {"Sprawa została przekazana zespołowi. Odpowie Ci tutaj człowiek.", "Zespół jest teraz nieobecny. Człowiek odpowie Ci tutaj, gdy zespół wróci."},
	"pt-BR":   {"Passei isto para a equipe. Uma pessoa vai responder aqui.", "A equipe está ausente no momento. Uma pessoa vai responder aqui quando ela voltar."},
	"pt-PT":   {"Passei isto à equipa. Uma pessoa irá responder aqui.", "A equipa está ausente neste momento. Uma pessoa irá responder aqui quando regressar."},
	"ro":      {"Am transmis solicitarea echipei. O persoană vă va răspunde aici.", "Echipa nu este disponibilă acum. O persoană vă va răspunde aici când revine."},
	"ru":      {"Ваш вопрос передан команде. Вам ответит здесь человек.", "Команды сейчас нет на месте. Когда она вернётся, вам ответит здесь человек."},
	"sk":      {"Odovzdané tímu. Odpovie vám tu človek.", "Tím teraz nie je k dispozícii. Keď sa vráti, odpovie vám tu človek."},
	"sl":      {"To je predano ekipi. Tukaj vam bo odgovoril človek.", "Ekipe trenutno ni. Ko se vrne, vam bo tukaj odgovoril človek."},
	"sv":      {"Jag har skickat detta vidare till teamet. En person svarar här.", "Teamet är inte på plats just nu. En person svarar här när de är tillbaka."},
	"ta":      {"இதை குழுவிடம் ஒப்படைத்துள்ளேன். ஒருவர் இங்கே பதிலளிப்பார்.", "குழு இப்போது இல்லை. அவர்கள் திரும்பியதும் ஒருவர் இங்கே பதிலளிப்பார்."},
	"te":      {"నేను దీన్ని బృందానికి అప్పగించాను. ఒక వ్యక్తి ఇక్కడ సమాధానం ఇస్తారు.", "బృందం ప్రస్తుతం అందుబాటులో లేదు. వారు తిరిగి వచ్చాక ఒక వ్యక్తి ఇక్కడ సమాధానం ఇస్తారు."},
	"th":      {"ส่งเรื่องนี้ให้ทีมงานแล้ว เจ้าหน้าที่จะตอบคุณที่นี่", "ขณะนี้ทีมงานไม่อยู่ เจ้าหน้าที่จะตอบคุณที่นี่เมื่อกลับมา"},
	"tr":      {"Bunu ekibe ilettim. Buradan bir kişi yanıt verecek.", "Ekip şu anda yerinde değil. Döndüklerinde buradan bir kişi yanıt verecek."},
	"uk":      {"Ваше питання передано команді. Вам відповість тут людина.", "Команди зараз немає на місці. Коли вона повернеться, вам відповість тут людина."},
	"ur":      {"یہ ٹیم کے حوالے کر دیا گیا ہے۔ ایک شخص یہاں جواب دے گا۔", "ٹیم اس وقت موجود نہیں ہے۔ ان کے واپس آنے پر ایک شخص یہاں جواب دے گا۔"},
	"vi":      {"Tôi đã chuyển việc này cho đội ngũ. Một người sẽ trả lời bạn tại đây.", "Đội ngũ hiện không có mặt. Một người sẽ trả lời bạn tại đây khi họ quay lại."},
	"zh-Hans": {"我已将此问题转交给团队，会有人在这里回复您。", "团队目前不在线。他们回来后，会有人在这里回复您。"},
	"zh-Hant": {"我已將此問題轉交給團隊，會有人在這裡回覆您。", "團隊目前不在線上。他們回來後，會有人在這裡回覆您。"},
}

func aiNoticeIn(language string, open bool) string {
	code, _ := publicLanguage(language)
	if open {
		return aiNotices[code].Open
	}
	return aiNotices[code].Closed
}
