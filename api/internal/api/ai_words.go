package api

import (
	"fmt"

	"github.com/productdevbook/yuva/api/internal/oas"
)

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

// aiLine is what the server adds to the agent's texts or says for it: the sentence before its first text, with the
// inbox's name, and its answers to a greeting and to thanks.
type aiLine struct{ First, Greeting, Thanks string }

var aiLines = map[string]aiLine{
	"en":      {"I'm the AI agent of %s. You can ask for a person at any time.", "How can I help?", "You're welcome. If it still doesn't work, tell me here or ask for a person."},
	"ar":      {"أنا وكيل الذكاء الاصطناعي لدى %s. يمكنك طلب التحدث إلى شخص في أي وقت.", "كيف يمكنني مساعدتك؟", "على الرحب والسعة. إذا استمرت المشكلة، فأخبرني هنا أو اطلب التحدث إلى شخص."},
	"bn":      {"আমি %s-এর AI এজেন্ট। আপনি যেকোনো সময় একজন ব্যক্তির সঙ্গে কথা বলতে চাইতে পারেন।", "আমি কীভাবে সাহায্য করতে পারি?", "আপনাকে স্বাগতম। সমস্যা থেকে গেলে এখানে জানান অথবা একজন ব্যক্তির সঙ্গে কথা বলতে চান।"},
	"ca":      {"Soc l'agent d'IA de %s. Podeu demanar parlar amb una persona en qualsevol moment.", "Com us puc ajudar?", "De res. Si encara no funciona, digueu-m'ho aquí o demaneu parlar amb una persona."},
	"cs":      {"Jsem AI agent, který odpovídá za %s. Kdykoli můžete požádat o člověka.", "Jak vám mohu pomoci?", "Není zač. Pokud to stále nefunguje, napište mi sem nebo požádejte o člověka."},
	"da":      {"Jeg er AI-agenten for %s. Du kan altid bede om at tale med en person.", "Hvordan kan jeg hjælpe?", "Velbekomme. Hvis det stadig ikke virker, så skriv det her eller bed om at tale med en person."},
	"de":      {"Ich bin der KI-Agent von %s. Sie können jederzeit nach einer Person fragen.", "Wie kann ich helfen?", "Gern geschehen. Wenn es noch nicht klappt, schreiben Sie es hier oder fragen Sie nach einer Person."},
	"el":      {"Είμαι ο πράκτορας ΤΝ για: %s. Μπορείτε να ζητήσετε να μιλήσετε με άνθρωπο οποιαδήποτε στιγμή.", "Πώς μπορώ να βοηθήσω;", "Παρακαλώ. Αν το πρόβλημα συνεχίζεται, γράψτε μου εδώ ή ζητήστε να μιλήσετε με άνθρωπο."},
	"es":      {"Soy el agente de IA de %s. Puede pedir hablar con una persona en cualquier momento.", "¿En qué puedo ayudarle?", "De nada. Si sigue sin funcionar, dígamelo aquí o pida hablar con una persona."},
	"es-MX":   {"Soy el agente de IA de %s. Puede pedir hablar con una persona en cualquier momento.", "¿En qué le puedo ayudar?", "De nada. Si todavía no funciona, dígamelo aquí o pida hablar con una persona."},
	"fi":      {"Olen tekoälyagentti, joka vastaa täällä: %s. Voit milloin tahansa pyytää ihmistä vastaamaan.", "Miten voin auttaa?", "Ole hyvä. Jos se ei vieläkään toimi, kerro siitä täällä tai pyydä ihmistä vastaamaan."},
	"fr":      {"Je suis l'agent IA de %s. Vous pouvez demander à parler à une personne à tout moment.", "Comment puis-je vous aider ?", "Je vous en prie. Si cela ne fonctionne toujours pas, dites-le-moi ici ou demandez à parler à une personne."},
	"fr-CA":   {"Je suis l'agent IA de %s. Vous pouvez demander à parler à une personne en tout temps.", "Comment puis-je vous aider?", "Je vous en prie. Si cela ne fonctionne toujours pas, dites-le-moi ici ou demandez à parler à une personne."},
	"gu":      {"હું %sનો AI એજન્ટ છું. તમે કોઈપણ સમયે વ્યક્તિ સાથે વાત કરવાનું કહી શકો છો.", "હું કેવી રીતે મદદ કરી શકું?", "તમારું સ્વાગત છે. જો હજી પણ કામ ન કરે, તો મને અહીં જણાવો અથવા વ્યક્તિ સાથે વાત કરવાનું કહો."},
	"he":      {"כאן סוכן ה-AI של %s. אפשר לבקש לדבר עם אדם בכל עת.", "איך אפשר לעזור?", "בשמחה. אם זה עדיין לא עובד, אפשר לכתוב לי כאן או לבקש לדבר עם אדם."},
	"hi":      {"मैं %s का AI एजेंट हूँ। आप कभी भी किसी व्यक्ति से बात करने के लिए कह सकते हैं।", "मैं आपकी कैसे मदद कर सकता हूँ?", "आपका स्वागत है। अगर अब भी काम नहीं हो रहा, तो यहीं बताएँ या किसी व्यक्ति से बात करने के लिए कहें।"},
	"hr":      {"Ja sam AI agent za %s. U svakom trenutku možete zatražiti osobu.", "Kako mogu pomoći?", "Nema na čemu. Ako i dalje ne radi, napišite mi ovdje ili zatražite osobu."},
	"hu":      {"Én vagyok a(z) %s MI-ügynöke. Bármikor kérheti, hogy munkatárs válaszoljon.", "Miben segíthetek?", "Szívesen. Ha még mindig nem működik, írja meg itt, vagy kérje, hogy munkatárs válaszoljon."},
	"id":      {"Saya agen AI dari %s. Anda dapat meminta berbicara dengan seseorang kapan saja.", "Apa yang bisa saya bantu?", "Sama-sama. Jika masih belum berhasil, beri tahu saya di sini atau minta berbicara dengan seseorang."},
	"it":      {"Sono l'agente IA di %s. Può chiedere di parlare con una persona in qualsiasi momento.", "Come posso aiutarla?", "Prego. Se ancora non funziona, me lo scriva qui o chieda di parlare con una persona."},
	"ja":      {"%s の AI エージェントです。いつでも担当者への引き継ぎをご依頼いただけます。", "どのようなご用件でしょうか？", "どういたしまして。まだ解決しない場合は、こちらでお知らせいただくか、担当者への引き継ぎをご依頼ください。"},
	"kn":      {"ನಾನು %s ನ AI ಏಜೆಂಟ್. ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಒಬ್ಬ ವ್ಯಕ್ತಿಯೊಂದಿಗೆ ಮಾತನಾಡಲು ಕೇಳಬಹುದು.", "ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?", "ಪರವಾಗಿಲ್ಲ. ಇನ್ನೂ ಕೆಲಸ ಮಾಡದಿದ್ದರೆ, ನನಗೆ ಇಲ್ಲಿ ತಿಳಿಸಿ ಅಥವಾ ಒಬ್ಬ ವ್ಯಕ್ತಿಯೊಂದಿಗೆ ಮಾತನಾಡಲು ಕೇಳಿ."},
	"ko":      {"저는 %s의 AI 에이전트입니다. 언제든지 담당자 연결을 요청하실 수 있습니다.", "무엇을 도와드릴까요?", "천만에요. 아직 해결되지 않았다면 여기에 알려 주시거나 담당자 연결을 요청해 주세요."},
	"ml":      {"ഞാൻ %s-ന്റെ AI ഏജന്റാണ്. നിങ്ങൾക്ക് എപ്പോൾ വേണമെങ്കിലും ഒരു വ്യക്തിയോട് സംസാരിക്കാൻ ആവശ്യപ്പെടാം.", "ഞാൻ എങ്ങനെ സഹായിക്കണം?", "സാരമില്ല. ഇപ്പോഴും ശരിയായില്ലെങ്കിൽ ഇവിടെ എന്നെ അറിയിക്കുക, അല്ലെങ്കിൽ ഒരു വ്യക്തിയോട് സംസാരിക്കാൻ ആവശ്യപ്പെടുക."},
	"mr":      {"मी %s चा AI एजंट आहे. तुम्ही कधीही एखाद्या व्यक्तीशी बोलण्याची विनंती करू शकता.", "मी कशी मदत करू शकतो?", "तुमचे स्वागत आहे. अजूनही काम होत नसेल, तर मला इथे सांगा किंवा एखाद्या व्यक्तीशी बोलण्याची विनंती करा."},
	"ms":      {"Saya ejen AI bagi %s. Anda boleh meminta untuk bercakap dengan seseorang pada bila-bila masa.", "Bagaimana saya boleh membantu?", "Sama-sama. Jika masih tidak berjaya, beritahu saya di sini atau minta untuk bercakap dengan seseorang."},
	"nb":      {"Jeg er AI-agenten for %s. Du kan når som helst be om å snakke med en person.", "Hvordan kan jeg hjelpe?", "Bare hyggelig. Hvis det fortsatt ikke virker, skriv det her eller be om å snakke med en person."},
	"nl":      {"Ik ben de AI-agent van %s. U kunt op elk moment om een medewerker vragen.", "Hoe kan ik u helpen?", "Graag gedaan. Als het nog steeds niet werkt, laat het me hier weten of vraag om een medewerker."},
	"or":      {"ମୁଁ %s ର AI ଏଜେଣ୍ଟ। ଆପଣ ଯେକୌଣସି ସମୟରେ ଜଣେ ବ୍ୟକ୍ତିଙ୍କ ସହ କଥା ହେବାକୁ କହିପାରିବେ।", "ମୁଁ କିପରି ସାହାଯ୍ୟ କରିପାରିବି?", "ଆପଣଙ୍କୁ ସ୍ୱାଗତ। ଯଦି ଏବେ ବି କାମ କରୁନାହିଁ, ତେବେ ମୋତେ ଏଠାରେ ଜଣାନ୍ତୁ କିମ୍ବା ଜଣେ ବ୍ୟକ୍ତିଙ୍କ ସହ କଥା ହେବାକୁ କୁହନ୍ତୁ।"},
	"pa":      {"ਮੈਂ %s ਦਾ AI ਏਜੰਟ ਹਾਂ। ਤੁਸੀਂ ਕਿਸੇ ਵੀ ਸਮੇਂ ਕਿਸੇ ਵਿਅਕਤੀ ਨਾਲ ਗੱਲ ਕਰਨ ਲਈ ਕਹਿ ਸਕਦੇ ਹੋ।", "ਮੈਂ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?", "ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ। ਜੇ ਅਜੇ ਵੀ ਕੰਮ ਨਹੀਂ ਕਰਦਾ, ਤਾਂ ਮੈਨੂੰ ਇੱਥੇ ਦੱਸੋ ਜਾਂ ਕਿਸੇ ਵਿਅਕਤੀ ਨਾਲ ਗੱਲ ਕਰਨ ਲਈ ਕਹੋ।"},
	"pl":      {"Jestem agentem AI, który odpowiada w imieniu %s. W każdej chwili możesz poprosić o rozmowę z człowiekiem.", "W czym mogę pomóc?", "Nie ma za co. Jeśli nadal nie działa, napisz mi tutaj lub poproś o rozmowę z człowiekiem."},
	"pt-BR":   {"Sou o agente de IA de %s. Você pode pedir para falar com uma pessoa a qualquer momento.", "Como posso ajudar?", "De nada. Se ainda não funcionar, me avise aqui ou peça para falar com uma pessoa."},
	"pt-PT":   {"Sou o agente de IA de %s. Pode pedir para falar com uma pessoa a qualquer momento.", "Como posso ajudar?", "De nada. Se ainda não funcionar, diga-me aqui ou peça para falar com uma pessoa."},
	"ro":      {"Sunt agentul AI pentru %s. Puteți cere oricând să vorbiți cu o persoană.", "Cu ce vă pot ajuta?", "Cu plăcere. Dacă tot nu funcționează, spuneți-mi aici sau cereți să vorbiți cu o persoană."},
	"ru":      {"Я ИИ-агент, отвечаю от имени %s. Вы можете в любой момент попросить, чтобы вам ответил человек.", "Чем могу помочь?", "Пожалуйста. Если всё ещё не работает, напишите мне здесь или попросите, чтобы вам ответил человек."},
	"sk":      {"Som AI agent, ktorý odpovedá za %s. Kedykoľvek môžete požiadať o človeka.", "Ako vám môžem pomôcť?", "Niet za čo. Ak to stále nefunguje, napíšte mi sem alebo požiadajte o človeka."},
	"sl":      {"Sem agent UI za %s. Kadar koli lahko zaprosite za pogovor s človekom.", "Kako vam lahko pomagam?", "Ni za kaj. Če še vedno ne deluje, mi napišite tukaj ali zaprosite za pogovor s človekom."},
	"sv":      {"Jag är AI-agenten för %s. Du kan när som helst be att få prata med en person.", "Hur kan jag hjälpa till?", "Varsågod. Om det fortfarande inte fungerar, skriv det här eller be att få prata med en person."},
	"ta":      {"நான் %s இன் AI ஏஜென்ட். நீங்கள் எப்போது வேண்டுமானாலும் ஒருவருடன் பேசக் கேட்கலாம்.", "நான் எப்படி உதவலாம்?", "பரவாயில்லை. இன்னும் சரியாகவில்லை என்றால், என்னிடம் இங்கே சொல்லுங்கள் அல்லது ஒருவருடன் பேசக் கேளுங்கள்."},
	"te":      {"నేను %s యొక్క AI ఏజెంట్‌ను. మీరు ఎప్పుడైనా ఒక వ్యక్తితో మాట్లాడాలని అడగవచ్చు.", "నేను ఎలా సహాయపడగలను?", "పర్వాలేదు. ఇంకా పని చేయకపోతే, నాకు ఇక్కడ చెప్పండి లేదా ఒక వ్యక్తితో మాట్లాడాలని అడగండి."},
	"th":      {"นี่คือเอเจนต์ AI ของ %s คุณขอคุยกับเจ้าหน้าที่ได้ทุกเมื่อ", "มีอะไรให้ช่วยไหม", "ยินดีให้บริการ หากยังใช้งานไม่ได้ บอกได้ที่นี่หรือขอคุยกับเจ้าหน้าที่"},
	"tr":      {"Ben %s için yanıt veren yapay zekâ temsilcisiyim. İstediğiniz zaman bir kişiyle görüşmek isteyebilirsiniz.", "Size nasıl yardımcı olabilirim?", "Rica ederim. Sorun sürüyorsa buraya yazın ya da bir kişiyle görüşmek istediğinizi söyleyin."},
	"uk":      {"Я ШІ-агент, відповідаю від імені %s. Ви можете будь-коли попросити, щоб вам відповіла людина.", "Чим можу допомогти?", "Будь ласка. Якщо все ще не працює, напишіть мені тут або попросіть, щоб вам відповіла людина."},
	"ur":      {"میں %s کا AI ایجنٹ ہوں۔ آپ کسی بھی وقت کسی شخص سے بات کرنے کا کہہ سکتے ہیں۔", "میں کیسے مدد کر سکتا ہوں؟", "کوئی بات نہیں۔ اگر اب بھی کام نہیں کر رہا تو مجھے یہاں بتائیں یا کسی شخص سے بات کرنے کا کہیں۔"},
	"vi":      {"Tôi là trợ lý AI của %s. Bạn có thể yêu cầu nói chuyện với một người bất cứ lúc nào.", "Tôi có thể giúp gì cho bạn?", "Không có gì. Nếu vẫn chưa được, hãy cho tôi biết tại đây hoặc yêu cầu nói chuyện với một người."},
	"zh-Hans": {"我是 %s 的 AI 智能体。您可以随时要求与真人沟通。", "有什么可以帮您？", "不客气。如果问题仍未解决，请在这里告诉我，或要求与真人沟通。"},
	"zh-Hant": {"我是 %s 的 AI 代理。您可以隨時要求與真人對話。", "有什麼可以為您服務？", "不客氣。如果問題仍未解決，請在這裡告訴我，或要求與真人對話。"},
}

