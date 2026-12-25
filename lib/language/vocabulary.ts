/**
 * Word lists behind lib/language/concepts.ts.
 *
 * Each line is `canonical term: variant, variant, ...`; the canonical term itself is
 * always accepted. A variant may be several words. Sinhala and Tamil variants are
 * written as stems: concepts.ts strips the usual case endings before looking them up,
 * so බෝතල covers බෝතලය, බෝතලයක් and බෝතලේ, and புத்தக covers புத்தகம் and புத்தகத்தை.
 *
 * Words that mean something else in everyday use are left out on purpose, for example
 * romanised "kuda" (umbrella, but also "small"), "ran" (gold) and "pansala" (temple).
 */

export const ITEMS = `
bottle: water bottle, drink bottle, drinking bottle, sports bottle, flask, hydro flask, vacuum flask, thermos, tumbler, sipper, bottel, බෝතල, වතුර බෝතල, වතුර බෝතල්, ෆ්ලාස්ක්, ෆ්ලෑස්ක්, බොතල, bothalaya, bothalayak, bothale, bothalak, botalaya, botale, bothal, wathura bothalaya, wathura bothale, watura bothale, watura botale, wathura botale, போத்தல, தண்ணீர் போத்தல, தண்ணீர்ப் போத்தல, பாட்டில, தண்ணீர் பாட்டில, குடிநீர் போத்தல, pothal, thanni bothal, thanneer bothal, thanni bottle, thaneer pothal
mug: coffee mug, travel mug, මග්, குவளை, மக்
cup: කෝප්ප, koppaya, koppe, கோப்பை
lunch box: lunchbox, lunch case, tiffin, tiffin box, tiffin carrier, food container, food box, bento, bento box, tupperware, කෑම පෙට්ටි, කෑම පාර්සල, බත් පෙට්ටි, ලන්ච් බොක්ස්, kaema pettiya, kema pettiya, kama pettiya, bath pettiya, உணவுப் பெட்டி, உணவு பெட்டி, சாப்பாட்டுப் பெட்டி, சாப்பாட்டு பெட்டி, டிபன் பாக்ஸ், sappattu petti, saapaattu petti
bag: බෑග, බෑග්, බෑගය, බැග, බැග්, මල්ල, malla, mallak, malle, பை, பேக், pai, paiyai, baag, bagaya, bagayak, bage
backpack: back pack, rucksack, knapsack, haversack, school bag, schoolbag, book bag, bookbag, jansport, පාසල් බෑග, පිටේ බෑග, ඉස්කෝලෙ බෑග, පාසල් මල්ල, බැක්පැක්, iskole bag, pasal bag, முதுகுப்பை, முதுகுப் பை, பள்ளிப் பை, புத்தகப் பை, புத்தகப்பை, பேக்பேக்
handbag: hand bag, shoulder bag, sling bag, crossbody bag, cross body bag, tote, tote bag, clutch bag, අත් බෑග, අත්බෑග, ath bag, ath bagaya, கைப்பை, கைப் பை, kaippai
laptop bag: laptop case, laptop sleeve, computer bag, ලැප්ටොප් බෑග, மடிக்கணினிப் பை, லேப்டாப் பை
shopping bag: paper bag, plastic bag, carrier bag, siri siri bag, සිලිසිලි බෑග
pouch: zip pouch, cosmetic bag, makeup bag, make up bag, toiletry bag, පවුච්, பவுச்
pencil case: pencilcase, pencil box, pencil pouch, pen case, geometry box, instrument box, පැන්සල් පෙට්ටි, පැන්සල් කේස්, පෑන් පෙට්ටි, pansal pettiya, pensal pettiya, பென்சில் பெட்டி, பென்சில் பாக்ஸ்
wallet: purse, billfold, card holder, cardholder, money purse, coin purse, පසුම්බි, මුදල් පසුම්බි, පර්ස්, පර්ස, වොලට්, pasumbiya, pasumbi, pasumbiyak, mudal pasumbiya, parsaya, පසුම්බ, பணப்பை, பணப் பை, பர்ஸ, வாலட், panappai, panapai, porse
umbrella: umberella, umbrela, parasol, brolly, කුඩ, kudaya, kudayak, kude, குடை, kudai, kudaiyai
phone: mobile, mobile phone, cell phone, cellphone, smartphone, smart phone, handphone, iphone, i phone, android phone, telephone, fone, දුරකථන, ජංගම දුරකථන, ෆෝන්, ෆෝන, ස්මාර්ට් ෆෝන්, මොබයිල්, durakathanaya, jangama durakathanaya, phon, தொலைபேசி, கைபேசி, கைத்தொலைபேசி, கையடக்கத் தொலைபேசி, போன், ஃபோன், மொபைல், tholaipesi, kaipesi
phone case: phone cover, phone pouch, mobile cover, mobile case, back cover, iphone case, iphone cover, ෆෝන් කවර, ෆෝන් කේස්, போன் கவர்
laptop: lap top, laptop computer, notebook computer, macbook, chromebook, thinkpad, ලැප්ටොප්, ලැප්, පරිගණක, උකුළු පරිගණක, pariganakaya, மடிக்கணினி, லேப்டாப், மடிக்கணனி, கணினி, madikkanini
tablet: ipad, i pad, tablet computer, kindle, e reader, ටැබ්, ටැබ්ලට්, டேப்லெட், டேப்லட், டேப
charger: laptop charger, phone charger, charging brick, power brick, wall charger, power adapter, power adaptor, චාජර්, චාජර, චාර්ජර්, චාජ් කරන, chaja, charjer, சார்ஜர, சார்ஜர்
cable: charging cable, usb cable, charger cable, type c cable, lightning cable, data cable, cord, කේබල්, වයර්, வயர், கேபிள
adapter: adaptor, dongle, usb hub, ඇඩැප්ටර්, அடாப்டர
power bank: powerbank, portable charger, battery pack, පවර් බෑන්ක්, பவர் பேங்க், பவர் பாங்க்
usb drive: usb, usb stick, pen drive, pendrive, flash drive, thumb drive, memory stick, පෙන් ඩ්‍රයිව්, පෙන්ඩ්‍රයිව්, பென் டிரைவ், பென்டிரைவ்
hard drive: hard disk, harddisk, external drive, ssd, හාඩ් ඩිස්ක්, ஹார்ட் டிஸ்க்
mouse: computer mouse, wireless mouse, මවුස්, மவுஸ்
keyboard: යතුරු පුවරු, விசைப்பலகை
earphones: earphone, ear phone, ear phones, earbud, earbuds, ear bud, ear buds, airpod, airpods, air pods, air pod, galaxy buds, handsfree, hands free, handfree, ඉයර්ෆෝන්, ඉයර් ෆෝන්, ඉයර්බඩ්, ඉයර් බඩ්, හෑන්ඩ්ස්ෆ්‍රී, හෑන්ඩ් ෆ්‍රී, earfone, இயர்போன், இயர்ஃபோன், இயர்பட், காதணிபேசி
headphones: headphone, head phone, head phones, headset, head set, හෙඩ්ෆෝන්, හෙඩ් ෆෝන්, හෙඩ්සෙට්, හෙඩ් සෙට්, ஹெட்போன், ஹெட்ஃபோன், ஹெட்செட்
speaker: bluetooth speaker, ස්පීකර්, ஸ்பீக்கர்
camera: dslr, webcam, කැමරා, කැමරාව, kamarawa, கேமரா, கமரா
calculator: scientific calculator, calc, calculater, ගණක යන්ත්‍ර, ගණක යන්ත්‍රය, කැල්කියුලේටර්, කැල්කියුලේටරය, කැල්ක්‍යුලේටර්, ganaka yanthraya, கால்குலேட்டர், கணிப்பான், கணிப்பொறி, கல்குலேட்டர்
watch: wristwatch, wrist watch, smartwatch, smart watch, apple watch, fitness band, ඔරලෝසු, අත් ඔරලෝසු, වොච්, ஓர்லோசு, oralosuwa, orlosuwa, orolosuwa, ath oralosuwa, கடிகார, கைக்கடிகார, மணிக்கூடு, கைக் கடிகார, வாட்ச், kadikaram, kaikadikaram, manikoodu
glasses: spectacles, spectacle, eyeglasses, eye glasses, reading glasses, specs, eyewear, කණ්ණාඩි, ඇස් කණ්ණාඩි, උපැස්, kannadi, kannadiya, as kannadi, as kannadiya, aes kannadi, மூக்குக்கண்ணாடி, மூக்குக் கண்ணாடி, மூக்கு கண்ணாடி, கண்ணாடி, mookku kannadi, mukku kannadi
sunglasses: sun glasses, sunglass, ray ban, rayban, අව් කණ්ණාඩි, aw kannadi, aw kannadiya, சன்கிளாஸ், குளிர் கண்ணாடி, கூலிங் கிளாஸ்
glasses case: spectacle case, spectacles case, glasses box, specs case, sunglasses case, කණ්ණාඩි පෙට්ටි, கண்ணாடி பெட்டி, கண்ணாடிப் பெட்டி
key: key bunch, bunch of keys, key set, door key, room key, bike key, car key, යතුර, යතුරු, යතුරු කැරැල්ල, යතුරු පොදි, yathura, yathurak, yathuru, yatura, yaturu, yathuru karalla, சாவி, சாவிக்கொத்து, சாவிக் கொத்து, திறப்பு, திறப்புக் கோர்வை, saavi, savi, thirappu
keychain: key chain, key tag, keytag, key ring, keyring, key holder, යතුරු ටැග්, කී ටැග්, කීටැග්, yathuru tag, சாவி வளைய, கீ டேக், கீச்செயின்
id card: idcard, identity card, national identity card, national id, student id, student card, student id card, campus id, campus card, university id, staff id, staff card, employee id, nic, id, identification card, library card, හැඳුනුම්පත, හැඳුනුම් පත, ශිෂ්‍ය හැඳුනුම්පත, ජාතික හැඳුනුම්පත, අයි ඩී එක, අයිඩී, අයිඩී කාඩ්, handunumpatha, hadunumpatha, hendunumpatha, hadunum patha, handunum patha, அடையாள அட்டை, அடையாளஅட்டை, மாணவர் அட்டை, தேசிய அடையாள அட்டை, adaiyala attai, adayala attai
bank card: atm card, debit card, credit card, visa card, master card, mastercard, බැංකු කාඩ්, බැංකු කාඩ්පත, ණයපත, ඒටීඑම් කාඩ්, வங்கி அட்டை, கடன் அட்டை, ஏடிஎம் அட்டை
licence: driving licence, driving license, drivers license, driver license, license, රියදුරු බලපත්‍ර, රියදුරු බලපත, riyaduru balapathraya, ஓட்டுநர் உரிம, சாரதி அனுமதிப்பத்திர
passport: ගමන් බලපත්‍ර, පාස්පෝට්, gaman balapathraya, கடவுச்சீட்டு, பாஸ்போர்ட்
ticket: season ticket, bus ticket, train ticket, season, ටිකට්, சீசன், சீசன் டிக்கெட், டிக்கெட்
lanyard: id tag, id holder, ලැන්යාඩ්, ටැග් පටි, லேன்யார்ட்
notebook: note book, exercise book, cr book, copy book, writing pad, note pad, notepad, diary, journal, සටහන් පොත, අභ්‍යාස පොත, නෝට් පොත, සීආර් පොත, දිනපොත, satahan potha, note potha, குறிப்பேடு, குறிப்புப் புத்தக, நோட்டுப் புத்தக, நோட்டு, கொப்பி, பயிற்சிப் புத்தக, நாட்குறிப்பு, koppi
book: textbook, text book, novel, library book, පොත, පෙළපොත, පොත්, potha, pothak, poth, pothe, புத்தக, நூல, puththagam, puthagam, puthakam, puththakam
file: folder, document file, binder, ring binder, ෆයිල්, ලිපිගොනු, கோப்பு, ஃபைல்
document: documents, certificate, letter, papers, ලේඛන, සහතික, sahathikaya, ஆவண, சான்றிதழ
pen: ballpoint, ball pen, ballpoint pen, fountain pen, gel pen, stylus, stylus pen, පෑන, පෑන්, paena, paenak, pena, penak, பேனா, பேனை, penai
pencil: පැන්සල, පැන්සල්, pensala, pensalak, pansalak, பென்சில, பென்சில்
marker: highlighter, whiteboard marker, marker pen, highlighter pen, මාකර්, மார்க்கர்
ruler: foot ruler, scale ruler, අඩි රූල, අඩිකෝදු, adi rula, அடிக்கோல், அளவுகோல
eraser: rubber eraser, මකන, makanaya, அழிப்பான்
scissors: scissor, කතුර, kathura, கத்தரிக்கோல்
stapler: ස්ටේප්ලර්, ஸ்டேப்லர்
ring: finger ring, wedding ring, මුද්ද, මුදු, mudda, muddak, மோதிர, mothiram, modhiram
necklace: chain, neck chain, pendant, locket, මාල, මාලය, දම්වැල, maalaya, damwela, சங்கிலி, கழுத்துச் சங்கிலி, sangili
bracelet: bangle, wristband, wrist band, වළල්ල, බ්‍රේස්ලට්, අත්පළඳනාව, walalla, வளையல, காப்பு, பிரேஸ்லெட்
earring: ear ring, ear rings, earrings, ear stud, ear studs, කරාබු, karabu, karabuwa, தோடு, காதணி, கம்மல், thodu
cap: baseball cap, hat, sun hat, beanie, තොප්පි, thoppiya, toppiya, thoppiyak, thoppi, தொப்பி
helmet: crash helmet, bike helmet, හෙල්මට්, helmat, ஹெல்மெட், தலைக்கவச
jacket: coat, raincoat, rain coat, blazer, windbreaker, ජැකට්, ජැකට්ටුව, වැහි කබාය, කබාය, jaket, jakat, kabaya, ஜாக்கெட், ஜக்கெட், மழைக்கோட்
hoodie: hoody, sweater, sweatshirt, jumper, pullover, cardigan, හුඩි, ස්වෙටර්, ஹூடி, சுவெட்டர், ஸ்வெட்டர்
lab coat: laboratory coat, white coat, ලැබ් කෝට්, லேப் கோட்
shirt: t shirt, tshirt, tee shirt, polo shirt, blouse, jersey, කමිස, ටී ෂර්ට්, ෂර්ට්, kamisaya, kameesaya, சட்டை, டீ சர்ட், டிசர்ட், sattai
trousers: trouser, pants, jeans, shorts, කලිසම, kalisama, காற்சட்டை, கால்சட்டை, பேண்ட்
shoes: shoe, sneaker, sneakers, trainers, boots, boot, football boots, සපත්තු, සපත්තුව, sapaththu, sapattu, sapathu, சப்பாத்து, காலணி, ஷூ, sappaththu
slippers: slipper, sandal, sandals, flip flop, flip flops, flipflops, සෙරෙප්පු, සෙරෙප්පුව, serappu, sereppu, செருப்பு, seruppu
socks: sock, මේස්, காலுறை, சாக்ஸ்
gloves: glove, අත්වැසුම්, atwasum, கையுறை
scarf: shawl, සළුව, ස්කාෆ්, saluwa, சால்வை
tie: necktie, ටයි පටි, ටයි එක, டை
belt: waist belt, ඉණ පටි, බෙල්ට්, ina patiya, பெல்ட், இடுப்புப் பட்டி
towel: තුවා, තුවාය, thuwaya, துவாய், டவல்
mask: face mask, මුඛ ආවරණ, மாஸ்க், முகக்கவச
ball: football, cricket ball, basketball, volleyball, tennis ball, බෝල, bolaya, பந்து, panthu
bat: cricket bat, පිත්ත, piththa, மட்டை
racket: racquet, badminton racket, tennis racket, රැකට්, ராக்கெட்
comb: hair brush, hairbrush, පනාව, panawa, சீப்பு, seeppu
perfume: body spray, deodorant, සුවඳ විලවුන්, வாசனைத் திரவிய
medicine: pills, inhaler, බෙහෙත්, beheth, மருந்து, marunthu
cash: money, banknote, bank note, මුදල්, සල්ලි, salli, பண, panam
toy: plush, plushie, teddy, teddy bear, soft toy, stuffed toy, සෙල්ලම් බඩු, பொம்மை
guitar: ගිටාර්, கிட்டார்
`

