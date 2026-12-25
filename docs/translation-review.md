# Sinhala and Tamil review sheet

**Nobody has reviewed this yet.** An AI model wrote the Sinhala and Tamil texts and word lists. A native speaker has to check them before a real launch and before anyone calls the app "tested in three languages".

Two people are enough: one reads the Sinhala columns, one the Tamil columns. Plan about 45 minutes each. You do not need to know how to program.

## How to review

1. Read the English text, then yours. Ask: would a first-year student understand this at once?
2. Tick ☐ when it is right. Otherwise write the better text next to it.
3. Do not change words in curly brackets, such as `{name}`. The app replaces them.
4. These mistakes matter most:
   - it says something else than the English, above all about who can see what;
   - it sounds like an accusation where the English does not;
   - it is so formal that students do not say it that way;
   - it uses a different word for the same thing on another line. Check "claim", "report", "staff", "desk" and "secret question".
5. Then open the app in your language (`npm run demo`, language menu at the top) and claim the blue bottle. Write down every text that is cut off or strange.

| | Sinhala | Tamil |
| --- | --- | --- |
| Name and date | | |
| Can we use it as it is? Yes / after changes / no | | |

A developer puts the changes in `lib/i18n/messages/si.json` and `ta.json`, or in `lib/language/vocabulary.ts` for the word lists, and runs `npm test`.

## 1. The most important texts

The grey name under each text is its key in the message files.

### Reporting and matching

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| I lost something<br>`reports.iLostSomething` | මගේ භාණ්ඩයක් නැති වුණා | ☐ | என் பொருள் தொலைந்துவிட்டது | ☐ |
| I found something<br>`reports.iFoundSomething` | මට භාණ්ඩයක් හමු වුණා | ☐ | நான் ஒரு பொருளைக் கண்டெடுத்தேன் | ☐ |
| Everyone can see this. Leave out names, phone numbers and secret marks.<br>`reportForm.publicHint` | මෙය හැමෝටම පෙනෙනවා. නම්, දුරකථන අංක සහ රහස් සලකුණු ලියන්න එපා. | ☐ | இது எல்லோருக்கும் தெரியும். பெயர், தொலைபேசி எண், இரகசிய அடையாளங்களை எழுத வேண்டாம். | ☐ |
| Only you and desk staff see this. Writing it now is strong proof later, because you wrote it before you saw the found item.<br>`reportForm.privateHint` | මෙය පෙනෙන්නේ ඔබට සහ කවුළුවේ අයට විතරයි. හමු වූ භාණ්ඩය දකින්න කලින් ලියන නිසා පසුව එය හොඳ සාක්ෂියක්. | ☐ | இதை நீங்களும் மேசைப் பணியாளர்களும் மட்டுமே பார்ப்பீர்கள். கண்டெடுத்த பொருளைப் பார்க்கும் முன் எழுதுவதால், பிறகு இது வலுவான சான்று. | ☐ |
| This is mine, start a claim<br>`search.thisIsMine` | මෙය මගේ, ඉල්ලීමක් පටන් ගන්න | ☐ | இது என்னுடையது, கோரிக்கையைத் தொடங்கு | ☐ |
| This looks like mine, start a claim<br>`matches.claimAction` | මෙය මගේ වගේ, ඉල්ලීමක් පටන් ගන්න | ☐ | இது என்னுடையது போல் உள்ளது, கோரிக்கையைத் தொடங்கு | ☐ |
| Not mine<br>`matches.notMine` | මගේ නොවේ | ☐ | என்னுடையது அல்ல | ☐ |
| Strong match<br>`labels.strongMatch` | හොඳින් ගැළපේ | ☐ | நன்றாகப் பொருந்துகிறது | ☐ |
| Worth a look<br>`matches.worthALook` | බලන්න වටිනවා | ☐ | பார்க்கத் தகுந்தது | ☐ |

### Privacy and consent

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| Can you see a face, ID card or phone number?<br>`photoField.coverTitle` | මුහුණක්, හැඳුනුම්පතක් හෝ දුරකථන අංකයක් පෙනෙනවාද? | ☐ | முகம், அடையாள அட்டை அல்லது தொலைபேசி எண் தெரிகிறதா? | ☐ |
| We could not check this photo for you. Cover what is private before you go on. The covers are painted on your device, so the hidden part is never sent.<br>`photoField.coverText` | මේ ඡායාරූපය ඔබ වෙනුවෙන් පරීක්ෂා කරන්න අපට බැරි වුණා. ඉදිරියට යන්න කලින් පෞද්ගලික දේ වසන්න. වැසීම සිදු වන්නේ ඔබේ උපාංගයේ නිසා, වැසූ කොටස යවන්නේ නැහැ. | ☐ | இந்தப் படத்தை உங்களுக்காக எங்களால் சரிபார்க்க முடியவில்லை. தொடரும் முன் தனிப்பட்டவற்றை மறைக்கவும். மறைப்பு உங்கள் சாதனத்திலேயே வரையப்படுவதால், மறைத்த பகுதி அனுப்பப்படாது. | ☐ |
| It looks like a face, a personal number or an email address. Check the covers. We can miss things or cover too much. Covered parts never leave your device.<br>`photoCheck.coveredText` | මුහුණක්, පෞද්ගලික අංකයක් හෝ ඊමේල් ලිපිනයක් වගේ පෙනුණා. ආවරණ බලන්න. අපට දේවල් මග හැරෙන්න හෝ වැඩියෙන් වැසෙන්න පුළුවන්. වැසූ කොටස් ඔබේ උපාංගයෙන් පිටට යන්නේ නැහැ. | ☐ | முகம், தனிப்பட்ட எண் அல்லது மின்னஞ்சல் முகவரி போல் தெரிந்தது. மறைப்புகளைச் சரிபார்க்கவும். நாங்கள் சிலவற்றைத் தவறவிடலாம் அல்லது அதிகமாக மறைக்கலாம். மறைத்த பகுதிகள் உங்கள் சாதனத்தை விட்டு வெளியேறாது. | ☐ |
| We can miss some, so please look too. If you see a face, ID card or phone number, cover it.<br>`photoCheck.clearText` | අපට මග හැරෙන්න පුළුවන් නිසා ඔබත් බලන්න. මුහුණක්, හැඳුනුම්පතක් හෝ දුරකථන අංකයක් පෙනෙනවා නම් එය වසන්න. | ☐ | நாங்கள் சிலவற்றைத் தவறவிடலாம், நீங்களும் பாருங்கள். முகம், அடையாள அட்டை அல்லது தொலைபேசி எண் தெரிந்தால் மறைக்கவும். | ☐ |
| It also shows a name and other private details. Cover the whole card, and hand it in at the campus desk.<br>`photoCheck.cardText` | නම සහ වෙනත් පෞද්ගලික විස්තරත් පෙනෙනවා. මුළු කාඩ්පතම වසා, එය කැම්පස් කවුළුවට භාර දෙන්න. | ☐ | பெயரும் பிற தனிப்பட்ட விவரங்களும் தெரிகின்றன. முழு அட்டையையும் மறைத்து, அதை வளாக மேசையில் ஒப்படைக்கவும். | ☐ |
| The photo shows only the item. I agree that Jina AI processes it for matching. People with a matching report see a blurred version.<br>`photoField.consentText` | ඡායාරූපයේ තියෙන්නේ භාණ්ඩය විතරයි. ගැළපීම සඳහා Jina AI එය සකසනවාට මම එකඟයි. ගැළපෙන වාර්තාවක් ඇති අයට පෙනෙන්නේ බොඳ කළ ඡායාරූපයක්. | ☐ | படத்தில் பொருள் மட்டுமே உள்ளது. பொருத்துவதற்காக Jina AI அதைச் செயலாக்க ஒப்புக்கொள்கிறேன். பொருந்தும் அறிக்கை உள்ளவர்களுக்கு மங்கலான படம் மட்டுமே தெரியும். | ☐ |
| Photo: matched people see it blurred until a claim is approved.<br>`reportForm.privacyPhoto` | ඡායාරූපය: ඉල්ලීමක් අනුමත වන තුරු ගැළපෙන අයට පෙනෙන්නේ බොඳ කරලා. | ☐ | படம்: கோரிக்கை ஏற்கப்படும் வரை பொருந்தியவர்களுக்கு மங்கலாகவே தெரியும். | ☐ |
| Photo blurred<br>`ui.photoBlurred` | ඡායාරූපය බොඳ කර ඇත | ☐ | படம் மங்கலாக்கப்பட்டது | ☐ |
| It stops people from claiming an item they only saw in a picture. It becomes clear when staff approve your claim.<br>`matches.blurredWhy` | පින්තූරයකින් පමණක් දුටු දෙයක් ඉල්ලීම එයින් වළකී. කාර්ය මණ්ඩලය ඉල්ලීම අනුමත කළ විට පැහැදිලිව පෙනේ. | ☐ | படத்தில் மட்டும் பார்த்த பொருளைக் கோருவதை இது தடுக்கும். பணியாளர்கள் கோரிக்கையை ஏற்றதும் தெளிவாகத் தெரியும். | ☐ |
| If everyone could see the item clearly, anyone could describe it. You see the clear photo when staff approve your claim.<br>`claiming.whyBlurredDetail` | හැමෝටම භාණ්ඩය පැහැදිලිව පෙනුණොත් ඕනෑම කෙනෙකුට එය විස්තර කළ හැක. ඔබේ ඉල්ලීම අනුමත වූ විට පැහැදිලි ඡායාරූපය පෙනේ. | ☐ | எல்லோருக்கும் பொருள் தெளிவாகத் தெரிந்தால் யார் வேண்டுமானாலும் அதை விவரிக்கலாம். உங்கள் கோரிக்கை ஏற்கப்பட்டதும் தெளிவான படம் தெரியும். | ☐ |