func aiLineFor(language string, outcome oas.AiOutcome) string {
	code, _ := publicLanguage(language)
	if outcome == oas.AiOutcomeThanks {
		return aiLines[code].Thanks
	}
	return aiLines[code].Greeting
}

func aiFirstSentence(language, inbox string) string {
	code, _ := publicLanguage(language)
	return fmt.Sprintf(aiLines[code].First, inbox)
}

type aiFooter struct{ Text string }

// aiFooters end every mail the agent sends by itself.
var aiFooters = map[string]aiFooter{
	"ar":      {"كتب هذه الرسالة وكيل ذكاء اصطناعي. إذا أردت التحدث إلى شخص، فاذكر ذلك في ردك وسيجيبك الفريق."},
	"bn":      {"এটি একটি AI এজেন্ট লিখেছে। কোনো ব্যক্তির সঙ্গে কথা বলতে চাইলে উত্তরে তা জানান, টিম উত্তর দেবে।"},
	"ca":      {"Escrit per un agent d'IA. Si voleu parlar amb una persona, digueu-ho en la resposta i l'equip us contestarà."},
	"cs":      {"Napsal AI agent. Pokud chcete mluvit s člověkem, napište to v odpovědi a tým vám odpoví."},
	"da":      {"Skrevet af en AI-agent. Svar, at du ønsker en person, så svarer teamet."},
	"de":      {"Von einem KI-Agenten geschrieben. Antworten Sie, dass Sie eine Person wünschen, dann meldet sich das Team."},
	"el":      {"Γράφτηκε από πράκτορα AI. Αν θέλετε άνθρωπο, γράψτε το στην απάντησή σας και θα σας απαντήσει η ομάδα."},
	"en":      {"Written by an AI agent. Reply that you want a person and the team will answer."},
	"es":      {"Escrito por un agente de IA. Si quiere hablar con una persona, dígalo en su respuesta y el equipo le contestará."},
	"es-MX":   {"Escrito por un agente de IA. Si quiere hablar con una persona, dígalo en su respuesta y el equipo le contestará."},
	"fi":      {"Tekoälyagentin kirjoittama. Vastaa, että haluat ihmisen, niin tiimi vastaa sinulle."},
	"fr":      {"Rédigé par un agent IA. Répondez que vous souhaitez parler à une personne et l'équipe vous répondra."},
	"fr-CA":   {"Rédigé par un agent IA. Répondez que vous souhaitez parler à une personne et l'équipe vous répondra."},
	"gu":      {"આ AI એજન્ટે લખ્યું છે. તમને વ્યક્તિ સાથે વાત કરવી હોય તો જવાબમાં જણાવો, ટીમ જવાબ આપશે."},
	"he":      {"נכתב על ידי סוכן AI. אם ברצונך לדבר עם אדם, יש לציין זאת בתשובה והצוות יענה."},
	"hi":      {"यह एक AI एजेंट ने लिखा है। अगर आप किसी व्यक्ति से बात करना चाहते हैं, तो जवाब में लिखें और टीम उत्तर देगी।"},
	"hr":      {"Napisao AI agent. Ako želite razgovarati s osobom, napišite to u odgovoru i tim će vam odgovoriti."},
	"hu":      {"Ezt egy AI-ügynök írta. Ha emberrel szeretne beszélni, írja meg a válaszában, és a csapat válaszolni fog."},
	"id":      {"Ditulis oleh agen AI. Balas bahwa Anda ingin berbicara dengan seseorang dan tim akan menjawab."},
	"it":      {"Scritto da un agente IA. Se desidera parlare con una persona, lo scriva nella risposta e il team le risponderà."},
	"ja":      {"AI エージェントが作成しました。担当者をご希望の場合は、その旨をご返信いただければチームがお答えします。"},
	"kn":      {"ಇದನ್ನು AI ಏಜೆಂಟ್ ಬರೆದಿದೆ. ನಿಮಗೆ ಒಬ್ಬ ವ್ಯಕ್ತಿ ಬೇಕಿದ್ದರೆ ಉತ್ತರದಲ್ಲಿ ತಿಳಿಸಿ, ತಂಡವು ಉತ್ತರಿಸುತ್ತದೆ."},
	"ko":      {"AI 에이전트가 작성했습니다. 담당자를 원하신다고 회신해 주시면 팀에서 답변해 드립니다."},
	"ml":      {"ഇത് ഒരു AI ഏജന്റ് എഴുതിയതാണ്. ഒരു വ്യക്തിയെ വേണമെങ്കിൽ മറുപടിയിൽ അറിയിക്കുക, ടീം മറുപടി നൽകും."},
	"mr":      {"हे एका AI एजंटने लिहिले आहे. तुम्हाला एखाद्या व्यक्तीशी बोलायचे असल्यास उत्तरात सांगा, टीम उत्तर देईल."},
	"ms":      {"Ditulis oleh ejen AI. Balas bahawa anda mahu bercakap dengan seseorang dan pasukan akan menjawab."},
	"nb":      {"Skrevet av en AI-agent. Svar at du ønsker en person, så svarer teamet."},
	"nl":      {"Geschreven door een AI-agent. Antwoord dat u een medewerker wilt, dan reageert het team."},
	"or":      {"ଏହା ଏକ AI ଏଜେଣ୍ଟ ଲେଖିଛି। ଆପଣ ଜଣେ ବ୍ୟକ୍ତିଙ୍କୁ ଚାହୁଁଥିଲେ ଉତ୍ତରରେ ଜଣାନ୍ତୁ, ଟିମ୍ ଉତ୍ତର ଦେବ।"},
	"pa":      {"ਇਹ ਇੱਕ AI ਏਜੰਟ ਨੇ ਲਿਖਿਆ ਹੈ। ਜੇ ਤੁਸੀਂ ਕਿਸੇ ਵਿਅਕਤੀ ਨਾਲ ਗੱਲ ਕਰਨਾ ਚਾਹੁੰਦੇ ਹੋ, ਤਾਂ ਜਵਾਬ ਵਿੱਚ ਦੱਸੋ ਅਤੇ ਟੀਮ ਜਵਾਬ ਦੇਵੇਗੀ।"},
	"pl":      {"Napisane przez agenta AI. Jeśli chcesz porozmawiać z człowiekiem, napisz to w odpowiedzi, a zespół odpowie."},
	"pt-BR":   {"Escrito por um agente de IA. Responda que deseja falar com uma pessoa e a equipe responderá."},
	"pt-PT":   {"Escrito por um agente de IA. Responda que pretende falar com uma pessoa e a equipa responderá."},
	"ro":      {"Scris de un agent AI. Răspundeți că doriți să vorbiți cu o persoană și echipa vă va răspunde."},
	"ru":      {"Написано ИИ-агентом. Если вам нужен человек, сообщите об этом в ответе, и команда вам ответит."},
	"sk":      {"Napísal AI agent. Ak chcete hovoriť s človekom, napíšte to v odpovedi a tím vám odpovie."},
	"sl":      {"Napisal agent UI. Če želite govoriti s človekom, to napišite v odgovoru in ekipa vam bo odgovorila."},
	"sv":      {"Skrivet av en AI-agent. Svara att du vill ha kontakt med en person så svarar teamet."},
	"ta":      {"இதை ஒரு AI ஏஜென்ட் எழுதியது. ஒரு நபர் வேண்டுமெனில் பதிலில் தெரிவியுங்கள், குழு பதிலளிக்கும்."},
	"te":      {"దీన్ని ఒక AI ఏజెంట్ రాసింది. మీకు ఒక వ్యక్తి కావాలంటే సమాధానంలో చెప్పండి, బృందం సమాధానం ఇస్తుంది."},
	"th":      {"เขียนโดยเอเจนต์ AI หากต้องการคุยกับเจ้าหน้าที่ โปรดตอบกลับเพื่อแจ้ง แล้วทีมงานจะตอบคุณ"},
	"tr":      {"Bir yapay zekâ temsilcisi tarafından yazıldı. Bir kişiyle görüşmek istediğinizi yanıtlayın, ekip size cevap verecek."},
	"uk":      {"Написано ШІ-агентом. Якщо вам потрібна людина, повідомте про це у відповіді, і команда вам відповість."},
	"ur":      {"یہ ایک AI ایجنٹ نے لکھا ہے۔ اگر آپ کسی شخص سے بات کرنا چاہتے ہیں تو جواب میں بتائیں، ٹیم جواب دے گی۔"},
	"vi":      {"Do trợ lý AI viết. Hãy trả lời rằng bạn muốn trao đổi với một người và đội ngũ sẽ phản hồi."},
	"zh-Hans": {"本邮件由 AI 智能体撰写。如需真人服务，请回复说明，团队会答复您。"},
	"zh-Hant": {"本郵件由 AI 代理撰寫。如需真人服務，請回覆說明，團隊會回覆您。"},
}

func aiFooterIn(language string) string {
	code, _ := publicLanguage(language)
	return aiFooters[code].Text
}
