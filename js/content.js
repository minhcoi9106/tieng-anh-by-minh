/* content.js — Lộ trình ngữ pháp, khung quy tắc tiếng Việt, chủ đề.
   Mỗi bài (unit): id, lv (nhóm), title, sum (tóm tắt 1–2 câu), table (bảng), ex (ví dụ [en, vi]),
   tips (mẹo, lỗi hay gặp), allow (mô tả tiếng Anh cho AI: cấu trúc được phép dùng khi đã học bài này). */
window.App = window.App || {};
(function (A) {
  const LEVELS = [
    { id: 'G1', name: 'Nền tảng', note: 'Câu ngắn ở hiện tại. Trình độ A1.' },
    { id: 'G2', name: 'Đoạn ngắn', note: 'Câu hỏi, đang làm, quá khứ, tương lai. A1 lên A2.' },
    { id: 'G3', name: 'Câu dài', note: 'Nối câu, hoàn thành, bị động, điều kiện. A2 lên B1.' },
    { id: 'G4', name: 'Đọc độc lập', note: 'Truyện, văn bản thật, tài liệu kỹ thuật. B1.' }
  ];

  const UNITS = [
    /* ---------------- G1 ---------------- */
    {
      id: 'g1-be', lv: 'G1', title: 'Động từ to be: am / is / are',
      sum: 'I đi với am. He, she, it (một người, một vật) đi với is. You, we, they (số nhiều) đi với are. Sau to be thường là tính từ (bận, mệt), nghề, hoặc nơi chốn.',
      table: [['Chủ ngữ', 'to be', 'Viết tắt'], ['I', 'am', "I'm"], ['He / She / It / Lan / my mother', 'is', "he's, she's, it's"], ['You / We / They / Lan and Nam', 'are', "you're, we're, they're"]],
      ex: [['I am busy on Monday morning.', 'Tôi bận vào sáng thứ Hai.'], ['She is a teacher.', 'Cô ấy là giáo viên.'], ['They are at home.', 'Họ ở nhà.']],
      tips: ['Tính từ (free, busy, tired, happy) không đứng một mình sau chủ ngữ. Mẹo: nói "Tôi LÀ bận" → I am busy. Sai: I busy.', 'Hai người trở lên (Lan and Nam, the workers) → are.'],
      allow: 'to be (am/is/are) with adjectives, nouns and places'
    },
    {
      id: 'g1-neg', lv: 'G1', title: 'Phủ định và câu hỏi: isn\'t hay doesn\'t?',
      sum: 'Chỉ nhìn từ ngay sau chỗ trống. Là việc người ta làm (động từ: work, like, have, need) → don\'t / doesn\'t. Là tính chất, trạng thái, nghề, nơi chốn → am not / isn\'t / aren\'t.',
      table: [['', 'Phủ định', 'Câu hỏi'], ['to be', "I am not / She isn't / They aren't", 'Is she busy? Are they at home?'], ['Động từ thường', "I don't work / He doesn't work", 'Do you work? Does he work?']],
      ex: [["My brother doesn't like coffee.", 'Anh trai tôi không thích cà phê.'], ["This bag isn't expensive.", 'Cái túi này không đắt.'], ['Does Mr. Long have a car?', 'Ông Long có ô tô không?']],
      tips: ['Mẹo ghép "I + từ": nói được "I like, I need, I have" → đó là động từ → doesn\'t.', 'Sau doesn\'t / does, động từ trở về dạng gốc: doesn\'t have (không viết doesn\'t has).', 'like = thích (động từ → doesn\'t like); like = giống (She is like her mother → isn\'t like).'],
      allow: "negatives and yes/no questions with be (am not, isn't, aren't) and do (don't, doesn't, do, does)"
    },
    {
      id: 'g1-present', lv: 'G1', title: 'Hiện tại đơn: I work / she works',
      sum: 'Dùng cho thói quen, sự thật, lịch cố định. He, she, it (một người, một vật) → động từ thêm -s hoặc -es.',
      table: [['Chủ ngữ', 'Động từ'], ['I / You / We / They', 'work, live, go'], ['He / She / It / Lan', 'works, lives, goes'], ['-es sau s, sh, ch, x, o', 'watches, goes, does, fixes'], ['phụ âm + y → -ies', 'study → studies'], ['have → has', 'She has a car.']],
      ex: [['I get up at 6 a.m.', 'Tôi dậy lúc 6 giờ sáng.'], ['Lan lives in Hai Phong.', 'Lan sống ở Hải Phòng.'], ['My father watches TV in the evening.', 'Bố tôi xem TV vào buổi tối.']],
      tips: ['Tên một người (Lan, Mr. Long) hoặc "my mother" = she / he → thêm -s.', 'Câu hỏi: Do you…? Does she…? Sau Does, động từ không có -s.'],
      allow: 'present simple (affirmative, negative, questions) with third person -s'
    },
    {
      id: 'g1-nouns', lv: 'G1', title: 'Danh từ số ít, số nhiều và a / an / the',
      sum: 'Một vật đếm được: a / an + danh từ. Hai trở lên: thêm -s hoặc -es. Vật đã biết, đã nói tới, hoặc chỉ có một: the.',
      table: [['Quy tắc', 'Ví dụ'], ['a + âm phụ âm', 'a book, a car, a meeting'], ['an + âm nguyên âm (a, e, i, o, u)', 'an apple, an email, an umbrella'], ['Số nhiều: -s / -es / -ies', 'books, boxes, cities'], ['Đặc biệt', 'man → men, woman → women, child → children, person → people']],
      ex: [['I have a meeting at 9 a.m.', 'Tôi có một cuộc họp lúc 9 giờ sáng.'], ['The meeting room is on the second floor.', 'Phòng họp ở tầng hai.'], ['We have two new computers.', 'Chúng tôi có hai máy tính mới.']],
      tips: ['in / on the + nơi chốn: in the office, on the table. Nhưng at home, at work, at school không có the.', 'Sau số từ 2 trở lên → thêm -s: two books.'],
      allow: 'singular and plural nouns, a/an/the'
    },
    {
      id: 'g1-pron', lv: 'G1', title: 'Đại từ và sở hữu: I / me / my / mine',
      sum: 'Cột 1 làm chủ ngữ. Cột 2 đứng sau động từ hoặc giới từ. Cột 3 đứng trước danh từ. Cột 4 đứng một mình, không có danh từ theo sau.',
      table: [['Chủ ngữ', 'Sau động từ', 'Trước danh từ', 'Đứng một mình'], ['I', 'me', 'my', 'mine'], ['you', 'you', 'your', 'yours'], ['he', 'him', 'his', 'his'], ['she', 'her', 'her', 'hers'], ['it', 'it', 'its', '—'], ['we', 'us', 'our', 'ours'], ['they', 'them', 'their', 'theirs']],
      ex: [['Ms. Ha calls her mother every day.', 'Chị Hà gọi cho mẹ mình mỗi ngày.'], ['This bag is mine.', 'Cái túi này là của tôi.'], ['Their office is on the third floor.', 'Văn phòng của họ ở tầng ba.']],
      tips: ['Mẹo: nhìn ngay sau chỗ trống. Có danh từ → cột 3 (your bag). Không có danh từ → cột 4 (yours).', 'yours = của bạn (một người hoặc nhiều người). Chữ -s ở đây không phải số nhiều.', "it's = it is; its = của nó. she's = she is.", "Sở hữu của tên người: Nam's friends (bạn của Nam)."],
      allow: 'subject and object pronouns, possessive adjectives and pronouns, possessive \'s'
    },
    {
      id: 'g1-time', lv: 'G1', title: 'Giới từ thời gian: at / on / in',
      sum: 'Giờ → at. Thứ, ngày → on. Buổi, tháng, năm → in.',
      table: [['Giới từ', 'Dùng với', 'Ví dụ'], ['at', 'giờ, night, noon', 'at 7 a.m., at 5:30 p.m., at night'], ['on', 'thứ, ngày, thứ + buổi', 'on Monday, on Saturday afternoon'], ['in', 'buổi, tháng, năm', 'in the morning, in December, in 2026']],
      ex: [['The class starts at 7:30 a.m.', 'Lớp học bắt đầu lúc 7 giờ 30 sáng.'], ['I am free on Saturday afternoon.', 'Tôi rảnh vào chiều thứ Bảy.'], ['We have exams in December.', 'Chúng tôi có kỳ thi vào tháng Mười Hai.']],
      tips: ['Có TÊN THỨ thì dùng on, kể cả khi có morning, afternoon, evening: on Monday morning (không dùng in).', 'a.m. = buổi sáng (0h–12h), p.m. = chiều tối. Viết có dấu chấm.', 'Tên thứ, tên tháng viết hoa: Monday, Saturday, December.'],
      allow: 'prepositions of time at/on/in'
    },
    {
      id: 'g1-place', lv: 'G1', title: 'Giới từ nơi chốn: in / on / at, next to, under…',
      sum: 'in = bên trong; on = trên bề mặt, trên tầng; at = tại một điểm. Thêm next to, near, under, behind, in front of, between.',
      table: [['Giới từ', 'Nghĩa', 'Ví dụ'], ['in', 'trong', 'in the room, in Hanoi'], ['on', 'trên, ở tầng', 'on the table, on the second floor'], ['at', 'tại', 'at home, at work, at the bus stop'], ['next to / near', 'bên cạnh / gần', 'next to the bank, near my house'], ['under / behind', 'dưới / phía sau', 'under the desk, behind the door'], ['in front of / between', 'phía trước / ở giữa', 'in front of the school, between A and B']],
      ex: [['The printer is on the second floor.', 'Máy in ở tầng hai.'], ['My phone is under the desk.', 'Điện thoại của tôi ở dưới bàn.'], ['She is at work now.', 'Bây giờ cô ấy đang ở chỗ làm.']],
      tips: ['Tầng → on: on the third floor.', 'Thành phố, đất nước → in: in Ninh Binh, in Germany.', 'at home, at work, at school không có the.'],
      allow: 'prepositions of place'
    },
    {
      id: 'g1-wordform', lv: 'G1', title: 'Từ loại: danh từ, động từ, tính từ, trạng từ',
      sum: 'Không cần biết nghĩa: nhìn VỊ TRÍ chỗ trống và ĐUÔI của từ.',
      table: [['Loại từ', 'Trả lời câu hỏi', 'Vị trí', 'Đuôi hay gặp'], ['Danh từ', 'cái gì? ai?', 'sau a / the / my; trước giới từ', '-tion, -ment, -ness, -er, -or, -ance, -ity'], ['Động từ', 'làm gì?', 'sau chủ ngữ; sau don\'t / can', 'decide, pay, manage'], ['Tính từ', 'thế nào?', 'trước danh từ; sau am / is / are', '-ful, -ive, -al, -able, -ous, -y'], ['Trạng từ', 'làm thế nào?', 'bổ nghĩa cho động từ, thường cuối câu', '-ly: carefully, politely']],
      ex: [['The manager makes a decision every Monday.', 'Quản lý đưa ra một quyết định mỗi thứ Hai.'], ['Mr. Kim is a helpful teacher.', 'Thầy Kim là một giáo viên hay giúp đỡ.'], ['She answers the phone politely.', 'Cô ấy trả lời điện thoại một cách lịch sự.']],
      tips: ['Mẹo 1: the / a / my + ___ + giới từ hoặc hết câu (before, on, with, today) → cần DANH TỪ.', 'Mẹo 2: ___ + danh từ → TÍNH TỪ (a helpful report).', 'Mẹo 3: che chỗ trống đi, câu vẫn đủ (chủ ngữ + động từ + tân ngữ) → chọn TRẠNG TỪ -ly.', 'is / are + ___ → thường là TÍNH TỪ (The report is important).'],
      allow: 'word forms: nouns, verbs, adjectives, adverbs ending in -ly'
    },
    {
      id: 'g1-freq', lv: 'G1', title: 'Trạng từ tần suất: always, usually, often…',
      sum: 'Nói mức độ thường xuyên. Đứng TRƯỚC động từ thường, nhưng đứng SAU am / is / are.',
      table: [['Từ', 'Nghĩa'], ['always', 'luôn luôn'], ['usually', 'thường thường'], ['often', 'hay, thường'], ['sometimes', 'thỉnh thoảng'], ['rarely', 'hiếm khi'], ['never', 'không bao giờ']],
      ex: [['I usually go to school by motorbike.', 'Tôi thường đi học bằng xe máy.'], ['She is never late.', 'Cô ấy không bao giờ đến muộn.'], ['We sometimes eat lunch in the canteen.', 'Thỉnh thoảng chúng tôi ăn trưa ở căng tin.']],
      tips: ['I usually get up (trước động từ thường). She is always busy (sau is).', 'How often…? → every day, once a week, twice a month.'],
      allow: 'adverbs of frequency, How often'
    },
    /* ---------------- G2 ---------------- */
    {
      id: 'g2-wh', lv: 'G2', title: 'Câu hỏi Wh: What, Where, When, Who, Why, How',
      sum: 'Từ để hỏi đứng đầu câu. Wh + do / does + chủ ngữ + động từ? hoặc Wh + am / is / are + chủ ngữ?',
      table: [['Từ hỏi', 'Nghĩa', 'Trả lời bằng'], ['What', 'cái gì', 'một vật, một việc'], ['Where', 'ở đâu', 'nơi chốn'], ['When / What time', 'khi nào / mấy giờ', 'ngày, giờ'], ['Who', 'ai', 'người'], ['Why', 'tại sao', 'Because…'], ['How', 'thế nào, bằng cách nào', 'By bus…'], ['How much / How many', 'bao nhiêu tiền / bao nhiêu cái', 'số']],
      ex: [['Where do you live? — I live in Hai Phong.', 'Bạn sống ở đâu? — Tôi sống ở Hải Phòng.'], ['What time does the meeting start? — At 9 a.m.', 'Cuộc họp bắt đầu lúc mấy giờ? — Lúc 9 giờ sáng.'], ['Why is she tired? — Because she works at night.', 'Tại sao cô ấy mệt? — Vì cô ấy làm đêm.']],
      tips: ['Trả lời bằng câu đủ: lấy lại từ trong câu hỏi, đổi you → I.', 'Part 2: nghe kỹ từ để hỏi ĐẦU câu. When → giờ, ngày; Where → nơi chốn; Why → Because.'],
      allow: 'Wh- questions (what, where, when, who, why, how, how much, how many, what time)'
    },
    {
      id: 'g2-there', lv: 'G2', title: 'There is / There are; some / any',
      sum: 'Nói "có" cái gì ở đâu. There is + một vật. There are + nhiều vật.',
      table: [['', 'Số ít', 'Số nhiều'], ['Khẳng định', 'There is a printer.', 'There are two printers.'], ['Phủ định', "There isn't a printer.", "There aren't any printers."], ['Câu hỏi', 'Is there a printer?', 'Are there any printers?']],
      ex: [['There is a printer on the second floor.', 'Có một máy in ở tầng hai.'], ['There are two meeting rooms.', 'Có hai phòng họp.'], ['Are there any chairs in the room?', 'Trong phòng có cái ghế nào không?']],
      tips: ['some dùng trong câu khẳng định; any dùng trong câu phủ định và câu hỏi.', 'Part 1 tả tranh hay dùng There is / There are.'],
      allow: 'there is / there are, some / any'
    },
    {
      id: 'g2-cont', lv: 'G2', title: 'Hiện tại tiếp diễn: am / is / are + V-ing',
      sum: 'Việc đang xảy ra ngay lúc nói. Dấu hiệu: now, at the moment, Look!',
      table: [['Chủ ngữ', 'Cấu trúc'], ['I', 'am working'], ['He / She / It', 'is working'], ['You / We / They', 'are working'], ['Chính tả', 'make → making, sit → sitting, run → running']],
      ex: [['A man is reading a newspaper.', 'Một người đàn ông đang đọc báo.'], ['They are waiting for the bus now.', 'Bây giờ họ đang đợi xe buýt.'], ["I'm not working at the moment.", 'Lúc này tôi không làm việc.']],
      tips: ['Có now, at the moment → am / is / are + V-ing. Có every day, usually → hiện tại đơn.', 'Part 1: người trong tranh đang làm gì → is / are + V-ing.'],
      allow: 'present continuous (am/is/are + -ing)'
    },
    {
      id: 'g2-can', lv: 'G2', title: 'can / can\'t, câu mệnh lệnh, Could you…?',
      sum: 'can + động từ gốc = có thể. Câu mệnh lệnh bắt đầu bằng động từ gốc. Could you…? là cách nhờ lịch sự.',
      table: [['Mẫu', 'Ví dụ'], ['can / can\'t + V gốc', 'She can speak English. I can\'t swim.'], ['Can you…? / Could you…?', 'Could you send me the file?'], ['Mệnh lệnh', 'Please close the door. Don\'t park here.']],
      ex: [['Can you help me?', 'Bạn giúp tôi được không?'], ['Please turn off the machine.', 'Vui lòng tắt máy.'], ["Don't use your phone here.", 'Đừng dùng điện thoại ở đây.']],
      tips: ['Sau can không thêm -s, không có to: She can drive (không viết can drives).', 'Trả lời lời nhờ: Sure. / Of course. / Sorry, I can\'t.'],
      allow: "can/can't, could you (requests), imperatives with please/don't"
    },
    {
      id: 'g2-was', lv: 'G2', title: 'Quá khứ của be: was / were',
      sum: 'Nói về trạng thái trong quá khứ. I, he, she, it → was. You, we, they → were.',
      table: [['Chủ ngữ', 'Khẳng định', 'Phủ định'], ['I / He / She / It', 'was', "wasn't"], ['You / We / They', 'were', "weren't"]],
      ex: [['I was tired yesterday.', 'Hôm qua tôi mệt.'], ['They were at work last Monday.', 'Thứ Hai tuần trước họ ở chỗ làm.'], ['Was the shop open?', 'Cửa hàng có mở cửa không?']],
      tips: ['Dấu hiệu: yesterday, last week, two days ago.'],
      allow: 'past of be (was/were)'
    },
    {
      id: 'g2-past', lv: 'G2', title: 'Quá khứ đơn: V-ed và động từ bất quy tắc',
      sum: 'Việc đã xảy ra và kết thúc. Động từ có quy tắc thêm -ed. Động từ bất quy tắc phải học thuộc.',
      table: [['Loại', 'Ví dụ'], ['Thêm -ed', 'work → worked, stop → stopped, study → studied'], ['Bất quy tắc', 'go → went, have → had, get → got, buy → bought, see → saw, make → made, send → sent, give → gave, meet → met'], ['Phủ định / câu hỏi', "didn't + V gốc; Did you…?"]],
      ex: [['I sent the email yesterday.', 'Hôm qua tôi đã gửi email.'], ["She didn't go to work last Friday.", 'Thứ Sáu tuần trước cô ấy không đi làm.'], ['Did you call the customer?', 'Bạn đã gọi cho khách hàng chưa?']],
      tips: ["Sau didn't / Did, động từ trở về dạng gốc: didn't go (không viết didn't went)."],
      allow: 'past simple (regular -ed and common irregular verbs)'
    },
    {
      id: 'g2-future', lv: 'G2', title: 'Tương lai: be going to và will',
      sum: 'be going to + V gốc: kế hoạch đã định. will + V gốc: quyết định ngay, lời hứa, dự đoán.',
      table: [['Mẫu', 'Dùng khi', 'Ví dụ'], ['am / is / are going to + V', 'kế hoạch', "I'm going to visit my parents this weekend."], ['will + V', 'quyết định ngay, hứa', "I'll call you later."]],
      ex: [['We are going to have a meeting tomorrow.', 'Ngày mai chúng tôi sẽ có cuộc họp.'], ["I'll send it now.", 'Tôi sẽ gửi nó ngay.'], ['Will it rain tomorrow?', 'Ngày mai trời có mưa không?']],
      tips: ['Dấu hiệu: tomorrow, next week, this weekend, soon.'],
      allow: 'future with be going to and will'
    },
    {
      id: 'g2-compare', lv: 'G2', title: 'So sánh hơn và so sánh nhất',
      sum: 'Từ ngắn: thêm -er / -est. Từ dài: more / the most. Có than khi so sánh hai vật.',
      table: [['Gốc', 'Hơn', 'Nhất'], ['cheap', 'cheaper', 'the cheapest'], ['big', 'bigger', 'the biggest'], ['easy', 'easier', 'the easiest'], ['expensive', 'more expensive', 'the most expensive'], ['good / bad', 'better / worse', 'the best / the worst']],
      ex: [['This phone is cheaper than that phone.', 'Điện thoại này rẻ hơn điện thoại kia.'], ['It is the biggest room in the office.', 'Đó là phòng lớn nhất trong văn phòng.']],
      tips: ['Có than → so sánh hơn. Có the + … in / of → so sánh nhất.'],
      allow: 'comparatives and superlatives'
    },
    {
      id: 'g2-count', lv: 'G2', title: 'Đếm được, không đếm được; much, many, a lot of',
      sum: 'Đếm được có số nhiều (chairs). Không đếm được không thêm -s (water, money, information). many + đếm được; much + không đếm được.',
      table: [['', 'Đếm được', 'Không đếm được'], ['Ví dụ', 'a chair, two chairs', 'water, money, information, equipment'], ['Nhiều', 'many / a lot of', 'much / a lot of'], ['Hỏi', 'How many…?', 'How much…?']],
      ex: [['How many workers are there?', 'Có bao nhiêu công nhân?'], ["We don't have much time.", 'Chúng tôi không có nhiều thời gian.']],
      tips: ['information, equipment, advice không thêm -s.'],
      allow: 'countable/uncountable nouns, much/many/a lot of'
    },
    {
      id: 'g2-verbs', lv: 'G2', title: 'want / need / would like + to V; like + V-ing',
      sum: 'want, need, would like + to + động từ gốc. like, enjoy, finish + V-ing.',
      table: [['Động từ', 'Theo sau', 'Ví dụ'], ['want / need / would like', 'to + V', 'I need to finish the report.'], ['like / enjoy / finish', 'V-ing', 'She enjoys reading.']],
      ex: [['I would like to order a coffee.', 'Tôi muốn gọi một ly cà phê.'], ['He likes playing football.', 'Anh ấy thích chơi bóng đá.']],
      tips: ["I'd like = I would like (lịch sự hơn want)."],
      allow: 'want/need/would like + to-infinitive; like/enjoy/finish + -ing'
    },
    /* ---------------- G3 ---------------- */
    {
      id: 'g3-perfect', lv: 'G3', title: 'Hiện tại hoàn thành: have / has + V3',
      sum: 'Việc đã xảy ra nhưng không nói rõ lúc nào, hoặc kéo dài đến bây giờ.',
      table: [['Mẫu', 'Ví dụ'], ['have / has + V3', 'I have finished the report.'], ['for + khoảng thời gian', 'for two years'], ['since + mốc thời gian', 'since 2024'], ['ever / never / already / yet', "Have you ever been to Hanoi? I haven't finished yet."]],
      ex: [['She has worked here for three years.', 'Cô ấy đã làm ở đây được ba năm.'], ['Have you sent the email yet?', 'Bạn đã gửi email chưa?']],
      tips: ['Có yesterday, last week → quá khứ đơn, không dùng hiện tại hoàn thành.'],
      allow: 'present perfect (for/since/ever/never/already/yet)'
    },
    {
      id: 'g3-link', lv: 'G3', title: 'Nối câu: and, but, or, so, because, although',
      sum: 'Nối hai ý thành một câu dài.',
      table: [['Từ nối', 'Nghĩa'], ['and', 'và'], ['but', 'nhưng'], ['or', 'hoặc'], ['so', 'vì vậy'], ['because', 'bởi vì'], ['although', 'mặc dù']],
      ex: [['I was tired, so I went to bed early.', 'Tôi mệt nên đi ngủ sớm.'], ['Although it was late, she finished the report.', 'Mặc dù đã muộn, cô ấy vẫn làm xong báo cáo.']],
      tips: ['because + câu (because it rains); because of + danh từ (because of the rain).'],
      allow: 'conjunctions and, but, or, so, because, although'
    },
    {
      id: 'g3-relative', lv: 'G3', title: 'Mệnh đề quan hệ: who, which, that',
      sum: 'Thêm thông tin cho danh từ đứng trước. who cho người, which cho vật, that cho cả hai.',
      table: [['Từ', 'Dùng cho', 'Ví dụ'], ['who', 'người', 'the man who works here'], ['which', 'vật', 'the machine which is broken'], ['that', 'người và vật', 'the book that I bought']],
      ex: [['The engineer who fixes the machine is Mr. Long.', 'Người kỹ sư sửa máy là anh Long.']],
      tips: ['Không lặp lại chủ ngữ: the man who works (không viết the man who he works).'],
      allow: 'defining relative clauses with who/which/that'
    },
    {
      id: 'g3-cond1', lv: 'G3', title: 'Câu điều kiện loại 0 và loại 1',
      sum: 'Loại 0: sự thật luôn đúng. Loại 1: điều có thể xảy ra trong tương lai.',
      table: [['Loại', 'Mẫu', 'Ví dụ'], ['0', 'If + hiện tại đơn, hiện tại đơn', 'If you heat water, it boils.'], ['1', 'If + hiện tại đơn, will + V', 'If it rains, I will stay at home.']],
      ex: [['If you press this button, the machine stops.', 'Nếu bạn nhấn nút này, máy sẽ dừng.']],
      tips: ['Sau If không dùng will: If it rains (không viết If it will rain).'],
      allow: 'zero and first conditionals'
    },
    {
      id: 'g3-modal', lv: 'G3', title: 'must, have to, should, may, might',
      sum: 'Nói về bắt buộc, lời khuyên, khả năng. Sau các từ này là động từ gốc.',
      table: [['Từ', 'Nghĩa'], ['must / have to', 'phải'], ["mustn't", 'không được phép'], ["don't have to", 'không cần'], ['should', 'nên'], ['may / might', 'có thể (không chắc)']],
      ex: [['You must wear a helmet in the factory.', 'Bạn phải đội mũ bảo hộ trong nhà máy.'], ['You should check the machine every day.', 'Bạn nên kiểm tra máy mỗi ngày.']],
      tips: ["mustn't (cấm) khác don't have to (không cần)."],
      allow: 'modals must, have to, should, may, might'
    },
    {
      id: 'g3-passive', lv: 'G3', title: 'Câu bị động',
      sum: 'Nhấn vào vật bị tác động, không phải người làm. be + V3.',
      table: [['Thì', 'Mẫu', 'Ví dụ'], ['Hiện tại', 'am / is / are + V3', 'The parts are made in Japan.'], ['Quá khứ', 'was / were + V3', 'The machine was repaired yesterday.']],
      ex: [['English is spoken in many countries.', 'Tiếng Anh được nói ở nhiều nước.']],
      tips: ['Muốn nói người làm: thêm by + người.'],
      allow: 'passive voice (present and past simple)'
    },
    {
      id: 'g3-ving', lv: 'G3', title: 'Động từ + to V hay V-ing',
      sum: 'Một số động từ theo sau là to V, một số là V-ing. Phải học theo nhóm.',
      table: [['+ to V', '+ V-ing'], ['want, need, decide, plan, hope, agree', 'enjoy, finish, avoid, mind, keep, suggest']],
      ex: [['They decided to buy a new machine.', 'Họ quyết định mua một cái máy mới.'], ['Please avoid touching the screen.', 'Vui lòng tránh chạm vào màn hình.']],
      tips: ['Sau giới từ (in, on, at, before, after) → V-ing: before starting.'],
      allow: 'verb patterns with to-infinitive and -ing'
    },
    {
      id: 'g3-pastcont', lv: 'G3', title: 'Quá khứ tiếp diễn; when / while',
      sum: 'Việc đang xảy ra tại một lúc trong quá khứ. was / were + V-ing.',
      table: [['Mẫu', 'Ví dụ'], ['was / were + V-ing', 'I was working at 8 p.m.'], ['when + quá khứ đơn', 'I was cooking when he called.'], ['while + tiếp diễn', 'While I was driving, it started to rain.']],
      ex: [['She was reading when the phone rang.', 'Cô ấy đang đọc thì điện thoại reo.']],
      tips: ['Việc dài dùng tiếp diễn, việc ngắn cắt ngang dùng quá khứ đơn.'],
      allow: 'past continuous with when/while'
    },
    {
      id: 'g3-cond2', lv: 'G3', title: 'Câu điều kiện loại 2',
      sum: 'Điều không có thật ở hiện tại, hoặc khó xảy ra.',
      table: [['Mẫu', 'Ví dụ'], ['If + quá khứ đơn, would + V', 'If I had more time, I would learn Japanese.']],
      ex: [['If I were you, I would ask the teacher.', 'Nếu tôi là bạn, tôi sẽ hỏi giáo viên.']],
      tips: ['Với be, dùng were cho mọi chủ ngữ: If I were…'],
      allow: 'second conditional'
    },
    {
      id: 'g3-report', lv: 'G3', title: 'Câu tường thuật cơ bản',
      sum: 'Kể lại lời người khác nói: said / told + lùi thì.',
      table: [['Lời nói', 'Tường thuật'], ['"I am tired."', 'She said (that) she was tired.'], ['"I will call you."', 'He told me he would call me.']],
      ex: [['The manager said the meeting was at 3 p.m.', 'Quản lý nói cuộc họp lúc 3 giờ chiều.']],
      tips: ['say something; tell somebody something.'],
      allow: 'reported speech (said/told)'
    }
  ];

  const UNIT = Object.fromEntries(UNITS.map(u => [u.id, u]));

  const STATUS = {
    new: { name: 'Chưa học', cls: 'st-new' },
    learning: { name: 'Đang học', cls: 'st-learning' },
    pending: { name: 'Chờ kiểm tra', cls: 'st-pending' },
    review: { name: 'Cần ôn', cls: 'st-review' },
    mastered: { name: 'Đã đạt', cls: 'st-mastered' }
  };

  const TOPICS = [
    { id: 'daily', vi: 'Đời sống hằng ngày', en: 'daily routines and home life' },
    { id: 'food', vi: 'Ăn uống, quán café', en: 'food, drinks, cafes and restaurants' },
    { id: 'shop', vi: 'Mua sắm, giá cả', en: 'shopping and prices' },
    { id: 'travel', vi: 'Đi lại, phương tiện', en: 'transport, directions and travel' },
    { id: 'school', vi: 'Trường học, lớp học', en: 'university life and classes' },
    { id: 'office', vi: 'Văn phòng, họp, email', en: 'office work, meetings, emails and schedules' },
    { id: 'factory', vi: 'Nhà máy, kỹ thuật', en: 'factories, machines, mechatronics and maintenance' },
    { id: 'tech', vi: 'Máy tính, công nghệ', en: 'computers, phones and technology' },
    { id: 'health', vi: 'Sức khỏe, thể thao', en: 'health, sport and the body' },
    { id: 'people', vi: 'Gia đình, bạn bè', en: 'family, friends and describing people' },
    { id: 'weather', vi: 'Thời tiết, thời gian', en: 'weather, time and dates' },
    { id: 'phone', vi: 'Gọi điện, lời nhắn', en: 'phone calls, voicemails and messages' }
  ];

  const LISTEN_KINDS = [
    { id: 'dialog', vi: 'Hội thoại 2 người', en: 'a short conversation between two people' },
    { id: 'voicemail', vi: 'Lời nhắn điện thoại', en: 'a voicemail message from one person' },
    { id: 'announce', vi: 'Thông báo', en: 'a short public or workplace announcement' },
    { id: 'talk', vi: 'Một người kể chuyện', en: 'one person talking about their day or job' }
  ];

  const AI_LINKS = [
    { name: 'ChatGPT', url: 'https://chatgpt.com/' },
    { name: 'Gemini', url: 'https://gemini.google.com/' },
    { name: 'Claude', url: 'https://claude.ai/new' },
    { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
    { name: 'Grok', url: 'https://grok.com/' }
  ];

  A.C = { LEVELS, UNITS, UNIT, STATUS, TOPICS, LISTEN_KINDS, AI_LINKS };
})(window.App);