### Secret questions, for the finder

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| Secret questions<br>`secretQuestions.title` | රහස් ප්‍රශ්න | ☐ | இரகசியக் கேள்விகள் | ☐ |
| Ask about something people cannot see in the photo or description, like what is in the front pocket. Only the real owner will know.<br>`secretQuestions.why` | ඡායාරූපයේ හෝ විස්තරයේ නොපෙනෙන දෙයක් අහන්න. උදාහරණයක්: ඉදිරි සාක්කුවේ තියෙන්නේ මොනවාද? එය දන්නේ ඇත්ත හිමිකරු විතරයි. | ☐ | படத்திலோ விளக்கத்திலோ தெரியாத ஒன்றைக் கேளுங்கள். உதாரணம்: முன் பாக்கெட்டில் என்ன இருக்கிறது? உண்மையான உரிமையாளருக்கு மட்டுமே அது தெரியும். | ☐ |
| Only you and desk staff can see this.<br>`secretQuestions.answerHint` | මෙය පෙනෙන්නේ ඔබට සහ කවුළුවේ කාර්ය මණ්ඩලයට විතරයි. | ☐ | இதை நீங்களும் மேசைப் பணியாளர்களும் மட்டுமே பார்க்க முடியும். | ☐ |
| They are locked while someone is claiming the item, and after the report is closed.<br>`secretQuestions.lockedDetail` | කෙනෙක් භාණ්ඩය ඉල්ලලා තියෙන අතරතුර සහ වාර්තාව වැසූ පසු මේවා අගුළු දමා ඇත. | ☐ | யாராவது பொருளைக் கோரும்போதும், அறிக்கை மூடப்பட்ட பிறகும் இவை பூட்டப்படும். | ☐ |
| What colour is the lining?<br>`secretQuestions.ideas.lining` | ඇතුළු රෙද්දේ පාට මොකක්ද? | ☐ | உள்துணி என்ன நிறம்? | ☐ |
| What sticker, drawing or scratch is on it?<br>`secretQuestions.ideas.mark` | මොන ස්ටිකර් එකක්, චිත්‍රයක් හෝ සීරීමක්ද තියෙන්නේ? | ☐ | என்ன ஸ்டிக்கர், வரைபடம் அல்லது கீறல் உள்ளது? | ☐ |
| What is inside it?<br>`secretQuestions.ideas.inside` | මේක ඇතුළේ තියෙන්නේ මොනවාද? | ☐ | இதன் உள்ளே என்ன இருக்கிறது? | ☐ |
| Three good questions work best. Answer the ones you can and leave the others empty. Nothing is saved until you press save.<br>`secretQuestions.aim` | හොඳ ප්‍රශ්න තුනක් තිබුණොත් හොඳමයි. ඔබට පුළුවන් ඒවාට පිළිතුරු ලියා අනිත් ඒවා හිස්ව තබන්න. සුරකින තුරු කිසිවක් තබා ගන්නේ නැහැ. | ☐ | மூன்று நல்ல கேள்விகள் இருந்தால் சிறந்தது. தெரிந்தவற்றுக்குப் பதில் எழுதி, மற்றவற்றைக் காலியாக விடுங்கள். சேமிக்கும் வரை எதுவும் பதிவாகாது. | ☐ |
| Leave out phone numbers, emails and links. People who claim the item will read this.<br>`errors.ownership.questionContact` | දුරකථන අංක, ඊමේල් සහ සබැඳි ලියන්න එපා. භාණ්ඩය ඉල්ලන අය මෙය කියවනවා. | ☐ | தொலைபேசி எண், மின்னஞ்சல், இணைப்பு எழுத வேண்டாம். பொருளைக் கோருபவர்கள் இதைப் படிப்பார்கள். | ☐ |