export const COLORS = `
black: jet black, matte black, matt black, කළු, kalu, kaluu, kaalu, கருப்பு, கறுப்பு, கருமை, கருப்ப, கறுப்ப, கருநிற, கருநிறம், karuppu, karupu
white: off white, ivory, සුදු, sudu, suddu, வெள்ளை, வெண்மை, வெண்ணிற, vellai, vellay
gray: grey, ash, charcoal, slate, අළු, alu, சாம்பல், சாம்பல, சாம்பல்நிற, saambal, sambal niram
red: maroon, crimson, scarlet, burgundy, රතු, තද රතු, මෙරූන්, rathu, ratu, rathupaata, சிவப்பு, சிகப்பு, சிவப்ப, செந்நிற, sivappu, sigappu, sikappu
orange: තැඹිලි, thambili, tambili, செம்மஞ்சள், ஆரஞ்சு, ஓரேஞ்ச், semmanjal
yellow: lemon yellow, mustard, කහ, kaha, மஞ்சள், மஞ்சள, manjal, manchal
green: olive, olive green, lime green, mint green, dark green, light green, කොළ, කොළ පාට, kola, kolapata, பச்சை, பச்ச, pachai, pachchai
blue: navy, navy blue, dark blue, light blue, sky blue, royal blue, azure, නිල්, තද නිල්, ලා නිල්, nil, niil, thada nil, நீல, நீலம், கருநீல, வெளிர் நீல, neelam, neela, nilam
purple: violet, lavender, lilac, mauve, දම්, දම් පාට, dam pata, dam paata, ஊதா, oodha, ootha, ootha niram
pink: magenta, hot pink, fuchsia, රෝස, rosa, இளஞ்சிவப்பு, இளஞ்சிவப்ப, ரோஸ், ரோசா, ilanjsivappu, ilansivappu
brown: chocolate brown, tan, දුඹුරු, dumburu, dumbru, பழுப்பு, பழுப்ப, மண்ணிற, pazhuppu, paluppu
beige: cream, cream colour, cream color, khaki, off cream, ක්‍රීම්, ක්‍රීම් පාට, கிரீம்
silver: chrome, රිදී, ridi, வெள்ளி, வெள்ளிநிற
gold: golden, rose gold, රන්, රත්තරන්, රන්වන්, ran pata, ran paata, raththaran, raththaran pata, தங்க, தங்கநிற, தங்கம், பொன்னிற, thanga niram
clear: transparent, see through, translucent, විනිවිද පෙනෙන, පාරදෘශ්‍ය, வெளிப்படையான, ஒளிபுகும்
multicolour: multicolor, multi colour, multi color, multicoloured, multicolored, rainbow, colourful, colorful, පාට පාට, பல வண்ண
`