### Claiming, for the owner

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| Answer a few questions that only the owner can answer. Campus staff compare your answers with the item and decide.<br>`claiming.intro` | හිමිකරු පමණක් දන්නා ප්‍රශ්න කිහිපයකට පිළිතුරු දෙන්න. කාර්ය මණ්ඩලය ඔබේ පිළිතුරු භාණ්ඩය සමඟ සසඳා තීරණය කරයි. | ☐ | உரிமையாளருக்கு மட்டுமே தெரிந்த சில கேள்விகளுக்குப் பதில் சொல்லுங்கள். பணியாளர்கள் உங்கள் பதில்களைப் பொருளுடன் ஒப்பிட்டு முடிவு செய்வார்கள். | ☐ |
| I'm not sure<br>`claiming.notSure` | මට විශ්වාස නැහැ | ☐ | எனக்கு உறுதியாகத் தெரியவில்லை | ☐ |
| Choose this instead of guessing. A wrong guess counts against you more than not being sure.<br>`claiming.notSureDetail` | අනුමාන කරනවා වෙනුවට මෙය තෝරන්න. විශ්වාස නැති බව කියනවාට වඩා වැරදි අනුමානයක් ඔබට අවාසියි. | ☐ | ஊகிப்பதற்குப் பதிலாக இதைத் தேர்ந்தெடுங்கள். உறுதியாகத் தெரியவில்லை என்பதை விடத் தவறான ஊகம் உங்களுக்குப் பாதகமானது. | ☐ |
| Only you and campus staff can read this.<br>`claiming.statementHint` | මෙය කියවිය හැක්කේ ඔබට සහ කාර්ය මණ්ඩලයට පමණි. | ☐ | இதை நீங்களும் பணியாளர்களும் மட்டுமே படிக்க முடியும். | ☐ |
| If you wrote about this item before it was listed here, link that report. It helps your claim.<br>`claiming.linkReportHint` | මේ භාණ්ඩය මෙහි පළ වීමට පෙර ඔබ ඒ ගැන වාර්තාවක් ලිව්වා නම් එය අමුණන්න. එය ඔබේ ඉල්ලීමට උදව් වේ. | ☐ | இந்தப் பொருள் இங்கே வெளியாகும் முன் நீங்கள் அதைப் பற்றி அறிக்கை எழுதியிருந்தால் அதை இணைக்கவும். அது உங்கள் கோரிக்கைக்கு உதவும். | ☐ |
| You cannot change them after you send the claim.<br>`claiming.checkDetail` | ඉල්ලීම යැවූ පසු ඒවා වෙනස් කළ නොහැක. | ☐ | கோரிக்கையை அனுப்பிய பிறகு அவற்றை மாற்ற முடியாது. | ☐ |
| Send my claim<br>`claiming.send` | මගේ ඉල්ලීම යවන්න | ☐ | என் கோரிக்கையை அனுப்பு | ☐ |
| Answer this, or tick "I'm not sure".<br>`errors.ownership.answerOrUnsure` | පිළිතුරක් දෙන්න, නැත්නම් "මට විශ්වාස නැහැ" තෝරන්න. | ☐ | பதில் எழுதுங்கள், அல்லது "எனக்கு உறுதியாகத் தெரியவில்லை" என்பதைத் தேர்ந்தெடுங்கள். | ☐ |
| The questions for this item just changed. Reload the page and answer them again.<br>`errors.ownership.questionsChanged` | මේ භාණ්ඩයේ ප්‍රශ්න දැන් වෙනස් වුණා. පිටුව නැවත පූරණය කර පිළිතුරු දෙන්න. | ☐ | இந்தப் பொருளுக்கான கேள்விகள் இப்போது மாறிவிட்டன. பக்கத்தை மீண்டும் ஏற்றி பதில் எழுதுங்கள். | ☐ |

### Decision and collection, for the owner

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| You do not need to do anything now. We send you a message when they decide.<br>`claiming.heroPendingDetail` | දැන් ඔබට කිරීමට දෙයක් නැත. තීරණය කළ විට අපි ඔබට පණිවිඩයක් එවමු. | ☐ | இப்போது நீங்கள் எதுவும் செய்ய வேண்டியதில்லை. முடிவு செய்ததும் செய்தி அனுப்புவோம். | ☐ |
| It's yours. Come and collect it.<br>`claiming.heroApproved` | එය ඔබේ. ඇවිත් ලබා ගන්න. | ☐ | இது உங்களுடையது. வந்து பெற்றுக்கொள்ளுங்கள். | ☐ |
| Staff did not approve this claim<br>`claiming.heroRejected` | කාර්ය මණ්ඩලය මේ ඉල්ලීම අනුමත කළේ නැත | ☐ | பணியாளர்கள் இந்தக் கோரிக்கையை ஏற்கவில்லை | ☐ |
| If this item is yours, take something that proves it to the desk. An old photo or a receipt can help.<br>`claiming.heroRejectedDetail` | මේ භාණ්ඩය ඔබේ නම් එය පෙන්වන දෙයක් කවුළුවට ගෙන යන්න. පැරණි ඡායාරූපයක් හෝ බිල්පතක් උදව් විය හැක. | ☐ | இந்தப் பொருள் உங்களுடையது என்றால் அதைக் காட்டும் ஒன்றைக் காப்பகத்திற்குக் கொண்டு செல்லுங்கள். பழைய படம் அல்லது ரசீது உதவலாம். | ☐ |
| Show this PIN or the code to staff at the desk. Do not send it to anyone.<br>`claiming.pinDetail` | මේ PIN එක හෝ කේතය කවුළුවේ කාර්ය මණ්ඩලයට පෙන්වන්න. එය කිසිවෙකුට යවන්න එපා. | ☐ | இந்த PIN-ஐ அல்லது குறியீட்டைக் காப்பகப் பணியாளர்களிடம் காட்டுங்கள். யாருக்கும் அனுப்ப வேண்டாம். | ☐ |
| Ask staff at the desk for a new PIN, then reload this page.<br>`claiming.pinMissingDetail` | කවුළුවෙන් අලුත් PIN එකක් ඉල්ලා මේ පිටුව නැවත පූරණය කරන්න. | ☐ | காப்பகத்தில் புதிய PIN கேட்டு, பிறகு இந்தப் பக்கத்தை மீண்டும் ஏற்றுங்கள். | ☐ |
| Your campus ID, in case staff ask for it<br>`claiming.bringId` | කාර්ය මණ්ඩලය ඉල්ලුවොත් පෙන්වීමට ඔබේ හැඳුනුම්පත | ☐ | பணியாளர்கள் கேட்டால் காட்ட உங்கள் வளாக அடையாள அட்டை | ☐ |
| Your answers do not match the item.<br>`reviewing.phraseNoMatch` | ඔබේ පිළිතුරු භාණ්ඩයට ගැළපෙන්නේ නැත. | ☐ | உங்கள் பதில்கள் பொருளுடன் பொருந்தவில்லை. | ☐ |
| We need more proof. Please come to the desk and show something that proves it is yours.<br>`reviewing.phraseNeedMore` | තවත් සාක්ෂි අවශ්‍යයි. කරුණාකර එය ඔබේ බව පෙන්වන දෙයක් රැගෙන කවුළුවට එන්න. | ☐ | கூடுதல் ஆதாரம் தேவை. இது உங்களுடையது என்று காட்டும் ஒன்றுடன் காப்பகத்திற்கு வாருங்கள். | ☐ |

### Checking claims, for staff

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| Strong evidence<br>`ui.evidenceStrong` | ශක්තිමත් සාක්ෂි | ☐ | வலுவான ஆதாரம் | ☐ |
| Mixed evidence<br>`ui.evidenceMixed` | මිශ්‍ර සාක්ෂි | ☐ | கலவையான ஆதாரம் | ☐ |
| Weak evidence<br>`ui.evidenceWeak` | දුර්වල සාක්ෂි | ☐ | பலவீனமான ஆதாரம் | ☐ |
| Not enough evidence yet<br>`ui.evidenceNone` | තවම ප්‍රමාණවත් සාක්ෂි නැත | ☐ | இன்னும் போதிய ஆதாரம் இல்லை | ☐ |
| They know things the app never showed them. This supports the claim well.<br>`reviewing.bandStrong` | යෙදුම කිසිදා නොපෙන්වූ දේ ඔවුන් දනී. මෙය ඉල්ලීමට හොඳ සහායක්. | ☐ | செயலி ஒருபோதும் காட்டாத விஷயங்கள் அவருக்குத் தெரியும். இது கோரிக்கைக்கு நல்ல ஆதரவு. | ☐ |
| Nothing here shows that they own the item. People also forget things, so ask before you decide.<br>`reviewing.bandNone` | භාණ්ඩය ඔවුන්ගේ බව පෙන්වන කිසිවක් මෙහි නැත. මිනිසුන්ට අමතක ද වේ. තීරණයට පෙර අසන්න. | ☐ | பொருள் அவருடையது என்று எதுவும் காட்டவில்லை. மக்கள் மறப்பதும் உண்டு. முடிவுக்கு முன் கேளுங்கள். | ☐ |
| This is only an aid. You decide.<br>`reviewing.aid` | මෙය උපකාරයක් පමණි. තීරණය ඔබේ. | ☐ | இது ஒரு உதவி மட்டுமே. முடிவு உங்களுடையது. | ☐ |
| Right, and written in their report before this item was listed<br>`reviewing.verdictPrior` | නිවැරදියි. භාණ්ඩය පළ වීමට පෙර ඔවුන්ගේ වාර්තාවේ ලියා ඇත | ☐ | சரி, இந்தப் பொருள் வெளியாகும் முன்பே அவரது அறிக்கையில் எழுதப்பட்டது | ☐ |
| Right, and never shown in the app<br>`reviewing.verdictHidden` | නිවැරදියි. යෙදුමේ කිසිදා පෙන්වා නැත | ☐ | சரி, செயலியில் ஒருபோதும் காட்டப்படவில்லை | ☐ |
| Right, but anyone could read this<br>`reviewing.verdictPublic` | නිවැරදියි. නමුත් ඕනෑම කෙනෙකුට මෙය කියවිය හැකි විය | ☐ | சரி, ஆனால் யார் வேண்டுமானாலும் இதைப் படித்திருக்கலாம் | ☐ |
| These are facts, not accusations. Honest people do these things too.<br>`reviewing.goodToKnowDetail` | මේවා කරුණු පමණි, චෝදනා නොවේ. අවංක අය ද මේවා කරති. | ☐ | இவை தகவல்கள், குற்றச்சாட்டுகள் அல்ல. நேர்மையானவர்களும் இவற்றைச் செய்வார்கள். | ☐ |
| {name} can read this. Do not write which answer was right or wrong.<br>`reviewing.reasonHint` | {name}ට මෙය කියවිය හැක. නිවැරදි හෝ වැරදි පිළිතුර කුමක්ද කියා ලියන්න එපා. | ☐ | {name} இதைப் படிக்க முடியும். எந்தப் பதில் சரி அல்லது தவறு என்று எழுத வேண்டாம். | ☐ |
| You reported this item or you claim it yourself, so the answers and photos are hidden from you.<br>`reviewing.conflictDetail` | ඔබ මේ භාණ්ඩය වාර්තා කර ඇත, නැත්නම් ඔබම එය ඉල්ලයි. එබැවින් පිළිතුරු සහ ඡායාරූප ඔබට සඟවා ඇත. | ☐ | இந்தப் பொருளை நீங்கள் அறிவித்தீர்கள் அல்லது நீங்களே கோருகிறீர்கள். எனவே பதில்களும் படங்களும் உங்களுக்கு மறைக்கப்பட்டுள்ளன. | ☐ |
| After five wrong tries the PIN stops working.<br>`handing.pinHint` | වැරදි උත්සාහ පහකට පසු PIN එක ක්‍රියා නොකරයි. | ☐ | ஐந்து தவறான முயற்சிகளுக்குப் பிறகு PIN செயல்படாது. | ☐ |
| Ask them to reload their claim page and read the PIN again.<br>`handing.wrongDetail` | ඉල්ලීම් පිටුව නැවත පූරණය කර PIN එක යළි කියවන්න කියන්න. | ☐ | கோரிக்கைப் பக்கத்தை மீண்டும் ஏற்றி PIN-ஐ மறுபடியும் படிக்கச் சொல்லுங்கள். | ☐ |
| Check that this is the right item and the right person.<br>`handing.checkPerson` | භාණ්ඩය සහ පුද්ගලයා නිවැරදි දැයි බලන්න. | ☐ | சரியான பொருளும் சரியான நபருமா என்று பாருங்கள். | ☐ |

### Checking listings