export const MATERIALS = `
metal: metallic, steel, stainless steel, stainless, aluminium, aluminum, iron, brass, copper, titanium, tin, ලෝහ, වානේ, ඇලුමිනියම්, යකඩ, loha, wanee, yakada, உலோக, எஃகு, அலுமினிய, இரும்பு, ulogam
plastic: acrylic, pvc, polycarbonate, ප්ලාස්ටික්, ප්ලාස්ටික, plastik, பிளாஸ்டிக், நெகிழி
glass: වීදුරු, weeduru, viduru, கண்ணாடியால், கிளாஸ்
leather: leatherette, faux leather, pu leather, suede, ලෙදර්, සම්, හම්, letharr, lether, தோல், தோலால், லெதர்
fabric: cloth, cotton, canvas, nylon, polyester, denim, wool, woollen, woolen, knitted, රෙදි, කපු, රෙද්ද, redi, reddi, துணி, பருத்தி, நைலான், thuni
rubber: රබර්, රබර, rabar, ரப்பர்
silicone: silicon, සිලිකන්, சிலிக்கான், சிலிகான்
wood: wooden, bamboo, timber, දැව, ලී, மர, மரத்தால், மரத்தாலான
paper: cardboard, කඩදාසි, kadadasi, காகித, காகிதம், அட்டைப்பெட்டி
`

export const SHAPES = `
round: circular, circle, රවුම්, වටකුරු, rawum, raum, watakuru, வட்ட, வட்டமான, vattam, vattamana
oval: elliptical, ඕවල්, ඉලිප්සාකාර, நீள்வட்ட, நீள்வட்டமான
square: හතරැස්, සමචතුරස්‍ර, hatharas, hataras, சதுர, சதுரமான, sathuram
rectangular: rectangle, oblong, සෘජුකෝණාස්‍ර, දිග හතරැස්, செவ்வக, செவ்வகமான
cylindrical: cylinder, tube shaped, සිලින්ඩරාකාර, உருளை, உருளையான
triangular: triangle, ත්‍රිකෝණ, ත්‍රිකෝණාකාර, முக்கோண, முக்கோணமான
heart shaped: heart shape, heart, හෘද හැඩැති, හදවත් හැඩේ, இதய வடிவ, இதயவடிவ
flat: පැතලි, pathali, தட்டையான
`

export const FEATURES = `
sticker: decal, ස්ටිකර්, ස්ටිකරය, istikar, ஸ்டிக்கர், ஒட்டி
name tag: name label, name written, name on it, නම ලියලා, නම ලියපු, නම ගහලා, nama liyala, nama gahala, பெயர் எழுதிய, பெயர் சீட்டு, பெயர் எழுதப்பட்ட
initials: initial, monogram, මුලකුරු, முதலெழுத்து, இனிஷியல்
logo: சின்னம், emblem, crest, badge, ලාංඡන, ලෝගෝ, லோகோ
engraving: engraved, carved, කොටලා, කැටයම්, பொறிக்கப்பட்ட
zip: zipper, zipped, සිප්, zipa, ஜிப்
strap: shoulder strap, wrist strap, පටි, patiya, பட்டி, வார்
handle: හැන්ඩ්ල්, கைப்பிடி
pocket: side pocket, front pocket, සාක්කු, sakkuwa, பாக்கெட், பை அறை
lid: bottle cap, bottle top, screw cap, මූඩි, පියන, moodiya, mudiya, மூடி
crack: cracked, broken, broken screen, පැළුණු, කැඩුණු, කැඩිච්ච, palunu, kadunu, kadichcha, உடைந்த, விரிசல்
scratch: scratched, scuff, scuffed, scuff mark, සීරීම්, සීරුණු, සීරිච්ච, seerila, கீறல்
dent: dented, තැළුණු, තැලිච්ච, thalila, நசுங்கிய
torn: tear, ripped, ඉරුණු, ඉරිච්ච, irila, irichcha, கிழிந்த
stain: stained, paint mark, පැල්ලම්, pallam, கறை
striped: stripes, stripe, ඉරි, iri iri, கோடு போட்ட, கோடுகள்
dotted: polka dot, polka dots, dots, තිත්, thith, புள்ளி, புள்ளிகள்
checked: checkered, chequered, tartan, plaid, කොටු කොටු, kotu kotu, கட்டம் போட்ட
floral: flower, flowers, flowery, flower print, මල් මල්, මල් වැටුණු, mal mal, பூ, பூக்கள்
small: சின்ன, tiny, little, කුඩා, පොඩි, podi, punchi, පුංචි, சிறிய, siriya, chinna
large: big, huge, ලොකු, විශාල, loku, wishala, பெரிய, periya
folding: foldable, collapsible, නැවෙන, மடக்கக்கூடிய
wireless: bluetooth, රැහැන් රහිත, வயர்லெஸ், கம்பியில்லா
`