| English | Sinhala | OK | Tamil | OK |
| --- | --- | --- | --- | --- |
| Staff will look at your report first<br>`reports.heldTitle` | කාර්ය මණ්ඩලය ඔබේ වාර්තාව කලින් බලනවා | ☐ | பணியாளர்கள் உங்கள் அறிக்கையை முதலில் பார்ப்பார்கள் | ☐ |
| It is saved, but only you can see it now. Some words may not belong here. You can wait, or change the words yourself. If they are fine then, everyone can see it straight away.<br>`reports.heldText` | එය සුරැකුණා, ඒත් දැන් පෙනෙන්නේ ඔබට විතරයි. සමහර වචන මෙතනට නොගැළපෙන්න පුළුවන්. ඔබට බලා ඉන්න, නැත්නම් වචන වෙනස් කරන්න පුළුවන්. ඒවා එවිට හොඳ නම්, හැමෝටම එය එසැණින් පෙනෙනවා. | ☐ | அது சேமிக்கப்பட்டது, ஆனால் இப்போது உங்களுக்கு மட்டுமே தெரியும். சில சொற்கள் இங்கே பொருந்தாமல் இருக்கலாம். நீங்கள் காத்திருக்கலாம், அல்லது சொற்களை மாற்றலாம். அப்போது அவை சரியாக இருந்தால், எல்லோரும் உடனே பார்க்கலாம். | ☐ |
| Take out “{part}”. It looks like a phone number, and everyone can read this. If it is on the item, write it in the private box instead.<br>`errors.validation.takeOutPhone` | “{part}” ඉවත් කරන්න. එය දුරකථන අංකයක් වගේ, මෙය හැමෝටම කියවන්න පුළුවන්. එය භාණ්ඩයේ තියෙනවා නම්, පෞද්ගලික කොටුවේ ලියන්න. | ☐ | “{part}” என்பதை நீக்குங்கள். அது தொலைபேசி எண் போல் உள்ளது, இதை எல்லோரும் படிக்கலாம். அது பொருளில் இருந்தால், தனிப்பட்ட பெட்டியில் எழுதுங்கள். | ☐ |
| Take out “{part}”. It looks like a national ID number, and everyone can read this. If it is on the item, write it in the private box instead.<br>`errors.validation.takeOutNic` | “{part}” ඉවත් කරන්න. එය ජාතික හැඳුනුම්පත් අංකයක් වගේ, මෙය හැමෝටම කියවන්න පුළුවන්. එය භාණ්ඩයේ තියෙනවා නම්, පෞද්ගලික කොටුවේ ලියන්න. | ☐ | “{part}” என்பதை நீக்குங்கள். அது தேசிய அடையாள அட்டை எண் போல் உள்ளது, இதை எல்லோரும் படிக்கலாம். அது பொருளில் இருந்தால், தனிப்பட்ட பெட்டியில் எழுதுங்கள். | ☐ |
| Take out “{part}”. It looks like a student or ID number, and everyone can read this. If it is on the item, write it in the private box instead.<br>`errors.validation.takeOutIdNumber` | “{part}” ඉවත් කරන්න. එය ශිෂ්‍ය හෝ හැඳුනුම් අංකයක් වගේ, මෙය හැමෝටම කියවන්න පුළුවන්. එය භාණ්ඩයේ තියෙනවා නම්, පෞද්ගලික කොටුවේ ලියන්න. | ☐ | “{part}” என்பதை நீக்குங்கள். அது மாணவர் எண் அல்லது அடையாள எண் போல் உள்ளது, இதை எல்லோரும் படிக்கலாம். அது பொருளில் இருந்தால், தனிப்பட்ட பெட்டியில் எழுதுங்கள். | ☐ |
| Use a plain name for the item, for example Blue laptop.<br>`errors.action.useAPlainLabel` | භාණ්ඩයට සරල නමක් දෙන්න, උදාහරණයක් ලෙස නිල් ලැප්ටොප්. | ☐ | பொருளுக்கு எளிய பெயர் கொடுங்கள், எடுத்துக்காட்டாக நீல மடிக்கணினி. | ☐ |
| Only you can see it until then. You can also change its words.<br>`inbox.events.reportHeld.body` | එතෙක් එය පෙනෙන්නේ ඔබට විතරයි. ඔබටම එහි වචන වෙනස් කරන්නත් පුළුවන්. | ☐ | அதுவரை உங்களுக்கு மட்டுமே தெரியும். அதன் சொற்களை நீங்களே மாற்றவும் முடியும். | ☐ |
| Add a description or private details<br>`reportForm.addText` | විස්තරයක් හෝ පෞද්ගලික තොරතුරු එකතු කරන්න | ☐ | விளக்கம் அல்லது தனிப்பட்ட விவரங்களைச் சேர்க்கவும் | ☐ |
| Needs a look<br>`admin.needsALook` | බලන්න ඕනෑ | ☐ | பார்க்க வேண்டியவை | ☐ |
| Our rules read every listing. These are the ones that need a person.<br>`admin.needsALookDetail` | අපගේ නීති හැම දැන්වීමක්ම කියවනවා. කෙනෙක් බලන්න ඕනෑ ඒවා මෙතන තියෙනවා. | ☐ | எங்கள் விதிகள் எல்லாப் பதிவுகளையும் படிக்கின்றன. ஒருவர் பார்க்க வேண்டியவை இங்கே உள்ளன. | ☐ |
| All good. Nothing needs a look right now.<br>`admin.nothingToLookAt` | හැම දෙයක්ම හොඳයි. දැනට බලන්න දෙයක් නැහැ. | ☐ | எல்லாம் சரி. இப்போது பார்க்க எதுவும் இல்லை. | ☐ |
| It is fine<br>`admin.listingIsFine` | මෙය හොඳයි | ☐ | இது சரி | ☐ |
| Hide it<br>`admin.listingHideIt` | සඟවන්න | ☐ | மறைக்கவும் | ☐ |
| Keep it hidden<br>`admin.listingKeepHidden` | සඟවා තබන්න | ☐ | மறைத்தே வைக்கவும் | ☐ |
| Possible phone number<br>`admin.listingReasons.phone` | දුරකථන අංකයක් විය හැක | ☐ | தொலைபேசி எண்ணாக இருக்கலாம் | ☐ |
| Possible national ID number<br>`admin.listingReasons.nic` | ජාතික හැඳුනුම්පත් අංකයක් විය හැක | ☐ | தேசிய அடையாள எண்ணாக இருக்கலாம் | ☐ |
| Possible student or ID number<br>`admin.listingReasons.id-number` | ශිෂ්‍ය හෝ හැඳුනුම් අංකයක් විය හැක | ☐ | மாணவர் அல்லது அடையாள எண்ணாக இருக்கலாம் | ☐ |
| Possible email address<br>`admin.listingReasons.email` | ඊමේල් ලිපිනයක් විය හැක | ☐ | மின்னஞ்சல் முகவரியாக இருக்கலாம் | ☐ |
| Possible bank card number<br>`admin.listingReasons.card` | බැංකු කාඩ්පත් අංකයක් විය හැක | ☐ | வங்கி அட்டை எண்ணாக இருக்கலாம் | ☐ |
| Possible link<br>`admin.listingReasons.link` | සබැඳියක් විය හැක | ☐ | இணைப்பாக இருக்கலாம் | ☐ |
| Possible name of a person<br>`admin.listingReasons.name` | කෙනෙකුගේ නමක් විය හැක | ☐ | ஒருவரின் பெயராக இருக்கலாம் | ☐ |
| Possible social media account<br>`admin.listingReasons.account` | සමාජ මාධ්‍ය ගිණුමක් විය හැක | ☐ | சமூக ஊடகக் கணக்காக இருக்கலாம் | ☐ |
| Possible insult<br>`admin.listingReasons.insult` | අපහාසයක් විය හැක | ☐ | அவமதிப்பாக இருக்கலாம் | ☐ |
| Possible threat<br>`admin.listingReasons.threat` | තර්ජනයක් විය හැක | ☐ | மிரட்டலாக இருக்கலாம் | ☐ |
| Possible sexual words<br>`admin.listingReasons.sexual` | ලිංගික වචන විය හැක | ☐ | பாலியல் சொற்களாக இருக்கலாம் | ☐ |
| Possible advert<br>`admin.listingReasons.selling` | වෙළඳ දැන්වීමක් විය හැක | ☐ | விளம்பரமாக இருக்கலாம் | ☐ |
| Something to read yourself<br>`admin.listingReasons.other` | ඔබම කියවිය යුතු දෙයක් | ☐ | நீங்களே படிக்க வேண்டியது | ☐ |

## 2. Words the matching understands

A missing word means that a real match is not found. A wrong word means that two different items look the same. For each line:

- Cross out words nobody uses, or that mean something else.
- Add everyday words, spelling variants and the English words students write in your letters.
- Watch for one word with two meanings. That does the most harm.

Romanised spellings (Singlish and Tanglish) are in the same file and need the same check.