/**
 * A narrower item and the wider word people also use for it. "Lost bag" and
 * "found backpack" may be the same thing; two different narrow items are not.
 */
export const BROADER: Readonly<Record<string, string>> = {
  backpack: "bag",
  handbag: "bag",
  "laptop bag": "bag",
  "shopping bag": "bag",
  pouch: "bag",
  "pencil case": "bag",
  headphones: "earphones",
  mug: "cup",
  sunglasses: "glasses",
  notebook: "book",
  keychain: "key",
  hoodie: "jacket",
  "lab coat": "jacket",
  "bank card": "card",
  "id card": "card",
  licence: "card",
}

/** Everyday phrases that contain a listed word but mean something else. */
export const NOT_CONCEPTS = [
  "යතුරු පැදිය",
  "යතුරු පැදි",
  "yathuru padiya",
  "yathurupadiya",
  "black board",
  "white board",
  "green house",
  "phone number",
  "phone call",
  "mobile number",
  "දුරකථන අංකය",
  "තොරතුරු පොත",
  "தொலைபேசி எண்",
  "book shop",
  "key board",
  "watch out",
  "in the pocket",
  "parking lot",
  "tea shop",
]

/** Words that carry no evidence, in English, Sinhala, Tamil and romanised spellings. */
export const STOP_WORDS = `
a an and any are as at be been but by can colour coloured color colored did do for from had has have he her here his i im in into is it its itself
like left lost found find missing misplaced item items thing things me mine my near next of off on one or our out over own please probably see she since small-ish so some somewhere
that the their them then there these they this those to today tomorrow under up very was we were when where which while who with within yesterday you your
about after again all also am around because before between both during each few how if inside just maybe more most no not now only other outside same should such than through too until what will would
එක එකක් එකේ එකට මගේ මම මට අපේ ඔබේ ඒ මේ සහ හා ඇති තියෙන තිබුණු තිබුණා තිබ්බ තියෙනවා නැති නැතිවුණා නැතිවූ නැතිවුනා වුණා වුනා විය ඉතා වගේ පාට පැහැති පැහැය වර්ණය වර්ණ ළඟ ලඟ ළග තුළ තුල ඇතුළේ උඩ යට ඊයේ අද හමුවුණා හමුවිය හම්බවුණා සොයාගත් අහිමි විසින් සමග එක්ක ගොඩක් දෙකක්
ஒரு என் எனது என்னுடைய நான் எங்கள் உங்கள் இது அது இந்த அந்த மற்றும் உள்ள இருந்த இருக்கும் நிற நிறம் நிறத்தில் நிறமுள்ள நிறமான வண்ண வண்ணம் தொலைந்த தொலைந்தது காணாமல் போன கண்டெடுத்த கண்டுபிடித்த கிடைத்த அருகில் மேல் கீழ் நேற்று இன்று போல் மிகவும் உடன் கொண்ட
eka ekak eke ekata ekath mage mama mata ape oya oyage meka saha ha aethi athi thiyena thiyana thibuna tibuna thibba thiyenawa tiyenawa nathi nethi nathiuna nathivuna una wage pata paata paatai langa laga athule uda yata iye ada hambuna hambauna samaga ekka godak
oru enathu ennudaiya naan enga unga ithu athu intha antha matrum ulla irundha iruntha niram nira nirathil vannam tholaintha tholanthuducchu kidaitha pakkathil netru indru pola romba
`