### Items

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| bottle | බෝතල, වතුර බෝතල, වතුර බෝතල්, ෆ්ලාස්ක්, ෆ්ලෑස්ක්, බොතල | ☐ | போத்தல, தண்ணீர் போத்தல, தண்ணீர்ப் போத்தல, பாட்டில, தண்ணீர் பாட்டில, குடிநீர் போத்தல | ☐ |
| mug | මග් | ☐ | குவளை, மக் | ☐ |
| cup | කෝප්ප | ☐ | கோப்பை | ☐ |
| lunch box | කෑම පෙට්ටි, කෑම පාර්සල, බත් පෙට්ටි, ලන්ච් බොක්ස් | ☐ | உணவுப் பெட்டி, உணவு பெட்டி, சாப்பாட்டுப் பெட்டி, சாப்பாட்டு பெட்டி, டிபன் பாக்ஸ் | ☐ |
| bag | බෑග, බෑග්, බෑගය, බැග, බැග්, මල්ල | ☐ | பை, பேக் | ☐ |
| backpack | පාසල් බෑග, පිටේ බෑග, ඉස්කෝලෙ බෑග, පාසල් මල්ල, බැක්පැක් | ☐ | முதுகுப்பை, முதுகுப் பை, பள்ளிப் பை, புத்தகப் பை, புத்தகப்பை, பேக்பேக் | ☐ |
| handbag | අත් බෑග, අත්බෑග | ☐ | கைப்பை, கைப் பை | ☐ |
| laptop bag | ලැප්ටොප් බෑග | ☐ | மடிக்கணினிப் பை, லேப்டாப் பை | ☐ |
| shopping bag | සිලිසිලි බෑග | ☐ | **none** | ☐ |
| pouch | පවුච් | ☐ | பவுச் | ☐ |
| pencil case | පැන්සල් පෙට්ටි, පැන්සල් කේස්, පෑන් පෙට්ටි | ☐ | பென்சில் பெட்டி, பென்சில் பாக்ஸ் | ☐ |
| wallet | පසුම්බි, මුදල් පසුම්බි, පර්ස්, පර්ස, වොලට්, පසුම්බ | ☐ | பணப்பை, பணப் பை, பர்ஸ, வாலட் | ☐ |
| umbrella | කුඩ | ☐ | குடை | ☐ |
| phone | දුරකථන, ජංගම දුරකථන, ෆෝන්, ෆෝන, ස්මාර්ට් ෆෝන්, මොබයිල් | ☐ | தொலைபேசி, கைபேசி, கைத்தொலைபேசி, கையடக்கத் தொலைபேசி, போன், ஃபோன், மொபைல் | ☐ |
| phone case | ෆෝන් කවර, ෆෝන් කේස් | ☐ | போன் கவர் | ☐ |
| laptop | ලැප්ටොප්, ලැප්, පරිගණක, උකුළු පරිගණක | ☐ | மடிக்கணினி, லேப்டாப், மடிக்கணனி, கணினி | ☐ |
| tablet | ටැබ්, ටැබ්ලට් | ☐ | டேப்லெட், டேப்லட், டேப | ☐ |
| charger | චාජර්, චාජර, චාර්ජර්, චාජ් කරන | ☐ | சார்ஜர, சார்ஜர் | ☐ |
| cable | කේබල්, වයර් | ☐ | வயர், கேபிள | ☐ |
| adapter | ඇඩැප්ටර් | ☐ | அடாப்டர | ☐ |
| power bank | පවර් බෑන්ක් | ☐ | பவர் பேங்க், பவர் பாங்க் | ☐ |
| usb drive | පෙන් ඩ්‍රයිව්, පෙන්ඩ්‍රයිව් | ☐ | பென் டிரைவ், பென்டிரைவ் | ☐ |
| hard drive | හාඩ් ඩිස්ක් | ☐ | ஹார்ட் டிஸ்க் | ☐ |
| mouse | මවුස් | ☐ | மவுஸ் | ☐ |
| keyboard | යතුරු පුවරු | ☐ | விசைப்பலகை | ☐ |
| earphones | ඉයර්ෆෝන්, ඉයර් ෆෝන්, ඉයර්බඩ්, ඉයර් බඩ්, හෑන්ඩ්ස්ෆ්‍රී, හෑන්ඩ් ෆ්‍රී | ☐ | இயர்போன், இயர்ஃபோன், இயர்பட், காதணிபேசி | ☐ |
| headphones | හෙඩ්ෆෝන්, හෙඩ් ෆෝන්, හෙඩ්සෙට්, හෙඩ් සෙට් | ☐ | ஹெட்போன், ஹெட்ஃபோன், ஹெட்செட் | ☐ |
| speaker | ස්පීකර් | ☐ | ஸ்பீக்கர் | ☐ |
| camera | කැමරා, කැමරාව | ☐ | கேமரா, கமரா | ☐ |
| calculator | ගණක යන්ත්‍ර, ගණක යන්ත්‍රය, කැල්කියුලේටර්, කැල්කියුලේටරය, කැල්ක්‍යුලේටර් | ☐ | கால்குலேட்டர், கணிப்பான், கணிப்பொறி, கல்குலேட்டர் | ☐ |
| watch | ඔරලෝසු, අත් ඔරලෝසු, වොච් | ☐ | ஓர்லோசு, கடிகார, கைக்கடிகார, மணிக்கூடு, கைக் கடிகார, வாட்ச் | ☐ |
| glasses | කණ්ණාඩි, ඇස් කණ්ණාඩි, උපැස් | ☐ | மூக்குக்கண்ணாடி, மூக்குக் கண்ணாடி, மூக்கு கண்ணாடி, கண்ணாடி | ☐ |
| sunglasses | අව් කණ්ණාඩි | ☐ | சன்கிளாஸ், குளிர் கண்ணாடி, கூலிங் கிளாஸ் | ☐ |
| glasses case | කණ්ණාඩි පෙට්ටි | ☐ | கண்ணாடி பெட்டி, கண்ணாடிப் பெட்டி | ☐ |
| key | යතුර, යතුරු, යතුරු කැරැල්ල, යතුරු පොදි | ☐ | சாவி, சாவிக்கொத்து, சாவிக் கொத்து, திறப்பு, திறப்புக் கோர்வை | ☐ |
| keychain | යතුරු ටැග්, කී ටැග්, කීටැග් | ☐ | சாவி வளைய, கீ டேக், கீச்செயின் | ☐ |
| id card | හැඳුනුම්පත, හැඳුනුම් පත, ශිෂ්‍ය හැඳුනුම්පත, ජාතික හැඳුනුම්පත, අයි ඩී එක, අයිඩී, අයිඩී කාඩ් | ☐ | அடையாள அட்டை, அடையாளஅட்டை, மாணவர் அட்டை, தேசிய அடையாள அட்டை | ☐ |
| bank card | බැංකු කාඩ්, බැංකු කාඩ්පත, ණයපත, ඒටීඑම් කාඩ් | ☐ | வங்கி அட்டை, கடன் அட்டை, ஏடிஎம் அட்டை | ☐ |
| licence | රියදුරු බලපත්‍ර, රියදුරු බලපත | ☐ | ஓட்டுநர் உரிம, சாரதி அனுமதிப்பத்திர | ☐ |
| passport | ගමන් බලපත්‍ර, පාස්පෝට් | ☐ | கடவுச்சீட்டு, பாஸ்போர்ட் | ☐ |
| ticket | ටිකට් | ☐ | சீசன், சீசன் டிக்கெட், டிக்கெட் | ☐ |
| lanyard | ලැන්යාඩ්, ටැග් පටි | ☐ | லேன்யார்ட் | ☐ |
| notebook | සටහන් පොත, අභ්‍යාස පොත, නෝට් පොත, සීආර් පොත, දිනපොත | ☐ | குறிப்பேடு, குறிப்புப் புத்தக, நோட்டுப் புத்தக, நோட்டு, கொப்பி, பயிற்சிப் புத்தக, நாட்குறிப்பு | ☐ |
| book | පොත, පෙළපොත, පොත් | ☐ | புத்தக, நூல | ☐ |
| file | ෆයිල්, ලිපිගොනු | ☐ | கோப்பு, ஃபைல் | ☐ |
| document | ලේඛන, සහතික | ☐ | ஆவண, சான்றிதழ | ☐ |
| pen | පෑන, පෑන් | ☐ | பேனா, பேனை | ☐ |
| pencil | පැන්සල, පැන්සල් | ☐ | பென்சில, பென்சில் | ☐ |
| marker | මාකර් | ☐ | மார்க்கர் | ☐ |
| ruler | අඩි රූල, අඩිකෝදු | ☐ | அடிக்கோல், அளவுகோல | ☐ |
| eraser | මකන | ☐ | அழிப்பான் | ☐ |
| scissors | කතුර | ☐ | கத்தரிக்கோல் | ☐ |
| stapler | ස්ටේප්ලර් | ☐ | ஸ்டேப்லர் | ☐ |
| ring | මුද්ද, මුදු | ☐ | மோதிர | ☐ |
| necklace | මාල, මාලය, දම්වැල | ☐ | சங்கிலி, கழுத்துச் சங்கிலி | ☐ |
| bracelet | වළල්ල, බ්‍රේස්ලට්, අත්පළඳනාව | ☐ | வளையல, காப்பு, பிரேஸ்லெட் | ☐ |
| earring | කරාබු | ☐ | தோடு, காதணி, கம்மல் | ☐ |
| cap | තොප්පි | ☐ | தொப்பி | ☐ |
| helmet | හෙල්මට් | ☐ | ஹெல்மெட், தலைக்கவச | ☐ |
| jacket | ජැකට්, ජැකට්ටුව, වැහි කබාය, කබාය | ☐ | ஜாக்கெட், ஜக்கெட், மழைக்கோட் | ☐ |
| hoodie | හුඩි, ස්වෙටර් | ☐ | ஹூடி, சுவெட்டர், ஸ்வெட்டர் | ☐ |
| lab coat | ලැබ් කෝට් | ☐ | லேப் கோட் | ☐ |
| shirt | කමිස, ටී ෂර්ට්, ෂර්ට් | ☐ | சட்டை, டீ சர்ட், டிசர்ட் | ☐ |
| trousers | කලිසම | ☐ | காற்சட்டை, கால்சட்டை, பேண்ட் | ☐ |
| shoes | සපත්තු, සපත්තුව | ☐ | சப்பாத்து, காலணி, ஷூ | ☐ |
| slippers | සෙරෙප්පු, සෙරෙප්පුව | ☐ | செருப்பு | ☐ |
| socks | මේස් | ☐ | காலுறை, சாக்ஸ் | ☐ |
| gloves | අත්වැසුම් | ☐ | கையுறை | ☐ |
| scarf | සළුව, ස්කාෆ් | ☐ | சால்வை | ☐ |
| tie | ටයි පටි, ටයි එක | ☐ | டை | ☐ |
| belt | ඉණ පටි, බෙල්ට් | ☐ | பெல்ட், இடுப்புப் பட்டி | ☐ |
| towel | තුවා, තුවාය | ☐ | துவாய், டவல் | ☐ |
| mask | මුඛ ආවරණ | ☐ | மாஸ்க், முகக்கவச | ☐ |
| ball | බෝල | ☐ | பந்து | ☐ |
| bat | පිත්ත | ☐ | மட்டை | ☐ |
| racket | රැකට් | ☐ | ராக்கெட் | ☐ |
| comb | පනාව | ☐ | சீப்பு | ☐ |
| perfume | සුවඳ විලවුන් | ☐ | வாசனைத் திரவிய | ☐ |
| medicine | බෙහෙත් | ☐ | மருந்து | ☐ |
| cash | මුදල්, සල්ලි | ☐ | பண | ☐ |
| toy | සෙල්ලම් බඩු | ☐ | பொம்மை | ☐ |
| guitar | ගිටාර් | ☐ | கிட்டார் | ☐ |

### Colours

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| black | කළු | ☐ | கருப்பு, கறுப்பு, கருமை, கருப்ப, கறுப்ப, கருநிற, கருநிறம் | ☐ |
| white | සුදු | ☐ | வெள்ளை, வெண்மை, வெண்ணிற | ☐ |
| gray | අළු | ☐ | சாம்பல், சாம்பல, சாம்பல்நிற | ☐ |
| red | රතු, තද රතු, මෙරූන් | ☐ | சிவப்பு, சிகப்பு, சிவப்ப, செந்நிற | ☐ |
| orange | තැඹිලි | ☐ | செம்மஞ்சள், ஆரஞ்சு, ஓரேஞ்ச் | ☐ |
| yellow | කහ | ☐ | மஞ்சள், மஞ்சள | ☐ |
| green | කොළ, කොළ පාට | ☐ | பச்சை, பச்ச | ☐ |
| blue | නිල්, තද නිල්, ලා නිල් | ☐ | நீல, நீலம், கருநீல, வெளிர் நீல | ☐ |
| purple | දම්, දම් පාට | ☐ | ஊதா | ☐ |
| pink | රෝස | ☐ | இளஞ்சிவப்பு, இளஞ்சிவப்ப, ரோஸ், ரோசா | ☐ |
| brown | දුඹුරු | ☐ | பழுப்பு, பழுப்ப, மண்ணிற | ☐ |
| beige | ක්‍රීම්, ක්‍රීම් පාට | ☐ | கிரீம் | ☐ |
| silver | රිදී | ☐ | வெள்ளி, வெள்ளிநிற | ☐ |
| gold | රන්, රත්තරන්, රන්වන් | ☐ | தங்க, தங்கநிற, தங்கம், பொன்னிற | ☐ |
| clear | විනිවිද පෙනෙන, පාරදෘශ්‍ය | ☐ | வெளிப்படையான, ஒளிபுகும் | ☐ |
| multicolour | පාට පාට | ☐ | பல வண்ண | ☐ |

### Materials

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| metal | ලෝහ, වානේ, ඇලුමිනියම්, යකඩ | ☐ | உலோக, எஃகு, அலுமினிய, இரும்பு | ☐ |
| plastic | ප්ලාස්ටික්, ප්ලාස්ටික | ☐ | பிளாஸ்டிக், நெகிழி | ☐ |
| glass | වීදුරු | ☐ | கண்ணாடியால், கிளாஸ் | ☐ |
| leather | ලෙදර්, සම්, හම් | ☐ | தோல், தோலால், லெதர் | ☐ |
| fabric | රෙදි, කපු, රෙද්ද | ☐ | துணி, பருத்தி, நைலான் | ☐ |
| rubber | රබර්, රබර | ☐ | ரப்பர் | ☐ |
| silicone | සිලිකන් | ☐ | சிலிக்கான், சிலிகான் | ☐ |
| wood | දැව, ලී | ☐ | மர, மரத்தால், மரத்தாலான | ☐ |
| paper | කඩදාසි | ☐ | காகித, காகிதம், அட்டைப்பெட்டி | ☐ |

### Shapes

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| round | රවුම්, වටකුරු | ☐ | வட்ட, வட்டமான | ☐ |
| oval | ඕවල්, ඉලිප්සාකාර | ☐ | நீள்வட்ட, நீள்வட்டமான | ☐ |
| square | හතරැස්, සමචතුරස්‍ර | ☐ | சதுர, சதுரமான | ☐ |
| rectangular | සෘජුකෝණාස්‍ර, දිග හතරැස් | ☐ | செவ்வக, செவ்வகமான | ☐ |
| cylindrical | සිලින්ඩරාකාර | ☐ | உருளை, உருளையான | ☐ |
| triangular | ත්‍රිකෝණ, ත්‍රිකෝණාකාර | ☐ | முக்கோண, முக்கோணமான | ☐ |
| heart shaped | හෘද හැඩැති, හදවත් හැඩේ | ☐ | இதய வடிவ, இதயவடிவ | ☐ |
| flat | පැතලි | ☐ | தட்டையான | ☐ |

### Marks and features

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| sticker | ස්ටිකර්, ස්ටිකරය | ☐ | ஸ்டிக்கர், ஒட்டி | ☐ |
| name tag | නම ලියලා, නම ලියපු, නම ගහලා | ☐ | பெயர் எழுதிய, பெயர் சீட்டு, பெயர் எழுதப்பட்ட | ☐ |
| initials | මුලකුරු | ☐ | முதலெழுத்து, இனிஷியல் | ☐ |
| logo | ලාංඡන, ලෝගෝ | ☐ | சின்னம், லோகோ | ☐ |
| engraving | කොටලා, කැටයම් | ☐ | பொறிக்கப்பட்ட | ☐ |
| zip | සිප් | ☐ | ஜிப் | ☐ |
| strap | පටි | ☐ | பட்டி, வார் | ☐ |
| handle | හැන්ඩ්ල් | ☐ | கைப்பிடி | ☐ |
| pocket | සාක්කු | ☐ | பாக்கெட், பை அறை | ☐ |
| lid | මූඩි, පියන | ☐ | மூடி | ☐ |
| crack | පැළුණු, කැඩුණු, කැඩිච්ච | ☐ | உடைந்த, விரிசல் | ☐ |
| scratch | සීරීම්, සීරුණු, සීරිච්ච | ☐ | கீறல் | ☐ |
| dent | තැළුණු, තැලිච්ච | ☐ | நசுங்கிய | ☐ |
| torn | ඉරුණු, ඉරිච්ච | ☐ | கிழிந்த | ☐ |
| stain | පැල්ලම් | ☐ | கறை | ☐ |
| striped | ඉරි | ☐ | கோடு போட்ட, கோடுகள் | ☐ |
| dotted | තිත් | ☐ | புள்ளி, புள்ளிகள் | ☐ |
| checked | කොටු කොටු | ☐ | கட்டம் போட்ட | ☐ |
| floral | මල් මල්, මල් වැටුණු | ☐ | பூ, பூக்கள் | ☐ |
| small | කුඩා, පොඩි, පුංචි | ☐ | சின்ன, சிறிய | ☐ |
| large | ලොකු, විශාල | ☐ | பெரிய | ☐ |
| folding | නැවෙන | ☐ | மடக்கக்கூடிய | ☐ |
| wireless | රැහැන් රහිත | ☐ | வயர்லெஸ், கம்பியில்லா | ☐ |

## 3. Rude words and adverts

These words hide a public listing until staff look at it, or only ask staff to look. They are in `lib/language/listing-rules.ts`, together with romanised spellings that need the same check. The rows contain strong insults on purpose. `*` means that more letters may follow.

- A wrong word hides an honest report. Move words with an innocent meaning to "asks staff", or cross them out.
- A missing word means that staff are not asked. Add what students really write.
- Left out on purpose: kariya, badu, redda, puka, oththa, sunni, demala, balla, mayir and பொறுக்கி. Each has a normal meaning that fits a lost item. Is that right?

| Meaning | Sinhala letters | OK | Tamil letters | OK |
| --- | --- | --- | --- | --- |
| insult, hides | හුත්ත*, හුත්තා*, හුත්ති*, හුකන*, හුකන්න, හුකප*, පකයා*, පකයෝ, පකය, පකෝ, පොන්නය*, පොන්නයෝ, වේසි*, වේසියේ*, කැරියා, කැරියෝ, කැරියෙක්, පර දෙමළ* | ☐ | புண்டை*, கூதி, தேவடியா*, தேவிடியா*, ஓத்தா, ஙோத்தா | ☐ |
| insult, asks staff | මෝඩයා*, මෝඩයෙක්, මෝඩයෝ, මෝඩයො, පිස්සෙක්, හොරා, හොරෙක්, හොරු, තක්කඩියා*, තක්කඩියෙක්, බැල්ලි*, බල්ලෝ, මෝඩ හැත්ත*, හොර හැත්ත*, සක්කිලි*, ගොන් හරකා, හම්බයා* | ☐ | முட்டாள்*, திருடன்*, திருடர்கள், நாயே, நாய்ப்பயல*, பயலே, திருட்டுப் பயல*, லூசு, அயோக்கியன்*, சனியனே, மடையன் | ☐ |
| threat, hides | **none** | ☐ | கொன்னுடுவேன், கொன்றுவிடுவேன், கொல்லுவேன், கொல்வேன், கொன்னுருவேன், கொலை செய்வேன் | ☐ |
| threat, asks staff | මරනවා, මරන්න, මරලා දානවා, කකුල් කඩ*, අත කඩ* | ☐ | கையை உடை*, காலை உடை*, கொலை பண்ணுவேன் | ☐ |
| sexual words, hides | වල් කතා*, වල් වීඩියෝ*, ලිංගික සේවා* | ☐ | செக்ஸ் வீடியோ*, ஆபாச வீடியோ*, ஆபாச படம்* | ☐ |
| sexual words, asks staff | ලිංගික, සෙක්ස් | ☐ | செக்ஸ், ஆபாச* | ☐ |
| offer, hides with a price or a second sign | විකුනන්න, විකිනීමට, විකිනීමට ඇත, විකුනනවා, ඇනවුම් කරන්න, ඇනවුම් කිරීමට | ☐ | விற்பனைக்கு, விற்பனை செய்*, விற்கிறேன், விற்கப்படும் | ☐ |
| sign of an advert, asks staff | අඩු මිලට, කුලියට, මසකට 5000, අඩුම මිල* | ☐ | வாடகைக்கு, மாதம் 5000, குறைந்த விலை*, ஆர்டர் செய்*, இலவச டெலிவரி | ☐ |

## 4. Questions we already have

- The English texts say "staff", "custodian" and "desk" for the same people. Does your language use one clear word for them?
- Is the word for "claim" clear to somebody who never made one?
- "Not enough evidence yet" and "Weak evidence" must not sound like "this person is lying". Do they?
- The list above has no Tamil or Sinhala word where it says **none**. What do people say?
