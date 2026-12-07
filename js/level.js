/* level.js — "Kiểm tra trình độ" (#level): bài test xếp lớp, chỉ 2 kỹ năng ĐỌC và NGHE (đúng hướng TOEIC Nghe–Đọc).
   - Không gọi AI (0 lượt Gemini): câu hỏi viết sẵn theo 4 mức A1, A2, B1, B2; phần Nghe đọc bằng giọng của máy.
   - Phần Đọc, mỗi mức 9 câu: 6 câu điền vào chỗ trống (kiểu Part 5: 3 ngữ pháp, 3 từ vựng) + 3 câu hỏi về một đoạn ngắn (kiểu Part 7).
   - Phần Nghe, mỗi mức 9 câu: 3 câu ngắn (chọn nghĩa), 3 câu hỏi – đáp (kiểu Part 2), 3 câu hỏi về một đoạn nói ngắn (kiểu Part 3–4).
   - Mỗi phần đi từ A1 lên: đúng ≥ 6/9 thì lên mức sau, không thì dừng phần đó. Nút "Chưa biết" để khỏi đoán bừa.
   - Kết quả: 2 mức riêng. Mức Đọc → settings.level (từ, bài đọc, đề ngữ pháp); mức Nghe → settings.levelListen (độ dài, độ khó bài nghe).
     Minh tự bấm "Dùng trình độ này" cho từng phần. Lưu profile.levelTests (12 lần gần nhất); nhắc làm lại sau 6 tuần. */
window.App = window.App || {};
(function (A) {
  const { U, Store } = A;
  const LV = A.Level = {};
  LV.ORDER = ['A1', 'A2', 'B1', 'B2'];
  LV.RETEST_DAYS = 42;
  const SK = { r: 'Đọc', l: 'Nghe' };
  LV.SKILLS = SK;
  const PART = { p5: 'Điền vào câu (kiểu Part 5)', p7: 'Đọc hiểu (kiểu Part 7)', ls: 'Nghe câu ngắn', p2: 'Hỏi – đáp (kiểu Part 2)', p34: 'Nghe đoạn ngắn (kiểu Part 3–4)' };
  LV.PARTS = PART;
  const PER = 3;        // số câu mỗi dạng
  const PASS = 8;       // qua mức khi đúng ≥ 8/12 = 2/3 (9 câu: ≥ 6)
  const NEXT = 5;       // mức kế tiếp nên dùng để ra bài khi đã đúng ≥ 5/12 ở đó (9 câu: ≥ 4)

  /* Ngân hàng câu.
     g: [câu có ___, đáp án, 3 nhiễu, giải thích]   v5: [câu có ___, đáp án, 3 nhiễu, nghĩa/gợi ý]
     r: [{ text, qs: [[câu hỏi, đúng, 3 nhiễu]] }]   l: [câu nghe, nghĩa đúng, 3 nghĩa nhiễu]
     p2: [câu hỏi nghe, câu đáp đúng, 2 câu đáp nhiễu]   t: [{ say, qs: [[câu hỏi, đúng, 3 nhiễu]] }]
     Mỗi câu chỉ một đáp án đúng. */
  const BANK = {
    A1: {
      g: [
        ['She ___ coffee every morning.', 'drinks', 'drink', 'drinking', 'is drink', 'She là ngôi thứ ba số ít → động từ thêm -s: drinks.'],
        ['___ you like music?', 'Do', 'Does', 'Are', 'Is', 'Câu hỏi với you ở hiện tại đơn dùng Do.'],
        ['My brother ___ a teacher.', 'is', 'are', 'am', 'be', 'My brother (một người) → is.'],
        ['There ___ two books on the table.', 'are', 'is', 'am', 'be', 'Two books là số nhiều → There are.'],
        ['I ___ like fish.', "don't", "doesn't", 'not', "isn't", "Phủ định với I ở hiện tại đơn: I don't + động từ."],
        ['Where ___ they live?', 'do', 'does', 'are', 'is', 'Câu hỏi với they: Where do they live?']
      ],
      r: [
        {
          text: 'My name is Lan. I live in a small house with my parents. I get up at six o\'clock. I go to school by bike. After school, I help my mother in the kitchen. On Sundays, I play badminton with my friends.',
          qs: [
            ['How does Lan go to school?', 'By bike', 'By bus', 'On foot', 'By car'],
            ['What does Lan do on Sundays?', 'She plays badminton.', 'She helps her mother.', 'She goes to school.', 'She gets up at six.'],
            ['Who does Lan live with?', 'Her parents', 'Her friends', 'Her grandmother', 'Her sister']
          ]
        },
        {
          text: 'Tom works in a shop. The shop opens at nine and closes at five. Tom has lunch at twelve. He doesn\'t work on Mondays. He likes his job because the people are friendly.',
          qs: [
            ['When does the shop close?', 'At five', 'At nine', 'At twelve', 'On Mondays'],
            ['Why does Tom like his job?', 'The people are friendly.', 'The shop is big.', 'He has a long lunch.', 'He works on Mondays.'],
            ['Which day does Tom not work?', 'Monday', 'Sunday', 'Friday', 'Saturday']
          ]
        }
      ],
      l: [
        ['I have two brothers and one sister.', 'Tôi có hai anh em trai và một chị em gái.', 'Tôi có hai chị em gái và một anh em trai.', 'Tôi có ba anh em trai.', 'Tôi không có anh chị em nào.'],
        ['The bus comes at seven thirty.', 'Xe buýt đến lúc bảy giờ ba mươi.', 'Xe buýt đến lúc tám giờ ba mươi.', 'Xe buýt đến lúc bảy giờ kém mười lăm.', 'Xe buýt đến lúc ba giờ bảy phút.'],
        ['Can I have a glass of water, please?', 'Cho tôi xin một cốc nước được không?', 'Bạn có muốn uống nước không?', 'Tôi không thích uống nước.', 'Nước ở đâu vậy?'],
        ['My mother works in a hospital.', 'Mẹ tôi làm việc ở bệnh viện.', 'Mẹ tôi làm việc ở trường học.', 'Mẹ tôi đang nằm viện.', 'Bố tôi làm việc ở bệnh viện.'],
        ['It is very hot today.', 'Hôm nay trời rất nóng.', 'Hôm qua trời rất nóng.', 'Hôm nay trời rất lạnh.', 'Ngày mai trời sẽ nóng.']
      ]
    },
    A2: {
      g: [
        ['Yesterday I ___ to the market.', 'went', 'go', 'goes', 'going', 'Yesterday → quá khứ đơn: go → went.'],
        ['Look! The children ___ in the garden.', 'are playing', 'play', 'plays', 'played', 'Look! → việc đang xảy ra → hiện tại tiếp diễn: are playing.'],
        ['My house is ___ than yours.', 'bigger', 'big', 'biggest', 'more big', 'So sánh hơn của tính từ ngắn: big → bigger (than).'],
        ['We ___ visit our grandparents next weekend.', 'are going to', 'going to', 'will to', 'are go', 'Dự định tương lai: be going to + động từ.'],
        ['___ you swim when you were five?', 'Could', 'Can', 'Do', 'Are', 'Khả năng trong quá khứ (when you were five) → Could.'],
        ['You ___ eat so much sugar. It\'s bad for you.', "shouldn't", "don't should", 'not should', "aren't", "Khuyên không nên: shouldn't + động từ."]
      ],
      r: [
        {
          text: 'Last summer, Nam visited Da Lat with his family. The weather was cool, so they didn\'t need air conditioning. They stayed in a small hotel near the lake. Every morning they walked around the lake and had breakfast at a local market. On the last day, it rained heavily, so they spent the afternoon in a café.',
          qs: [
            ['Why didn\'t they need air conditioning?', 'Because the weather was cool.', 'Because the hotel was near the lake.', 'Because it rained every day.', 'Because they stayed in a café.'],
            ['What did they do on the last afternoon?', 'They stayed in a café.', 'They walked around the lake.', 'They went to the market.', 'They swam in the lake.'],
            ['Where did they have breakfast?', 'At a local market', 'At the hotel', 'In a café', 'At home']
          ]
        },
        {
          text: 'Dear Hoa, Thanks for your message. I\'m sorry I can\'t come to your party on Saturday. My aunt is getting married that day and I have to help my family. Can we meet next week instead? I\'m free on Tuesday and Thursday evenings. Love, Mai',
          qs: [
            ['Why can\'t Mai go to the party?', 'She has to help at her aunt\'s wedding.', 'She is ill.', 'She has to work on Saturday.', 'She doesn\'t like parties.'],
            ['What does Mai suggest?', 'Meeting next week', 'Having the party on Tuesday', 'Going to the wedding together', 'Calling Hoa on Saturday'],
            ['When is Mai free?', 'On Tuesday and Thursday evenings', 'On Saturday', 'Every evening', 'On Tuesday morning']
          ]
        }
      ],
      l: [
        ['I\'m going to visit my grandparents this weekend.', 'Cuối tuần này tôi sẽ đi thăm ông bà.', 'Cuối tuần trước tôi đã đi thăm ông bà.', 'Ông bà sẽ đến thăm tôi cuối tuần này.', 'Tôi đi thăm ông bà mỗi cuối tuần.'],
        ['She didn\'t go to work yesterday because she was sick.', 'Hôm qua cô ấy không đi làm vì bị ốm.', 'Hôm qua cô ấy vẫn đi làm dù bị ốm.', 'Hôm nay cô ấy không đi làm vì bị ốm.', 'Cô ấy bị ốm vì hôm qua đi làm.'],
        ['Turn left at the bank and the station is on your right.', 'Rẽ trái ở ngân hàng, nhà ga ở bên phải bạn.', 'Rẽ phải ở ngân hàng, nhà ga ở bên trái bạn.', 'Rẽ trái ở nhà ga, ngân hàng ở bên phải bạn.', 'Đi thẳng qua ngân hàng là tới nhà ga.'],
        ['How much are these shoes?', 'Đôi giày này bao nhiêu tiền?', 'Bạn có bao nhiêu đôi giày?', 'Đôi giày này cỡ bao nhiêu?', 'Bạn mua đôi giày này ở đâu?'],
        ['We usually have dinner at about seven.', 'Chúng tôi thường ăn tối vào khoảng bảy giờ.', 'Chúng tôi thường ăn trưa vào khoảng bảy giờ.', 'Chúng tôi hiếm khi ăn tối lúc bảy giờ.', 'Chúng tôi thường ăn tối vào khoảng mười một giờ.']
      ]
    },
    B1: {
      g: [
        ['I ___ in Hanoi since 2020.', 'have lived', 'live', 'am living', 'lived', 'Since + mốc thời gian, việc kéo dài tới nay → hiện tại hoàn thành: have lived.'],
        ['If it rains tomorrow, we ___ at home.', 'will stay', 'stayed', 'would stay', 'would have stayed', 'Điều kiện loại 1 (có thể xảy ra): If + hiện tại đơn, will + động từ.'],
        ['This bridge ___ in 1998.', 'was built', 'built', 'is built', 'has built', 'Cây cầu được xây (bị động) vào năm 1998 → quá khứ bị động: was built.'],
        ['The man ___ lives next door is a doctor.', 'who', 'which', 'whose', 'what', 'Đại từ quan hệ chỉ người làm chủ ngữ: who.'],
        ['I\'m interested ___ learning Japanese.', 'in', 'on', 'at', 'for', 'Cụm cố định: be interested in + V-ing.'],
        ['She used to ___ in a bank, but now she\'s a teacher.', 'work', 'working', 'worked', 'works', 'used to + động từ nguyên mẫu: thói quen/việc trong quá khứ, nay không còn.']
      ],
      r: [
        {
          text: 'From 1 March, all staff must use the new online system to request time off. Requests should be made at least two weeks in advance, except in emergencies. Paper forms will no longer be accepted. If you have problems logging in, please contact the IT department rather than your manager.',
          qs: [
            ['What is changing?', 'The way staff ask for time off', 'The number of days off', 'The opening hours of the IT department', 'The managers of each team'],
            ['Who should staff contact about login problems?', 'The IT department', 'Their manager', 'The human resources team', 'A colleague'],
            ['When can a request be made less than two weeks in advance?', 'In an emergency', 'When using a paper form', 'Before 1 March', 'Never']
          ]
        },
        {
          text: 'Many people think that working from home always makes them more productive. However, a recent study found that this depends on the type of work. People who do tasks that need deep concentration, such as writing reports, were more productive at home. In contrast, people whose jobs depend on teamwork often found it harder to solve problems without meeting colleagues in person.',
          qs: [
            ['What is the main idea?', 'The effect of working from home depends on the job.', 'Working from home is always better.', 'Offices are too noisy for most people.', 'Teamwork is not important any more.'],
            ['Who was more productive at home?', 'People doing work that needs deep concentration', 'People whose jobs depend on teamwork', 'All office workers', 'Managers'],
            ['The phrase "In contrast" introduces…', 'a difference', 'an example', 'a result', 'a time order']
          ]
        }
      ],
      l: [
        ['I\'ve been working here for almost three years.', 'Tôi đã làm việc ở đây được gần ba năm.', 'Tôi đã làm việc ở đây hơn ba năm.', 'Tôi sẽ làm việc ở đây ba năm nữa.', 'Ba năm trước tôi từng làm việc ở đây.'],
        ['If you need any help, don\'t hesitate to ask.', 'Nếu cần giúp gì, bạn cứ hỏi, đừng ngại.', 'Nếu bạn giúp tôi, tôi sẽ hỏi.', 'Bạn không cần ai giúp đâu.', 'Đừng hỏi nếu bạn không cần.'],
        ['The meeting has been moved to Thursday afternoon.', 'Cuộc họp đã được dời sang chiều thứ Năm.', 'Cuộc họp chiều thứ Năm đã bị huỷ.', 'Cuộc họp diễn ra vào sáng thứ Năm.', 'Cuộc họp đã được dời sang chiều thứ Ba.'],
        ['I\'d rather stay at home than go out tonight.', 'Tối nay tôi muốn ở nhà hơn là ra ngoài.', 'Tối nay tôi phải ra ngoài.', 'Tối nay tôi muốn ra ngoài hơn là ở nhà.', 'Tối qua tôi đã ở nhà.'],
        ['He was so tired that he fell asleep on the sofa.', 'Anh ấy mệt đến mức ngủ thiếp đi trên ghế sofa.', 'Anh ấy ngủ trên ghế sofa nên rất mệt.', 'Anh ấy mệt nhưng không ngủ được.', 'Anh ấy thích ngủ trên ghế sofa.']
      ]
    },
    B2: {
      g: [
        ['If I had known about the meeting, I ___ it.', 'would have attended', 'will attend', 'had attended', 'will have attended', 'Điều kiện loại 3 (trái với quá khứ): If + had V3, would have V3.'],
        ['By the time we arrived, the film ___.', 'had already started', 'has already started', 'already starts', 'was already start', 'Việc xảy ra trước một mốc trong quá khứ → quá khứ hoàn thành: had started.'],
        ['She said that she ___ tired.', 'was', 'were', 'be', 'being', 'Câu tường thuật lùi thì: "I am tired" → she said she was tired.'],
        ['He ___ be at home: the lights are off and his car is gone.', "can't", "mustn't", "shouldn't", "needn't", "Suy luận chắc chắn là không: can't be. (mustn't là cấm.)"],
        ['Not only ___ late, but he also forgot the documents.', 'did he arrive', 'he arrived', 'arrived he', 'he did arrive', 'Not only đứng đầu câu → đảo trợ động từ: Not only did he arrive…'],
        ['I wish I ___ more time to study.', 'had', 'have', 'will have', 'am having', 'Ước điều trái với hiện tại: wish + quá khứ đơn (had).']
      ],
      r: [
        {
          text: 'Although electric vehicles produce no exhaust emissions, critics argue that their environmental benefits are often overstated. Manufacturing batteries requires large amounts of energy and rare metals, and if the electricity used to charge the cars comes mainly from coal, the overall reduction in carbon emissions may be modest. Supporters respond that these concerns will diminish as power grids shift towards renewable sources and battery recycling improves.',
          qs: [
            ['According to critics, why might the benefits be "overstated"?', 'Battery production and coal-based electricity reduce the overall gain.', 'Electric cars produce a lot of exhaust.', 'Electric cars are too expensive to buy.', 'Batteries cannot be recycled at all.'],
            ['What do supporters believe?', 'The problems will become smaller over time.', 'Coal is a clean source of energy.', 'Batteries do not need rare metals.', 'The critics are completely right.'],
            ['In the text, "modest" is closest in meaning to…', 'small', 'humble', 'impressive', 'uncertain']
          ]
        },
        {
          text: 'The company\'s decision to postpone the product launch surprised investors, who had expected the new device to boost sales before the holiday season. In a statement, the CEO explained that early testing had revealed a minor but persistent software issue, and that releasing a flawed product would damage customer trust far more than a short delay. Analysts were divided: some praised the cautious approach, while others warned that competitors could take advantage of the gap.',
          qs: [
            ['Why was the launch postponed?', 'A software problem was found during testing.', 'Investors asked for a delay.', 'Competitors launched first.', 'Sales were already too high.'],
            ['What was the CEO\'s main argument?', 'A faulty product would harm trust more than a delay.', 'Delays always increase sales.', 'Testing is too expensive.', 'The holiday season is not important.'],
            ['How did analysts react?', 'They had different opinions.', 'They all agreed with the CEO.', 'They all criticised the CEO.', 'They did not comment.']
          ]
        }
      ],
      l: [
        ['Had I known the traffic would be this bad, I would have left earlier.', 'Nếu biết đường tắc thế này thì tôi đã đi sớm hơn.', 'Vì đường tắc nên tôi đã đi sớm.', 'Tôi biết đường sẽ tắc nên đã đi sớm.', 'Lần sau tôi sẽ đi sớm hơn.'],
        ['The proposal was turned down due to budget constraints.', 'Đề xuất bị từ chối vì hạn chế ngân sách.', 'Đề xuất được duyệt nhờ đủ ngân sách.', 'Ngân sách bị cắt vì đề xuất đó.', 'Đề xuất được hoãn để xem lại ngân sách.'],
        ['It\'s not worth arguing about, so let\'s just move on.', 'Chuyện này không đáng để tranh cãi, mình bỏ qua đi.', 'Chuyện này rất đáng bàn, mình bàn tiếp nhé.', 'Đừng chuyển đi chỗ khác.', 'Tranh cãi thì tốn thời gian lắm.'],
        ['She is highly unlikely to accept the offer, given the low salary.', 'Lương thấp như vậy thì rất khó có khả năng cô ấy nhận lời.', 'Cô ấy chắc chắn sẽ nhận lời dù lương thấp.', 'Cô ấy đã nhận lời vì lương cao.', 'Cô ấy từ chối vì không thích công việc.'],
        ['By the end of next year, they will have completed the new factory.', 'Đến cuối năm sau, họ sẽ xây xong nhà máy mới.', 'Cuối năm nay họ bắt đầu xây nhà máy mới.', 'Họ đã xây xong nhà máy từ năm ngoái.', 'Năm sau họ sẽ đóng cửa nhà máy.']
      ]
    }
  };
  LV._bank = BANK;

  /* Phần thêm cho mỗi mức: Part 5 từ vựng, Part 2, Part 3–4. */
  const MORE = {
    A1: {
      v5: [
        ['I am ___. Can I have some rice?', 'hungry', 'cold', 'late', 'short', 'hungry = đói.'],
        ['We cook dinner in the ___.', 'kitchen', 'bedroom', 'bathroom', 'classroom', 'kitchen = nhà bếp.'],
        ['This pen is very ___. It is only 2,000 dong.', 'cheap', 'expensive', 'heavy', 'long', 'cheap = rẻ.'],
        ['Today is Monday, so tomorrow is ___.', 'Tuesday', 'Sunday', 'Friday', 'Thursday', 'Sau thứ Hai là thứ Ba (Tuesday).'],
        ['I ___ get up at six. I do it every day!', 'always', 'never', 'sometimes', 'rarely', 'always = luôn luôn (every day = mỗi ngày).'],
        ['My father is a ___. He works in a hospital.', 'doctor', 'teacher', 'farmer', 'singer', 'doctor = bác sĩ.']
      ],
      p2: [
        ['What\'s your name?', 'I\'m Lan.', 'I\'m fine, thanks.', 'It\'s on the table.'],
        ['Where do you live?', 'In Hanoi.', 'At seven o\'clock.', 'Yes, I do.'],
        ['How old is your brother?', 'He\'s twelve.', 'He\'s tall.', 'He\'s a student.'],
        ['Do you like coffee?', 'Yes, I do.', 'Yes, it is.', 'At the café.'],
        ['What time is it?', 'It\'s half past three.', 'It\'s Monday.', 'It\'s very hot.']
      ],
      t: [
        {
          say: 'Hi Mai, it\'s Nam. I\'m at the café near the school. It\'s ten o\'clock now. Can you come at eleven? Please bring your English book. Thanks!',
          qs: [
            ['Nam đang ở đâu?', 'Ở quán cà phê gần trường', 'Ở nhà', 'Ở trong trường', 'Ở thư viện'],
            ['Nam muốn Mai đến lúc mấy giờ?', '11 giờ', '10 giờ', '7 giờ', '12 giờ'],
            ['Mai cần mang gì?', 'Sách tiếng Anh', 'Bút', 'Điện thoại', 'Tiền']
          ]
        },
        {
          say: 'Good morning, everyone. The shop is open from eight to six today. Apples are cheap today. They are only twenty thousand dong a kilo. The shop is closed on Sunday. Thank you.',
          qs: [
            ['Hôm nay cửa hàng mở cửa lúc nào?', 'Từ 8 giờ đến 6 giờ', 'Từ 6 giờ đến 8 giờ', 'Từ 8 giờ đến 10 giờ', 'Từ 7 giờ đến 6 giờ'],
            ['Hôm nay thứ gì rẻ?', 'Táo', 'Cam', 'Chuối', 'Gạo'],
            ['Ngày nào cửa hàng đóng cửa?', 'Chủ nhật', 'Thứ Bảy', 'Thứ Hai', 'Hôm nay']
          ]
        }
      ]
    },
    A2: {
      v5: [
        ['Can I ___ your pen? I\'ll give it back after class.', 'borrow', 'lend', 'sell', 'buy', 'borrow = mượn (của ai). lend = cho mượn.'],
        ['The ___ is lovely today: sunny and warm.', 'weather', 'season', 'month', 'holiday', 'weather = thời tiết.'],
        ['Please keep the ___. You need it if you want to return the shoes.', 'receipt', 'recipe', 'menu', 'address', 'receipt = hoá đơn, biên lai.'],
        ['I can\'t sleep. My neighbours are very ___.', 'noisy', 'quiet', 'kind', 'tidy', 'noisy = ồn ào.'],
        ['She ___ me to her birthday party next Saturday.', 'invited', 'visited', 'agreed', 'answered', 'invite someone to a party = mời ai đến bữa tiệc.'],
        ['The train was ___, so we waited for 40 minutes.', 'late', 'early', 'quick', 'cheap', 'late = muộn.']
      ],
      p2: [
        ['Where did you go last weekend?', 'To the beach with my family.', 'Next Saturday.', 'By motorbike.'],
        ['How much is this T-shirt?', 'It\'s 150,000 dong.', 'It\'s blue.', 'Size M, please.'],
        ['Would you like some tea?', 'Yes, please.', 'No, it isn\'t.', 'At the café.'],
        ['Why were you late this morning?', 'The bus didn\'t come.', 'At eight o\'clock.', 'Yes, I was.'],
        ['How often do you play football?', 'Twice a week.', 'For two hours.', 'With my friends.']
      ],
      t: [
        {
          say: 'Hello, this is Linh from Green Dental Clinic. I\'m calling about your appointment tomorrow at 9 a.m. The dentist is sick, so we need to move it to Thursday at the same time. Please call us back. Our number is 0243 555 678.',
          qs: [
            ['Người gọi làm việc ở đâu?', 'Phòng khám nha khoa', 'Khách sạn', 'Ngân hàng', 'Trường học'],
            ['Vì sao lịch hẹn bị đổi?', 'Vì nha sĩ bị ốm', 'Vì phòng khám đóng cửa', 'Vì người nghe bận', 'Vì trời mưa'],
            ['Lịch hẹn mới là khi nào?', 'Thứ Năm, 9 giờ sáng', 'Ngày mai, 9 giờ sáng', 'Thứ Năm, 3 giờ chiều', 'Thứ Ba, 9 giờ sáng']
          ]
        },
        {
          say: 'Attention, please. The ten fifteen train to Hai Phong will leave from platform four, not platform two. The train is about fifteen minutes late because of bad weather. We are sorry for the delay.',
          qs: [
            ['Tàu này đi đâu?', 'Hải Phòng', 'Hà Nội', 'Đà Nẵng', 'Huế'],
            ['Tàu sẽ chạy từ sân ga số mấy?', 'Số 4', 'Số 2', 'Số 10', 'Số 15'],
            ['Vì sao tàu muộn?', 'Vì thời tiết xấu', 'Vì tàu hỏng', 'Vì đông khách', 'Vì đổi sân ga']
          ]
        }
      ]
    },
    B1: {
      v5: [
        ['The meeting has been ___ until next Monday because the manager is ill.', 'postponed', 'attended', 'required', 'improved', 'postpone = hoãn lại.'],
        ['Please send your report before the ___ on Friday.', 'deadline', 'headline', 'outline', 'background', 'deadline = hạn chót.'],
        ['All visitors are ___ to wear a safety helmet in the factory.', 'required', 'require', 'requirement', 'requiring', 'be required to + động từ = bắt buộc phải làm gì.'],
        ['Our supplier is very ___: deliveries always arrive on time.', 'reliable', 'comfortable', 'possible', 'terrible', 'reliable = đáng tin cậy.'],
        ['We need new ___ for the lab, such as computers and printers.', 'equipment', 'employees', 'environment', 'events', 'equipment = thiết bị.'],
        ['Regular practice will help you ___ your English.', 'improve', 'provide', 'protect', 'prevent', 'improve = cải thiện.']
      ],
      p2: [
        ['Have you finished the report yet?', 'Almost. I\'ll send it in an hour.', 'In the meeting room.', 'Yes, I\'ll finish it tomorrow.'],
        ['Who\'s in charge of the new project?', 'Ms. Hoa from the sales team.', 'It starts next month.', 'Yes, it\'s very large.'],
        ['Could you help me move these boxes?', 'Sure, where do you want them?', 'I moved here last year.', 'They arrived by post.'],
        ['Why don\'t we take a taxi?', 'Good idea. It\'s raining.', 'Because I don\'t have a car.', 'It takes twenty minutes.'],
        ['When will the new printer arrive?', 'It should be here by Thursday.', 'In the main office.', 'It prints very fast.']
      ],
      t: [
        {
          say: 'Welcome to Sunrise Electronics. Before you start work today, please note a few changes. From next week, the factory will open at seven thirty instead of eight. The staff canteen is being repaired, so lunch will be served in the meeting hall on the second floor. Finally, remember to wear your ID badge at all times.',
          qs: [
            ['Who is the speaker probably talking to?', 'Factory workers', 'Customers in a shop', 'Hotel guests', 'School students'],
            ['What will change next week?', 'The opening time', 'The lunch menu', 'The ID badges', 'The factory manager'],
            ['Where will lunch be served?', 'In the meeting hall', 'In the canteen', 'Outside the factory', 'On the first floor']
          ]
        },
        {
          say: 'Hi, this is Tom from Fast Print. I\'m calling about the five hundred brochures you ordered. Unfortunately, we\'ve run out of the glossy paper you chose. We can print them on matt paper and deliver them on Friday as planned. Or we can wait for new glossy paper, but then delivery will be next Wednesday. Please let me know which you prefer.',
          qs: [
            ['What is the problem?', 'A type of paper is not available.', 'The brochures have mistakes.', 'The price has gone up.', 'The printer is broken.'],
            ['What happens if the customer chooses matt paper?', 'The brochures arrive on Friday.', 'The brochures arrive next Wednesday.', 'The order is cancelled.', 'The brochures cost more.'],
            ['What does the speaker ask the listener to do?', 'Say which option they prefer', 'Pay for the order', 'Visit the shop', 'Send a new design']
          ]
        }
      ]
    },
    B2: {
      v5: [
        ['Given the rising costs, a price increase now seems ___.', 'inevitable', 'invisible', 'informal', 'irrelevant', 'inevitable = không thể tránh khỏi.'],
        ['Before signing, the lawyer carried out a ___ review of the contract.', 'thorough', 'through', 'though', 'thought', 'thorough = kỹ lưỡng (dễ nhầm với through, though, thought).'],
        ['The board decided to ___ more funds to research and development.', 'allocate', 'accomplish', 'accuse', 'admire', 'allocate = phân bổ.'],
        ['All suppliers must ___ with the new safety regulations.', 'comply', 'obey', 'follow', 'respect', 'comply WITH = tuân thủ (obey, follow, respect không đi với "with").'],
        ['The main ___ of the plan is its high cost.', 'drawback', 'feedback', 'comeback', 'background', 'drawback = nhược điểm.'],
        ['The engineers confirmed that the project is technically ___.', 'feasible', 'fearful', 'festive', 'famous', 'feasible = khả thi.']
      ],
      p2: [
        ['Shouldn\'t we confirm the booking before Friday?', 'Yes, I\'ll call the hotel this afternoon.', 'It\'s a five-star hotel.', 'On Friday evening.'],
        ['Whose turn is it to lead the weekly meeting?', 'I think it\'s Nam\'s.', 'It\'s every Monday.', 'It lasted an hour.'],
        ['The client wants the changes made by tomorrow, doesn\'t she?', 'Yes, so we\'ll need to work late.', 'She changed trains in Hue.', 'The client is very tall.'],
        ['How did the presentation go?', 'Better than I expected.', 'It went to the airport.', 'At 2 p.m. in Room 5.'],
        ['Would you rather meet in person or online?', 'Online is easier for me.', 'Yes, I would.', 'I met him last year.']
      ],
      t: [
        {
          say: 'Good afternoon. As you know, our customer satisfaction scores dropped slightly last quarter. After analysing the survey results, we found that most complaints were not about product quality, but about long waiting times on our support hotline. To address this, we\'ll introduce an online chat service next month and hire five additional support staff. I\'d like each team leader to share these changes with their teams by Friday.',
          qs: [
            ['What was the main cause of complaints?', 'Long waits for customer support', 'Poor product quality', 'High prices', 'Late deliveries'],
            ['What will the company do next month?', 'Launch an online chat service', 'Close the support hotline', 'Run a new survey', 'Reduce the number of staff'],
            ['What are team leaders asked to do?', 'Tell their teams about the changes', 'Hire new staff themselves', 'Answer customer calls', 'Write a report by Friday']
          ]
        },
        {
          say: 'In local news, the city council has approved a plan to turn the old textile factory on River Road into a technology park. Supporters say the project will create around two thousand jobs, while some residents are worried about more traffic. Construction is expected to begin early next year, subject to final environmental approval.',
          qs: [
            ['What will the old factory become?', 'A technology park', 'A textile museum', 'A shopping centre', 'A housing area'],
            ['What are some residents worried about?', 'More traffic', 'Job losses', 'Noise from the factory', 'Higher taxes'],
            ['What is still needed before construction begins?', 'An environmental approval', 'A public vote', 'Two thousand new workers', 'A new road']
          ]
        }
      ]
    }
  };
  for (const lv of LV.ORDER) Object.assign(BANK[lv], MORE[lv]);

  const pick = (arr, n) => U.shuffle(arr.slice()).slice(0, n);
  const mc = (o) => Object.assign(o, { opts: U.shuffle([o.a].concat(o.wrong)) });

  /* Câu của một mức cho một kỹ năng. Đọc: 6 câu Part 5 (trộn ngữ pháp + từ vựng) rồi 3 câu về một đoạn.
     Nghe: 3 câu ngắn, 3 câu hỏi – đáp, 3 câu về một đoạn nói (câu đầu của đoạn tự phát). */
  LV.items = (lv, sk) => {
    const B = BANK[lv]; if (!B) return [];
    if (sk === 'r') {
      const g = pick(B.g, PER).map(x => mc({ lv, sk, part: 'p5', q: x[0], a: x[1], wrong: x.slice(2, 5), why: x[5] }));
      const v = pick(B.v5, PER).map(x => mc({ lv, sk, part: 'p5', q: x[0], a: x[1], wrong: x.slice(2, 5), why: x[5] }));
      const P = pick(B.r, 1)[0];
      const r = P.qs.slice(0, PER).map(x => mc({ lv, sk, part: 'p7', text: P.text, q: x[0], a: x[1], wrong: x.slice(2, 5) }));
      return [...U.shuffle([...g, ...v]), ...r];
    }
    const s = pick(B.l, PER).map(x => mc({ lv, sk, part: 'ls', say: x[0], a: x[1], wrong: x.slice(2, 5) }));
    const p2 = pick(B.p2, PER).map(x => mc({ lv, sk, part: 'p2', say: x[0], a: x[1], wrong: x.slice(2, 4) }));
    const T = pick(B.t, 1)[0];
    const t = T.qs.slice(0, PER).map((x, i) => mc({ lv, sk, part: 'p34', say: T.say, first: i === 0, q: x[0], a: x[1], wrong: x.slice(2, 5) }));
    return [...s, ...p2, ...t];
  };

  /* Chấm một kỹ năng: vững = mức cao nhất qua liên tiếp từ A1 ('A0' = dưới A1); nên ra bài = mức kế nếu ở đó đã
     đúng ≥ 5/12 (đang lên dần), không thì mức đã vững (tối thiểu A1). So theo tỉ lệ nên 9 hay 12 câu đều được. */
  const ok = (L, need) => L && L.n && L.k * 12 >= need * L.n;
  LV.scoreSkill = (answers) => {
    const by = {}, parts = {};
    for (const a of answers) {
      const L = by[a.lv] = by[a.lv] || { k: 0, n: 0 };
      L.n++; if (a.ok) L.k++;
      const p = parts[a.part] = parts[a.part] || [0, 0];
      p[1]++; if (a.ok) p[0]++;
    }
    let passed = '';
    for (const lv of LV.ORDER) { if (ok(by[lv], PASS)) passed = lv; else break; }
    const next = LV.ORDER[(passed ? LV.ORDER.indexOf(passed) : -1) + 1];
    const rec = next && ok(by[next], NEXT) ? next : (passed || 'A1');
    return { passed: passed || 'A0', rec, by, parts };
  };
  LV.score = (answers) => {
    const out = {};
    for (const sk of Object.keys(SK)) { const a = answers.filter(x => x.sk === sk); out[sk] = a.length ? LV.scoreSkill(a) : null; }
    return out;
  };

  LV.history = () => (Store.P().levelTests || []).slice();
  LV.last = () => { const h = LV.history(); return h.length ? h[h.length - 1] : null; };
  LV.daysSince = () => { const l = LV.last(); return l ? U.daysBetween(l.d, U.dayKey()) : null; };
  LV.due = () => { const d = LV.daysSince(); return d == null || d >= LV.RETEST_DAYS; };
  LV.name = lv => lv === 'A0' ? 'dưới A1' : lv;
  LV.label = lv => ({ A0: 'dưới A1 (mới bắt đầu)', A1: 'A1 · Sơ cấp', A2: 'A2 · Sơ trung cấp', B1: 'B1 · Trung cấp', B2: 'B2 · Trung cao cấp' })[lv] || lv;
  /* Mức đang dùng để ra bài cho từng kỹ năng. */
  LV.current = sk => sk === 'l' ? (Store.set().levelListen || Store.set().level || 'A1') : (Store.set().level || 'A1');
  LV.apply = (sk, lv) => {
    const s = Store.set();
    if (sk === 'l') s.levelListen = lv;
    else {
      /* Bài nghe đang "như trên": giữ nguyên mức nghe hiện tại, đổi mức nghe chỉ khi bấm nút của phần Nghe. */
      if (!s.levelListen) s.levelListen = s.level || 'A1';
      s.level = lv;
    }
    Store.saveProfile();
  };

  LV.save = (res, extra = {}) => {
    const P = Store.P();
    const slim = R => R ? { passed: R.passed, rec: R.rec, sc: Object.fromEntries(Object.entries(R.by).map(([lv, L]) => [lv, [L.k, L.n]])), parts: R.parts } : null;
    const rec = Object.assign({ d: U.dayKey(), at: Date.now(), r: slim(res.r), l: slim(res.l) }, extra);
    P.levelTests = (P.levelTests || []).concat([rec]).slice(-12);
    Store.saveProfile();
    return rec;
  };

  /* ---------------- Giao diện ---------------- */
  const canSpeak = () => !!(A.Speech && A.Speech.available && A.Speech.available());
  const icon = n => (A.UI && A.UI.icon ? A.UI.icon(n) : '');
  const sentences = t => String(t).split(/(?<=[.!?])\s+/).filter(Boolean);
  const lastLine = t => {
    if (!t) return '';
    const p = ['r', 'l'].filter(k => t[k]).map(k => `${SK[k]} ${U.esc(LV.name(t[k].passed))}`);
    return p.join(', ');
  };

  function intro(el) {
    const last = LV.last();
    el.innerHTML = `<div class="page lv-page"><div class="page-head"><h1 class="hand">Kiểm tra trình độ</h1>
        <p class="sub">2 phần: Đọc và Nghe, giống hướng TOEIC. Khoảng 15–20 phút. App dùng kết quả để ra bài vừa sức.</p></div>
      <section class="card section lv-intro">
        <ul class="lv-how">
          <li><b>Đọc:</b> điền từ vào câu (kiểu Part 5) và đọc tin nhắn, thông báo ngắn rồi trả lời (kiểu Part 7).</li>
          <li><b>Nghe:</b> nghe câu ngắn, nghe câu hỏi rồi chọn câu đáp (kiểu Part 2), nghe một đoạn ngắn rồi trả lời (kiểu Part 3–4). Cần bật loa hoặc đeo tai nghe.</li>
          <li>Mỗi phần bắt đầu từ mức dễ nhất (A1). Làm tốt thì lên mức sau, gặp mức khó thì dừng.</li>
          <li><b>Không biết thì bấm "Chưa biết"</b>, đừng đoán. Đoán trúng làm app tưởng bạn giỏi hơn thật, bài sau sẽ khó quá.</li>
          <li>Không tốn lượt AI. Khoảng 6 tuần làm lại một lần để xem tiến bộ.</li>
        </ul>
        ${canSpeak() ? '' : '<p class="err small">Máy này chưa đọc được tiếng Anh thành tiếng, nên chỉ làm được phần Đọc.</p>'}
        <p class="muted small">Đang ra bài ở mức: Đọc <b>${U.esc(LV.current('r'))}</b>, Nghe <b>${U.esc(LV.current('l'))}</b>.</p>
        ${last ? `<p class="muted small">Lần trước (${U.esc(U.viDate(last.d))}): vững ${lastLine(last)}.</p>` : ''}
        <div class="row"><button class="btn primary" data-start>Bắt đầu</button><a class="btn ghost" href="#options">Để sau</a></div>
      </section></div>`;
    el.querySelector('[data-start]').onclick = () => run(el);
  }

  function run(el) {
    A.focusMode(true);
    /* iPhone chỉ cho trang đọc thành tiếng sau một lần bấm: mở khoá giọng máy ngay lúc bấm "Bắt đầu". */
    if (canSpeak() && 'speechSynthesis' in window && !(A.Speech && A.Speech.tts)) {
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* */ }
    }
    Store.resetIdle();
    const sections = canSpeak() ? ['r', 'l'] : ['r'];
    const st = { si: 0, li: 0, items: [], i: 0, answers: [], t0: Date.now(), ptok: 0, key: null };
    const sk = () => sections[st.si];
    const startLevel = () => { st.items = LV.items(LV.ORDER[st.li], sk()); st.i = 0; };
    startLevel();

    /* Phím tắt: A–D hoặc 1–4 chọn, 0 hoặc ? = Chưa biết, Space = nghe lại. Gỡ khi rời trang. */
    const onKey = e => { if (st.key && document.body.contains(el) && el.querySelector('.lv-run [data-o]')) st.key(e); };
    document.addEventListener('keydown', onKey);
    const stopAudio = () => { st.ptok++; try { A.Speech.stop(); } catch (e) { /* */ } };
    const stopKeys = () => { st.key = null; document.removeEventListener('keydown', onKey); };
    window.addEventListener('hashchange', () => { stopKeys(); stopAudio(); }, { once: true });

    /* Đọc thành tiếng bằng giọng máy, từng câu một (máy hay cắt câu dài). */
    const speak = async text => {
      const tok = ++st.ptok;
      for (const s of sentences(text)) {
        if (tok !== st.ptok) return;
        try { await A.Speech.say(s, { device: true }); } catch (e) { return; }
      }
    };

    const header = () => {
      const pct = st.items.length ? st.i / st.items.length * 100 : 0;
      return `<div class="run-head"><button class="icon-btn" data-exit aria-label="Thoát">${icon('x') || '×'}</button>
        <div class="grow"><div class="run-title">Phần ${U.esc(SK[sk()])} · mức ${U.esc(LV.ORDER[st.li])}</div>${U.bar(pct)}</div>
        <span class="count">${Math.min(st.i + 1, st.items.length)}/${st.items.length}</span></div>`;
    };

    const show = () => {
      if (st.i >= st.items.length) return endLevel();
      const it = st.items[st.i];
      LV._cur = it; // cho bài thử tự động
      let body = '';
      if (it.part === 'p5') body = `<p class="prompt">Chọn từ đúng điền vào chỗ trống.</p><p class="q">${U.blank(it.q)}</p>`;
      else if (it.part === 'p7') body = `<p class="prompt">Đọc đoạn văn rồi trả lời.</p><div class="lv-text">${U.esc(it.text)}</div><p class="q">${U.esc(it.q)}</p>`;
      else {
        const lead = { ls: 'Nghe câu tiếng Anh rồi chọn nghĩa đúng.', p2: 'Nghe câu hỏi rồi chọn câu đáp hợp nhất.', p34: 'Nghe đoạn ngắn rồi trả lời. Được nghe lại.' }[it.part];
        body = `<p class="prompt">${lead}</p>
          <div class="row center"><button class="btn lv-listen" data-play>${icon('speaker')} ${it.part === 'p34' ? 'Nghe đoạn' : 'Nghe'}</button><span class="muted small" data-plays></span></div>
          ${it.part === 'p34' ? `<p class="q">${U.esc(it.q)}</p>` : ''}`;
      }
      el.innerHTML = `<div class="page lv-run"><div class="runner">${header()}<div class="qcard" data-q><p class="lv-skill">${U.esc(PART[it.part])}</p>${body}
        <div class="opts">${it.opts.map((o, k) => `<button class="opt" data-o="${k}"><span class="key">${'ABCD'[k]}</span><span>${U.esc(o)}</span></button>`).join('')}</div>
        <div class="row center"><button class="btn ghost lv-skip" data-skip>Chưa biết</button></div></div></div></div>`;
      el.querySelector('[data-exit]').onclick = () => { stopKeys(); stopAudio(); A.focusMode(false); A.go('#options'); };
      const t0 = Date.now();
      const answer = (given) => {
        const ms = Date.now() - t0;
        st.answers.push({ lv: it.lv, sk: it.sk, part: it.part, ok: given === it.a, skip: given == null, given, a: it.a, q: it.q || it.say, say: it.part === 'p34' ? it.say : '', why: it.why || '', ms });
        if (Store.logTime) Store.logTime(Math.min(Math.round(ms / 1000), 120));
        const nx = st.items[st.i + 1];
        if (!(nx && nx.part === 'p34' && !nx.first && it.part === 'p34')) stopAudio(); // câu hỏi tiếp của cùng đoạn: để đoạn đọc tiếp
        st.i++; show();
      };
      el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => answer(it.opts[+b.dataset.o]));
      el.querySelector('[data-skip]').onclick = () => answer(null);
      st.key = e => {
        if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea/i.test((e.target && e.target.tagName) || '')) return;
        const k = e.key.toLowerCase();
        const ix = 'abcd'.indexOf(k) >= 0 ? 'abcd'.indexOf(k) : '1234'.indexOf(k);
        if (ix >= 0 && ix < it.opts.length) { e.preventDefault(); answer(it.opts[ix]); }
        else if (k === '0' || k === '?') { e.preventDefault(); answer(null); }
        else if (k === ' ' && it.say) { e.preventDefault(); const p = el.querySelector('[data-play]'); if (p) p.click(); }
      };
      if (it.say) {
        let plays = 0;
        const play = () => {
          plays++;
          const o = el.querySelector('[data-plays]'); if (o) o.textContent = plays > 1 ? `Đã nghe ${plays} lần` : 'Bấm lại để nghe lần nữa';
          stopAudio(); speak(it.say);
        };
        el.querySelector('[data-play]').onclick = play;
        if (it.part !== 'p34' || it.first) setTimeout(() => { if (LV._cur === it) play(); }, 300);
      }
    };

    const endLevel = () => {
      const lv = LV.ORDER[st.li];
      const mine = st.answers.filter(a => a.lv === lv && a.sk === sk());
      const k = mine.filter(a => a.ok).length;
      if (k * 12 >= PASS * mine.length && st.li < LV.ORDER.length - 1) {
        el.innerHTML = `<div class="page lv-run"><section class="card section lv-mid"><h2 class="hand">${U.esc(SK[sk()])}, mức ${U.esc(lv)}: đúng ${k}/${mine.length}</h2>
          <p>Tốt lắm! Sang mức ${U.esc(LV.ORDER[st.li + 1])} nhé. Mức sau khó hơn, không biết thì cứ bấm "Chưa biết".</p>
          <div class="row"><button class="btn primary" data-next>Làm tiếp mức ${U.esc(LV.ORDER[st.li + 1])}</button><button class="btn ghost" data-stop>Dừng phần ${U.esc(SK[sk()])} ở đây</button></div></section></div>`;
        el.querySelector('[data-next]').onclick = () => { st.li++; startLevel(); show(); };
        el.querySelector('[data-stop]').onclick = () => nextSection(true);
        return;
      }
      nextSection(false);
    };

    const nextSection = (early) => {
      if (early) st.early = true;
      if (st.si < sections.length - 1) {
        const R = LV.scoreSkill(st.answers.filter(a => a.sk === sk()));
        el.innerHTML = `<div class="page lv-run"><section class="card section lv-mid"><h2 class="hand">Xong phần ${U.esc(SK[sk()])}</h2>
          <p>Phần ${U.esc(SK[sk()])}: vững ở mức <b>${U.esc(LV.name(R.passed))}</b>.</p>
          <p>Tiếp theo là phần <b>${U.esc(SK[sections[st.si + 1]])}</b> (khoảng 10 phút). Bật loa hoặc đeo tai nghe nhé.</p>
          <div class="row"><button class="btn primary" data-next>Làm phần ${U.esc(SK[sections[st.si + 1]])}</button><button class="btn ghost" data-stop>Để lần khác, xem kết quả</button></div></section></div>`;
        el.querySelector('[data-next]').onclick = () => { st.si++; st.li = 0; startLevel(); show(); };
        el.querySelector('[data-stop]').onclick = () => finish(true);
        return;
      }
      finish(early);
    };

    const finish = (early) => {
      A.focusMode(false); stopKeys(); stopAudio();
      const res = LV.score(st.answers);
      const secs = Math.round((Date.now() - st.t0) / 1000);
      const rec = LV.save(res, { secs, early: (early || st.early) || undefined, noListen: canSpeak() ? undefined : true });
      Store.event && Store.event('level', 'Kiểm tra trình độ', st.answers.length, st.answers.filter(a => a.ok).length);
      result(el, res, rec, st.answers);
    };
    show();
  }

  function result(el, res, rec, answers) {
    const prev = LV.history().slice(-2, -1)[0];
    const block = k => {
      const R = res[k];
      if (!R) return `<section class="card section lv-res" data-res="${k}"><h2>${U.esc(SK[k])}</h2><p class="muted">Lần này chưa làm phần ${U.esc(SK[k])}.</p></section>`;
      const cur = LV.current(k);
      const use = k === 'r' ? 'độ khó của từ, bài đọc và đề ngữ pháp' : 'độ dài và độ khó của bài nghe';
      const parts = Object.entries(R.parts).map(([p, s]) => `<span class="lv-score">${U.esc(PART[p] || p)}: ${s[0]}/${s[1]}</span>`).join(' ');
      const levels = Object.entries(R.by).map(([lv, L]) => `<span class="lv-score">${U.esc(lv)}: ${L.k}/${L.n}</span>`).join(' ');
      const was = prev && prev[k] ? `<p class="muted small">Lần trước (${U.esc(U.viDate(prev.d))}): vững ${U.esc(LV.name(prev[k].passed))} → lần này ${U.esc(LV.name(R.passed))}.</p>` : '';
      return `<section class="card section lv-res" data-res="${k}"><h2>${U.esc(SK[k])}</h2>
        <p class="lv-big">Vững ở mức <b>${U.esc(LV.label(R.passed))}</b></p>
        <p>Nên ra bài ở mức <b>${U.esc(R.rec)}</b>${R.rec !== R.passed && R.passed !== 'A0' ? ' (mức bạn đang lên dần)' : ''}. Mức này quyết định ${use}.</p>
        <p class="muted small">Điểm từng mức: ${levels}</p>
        <p class="muted small">Từng dạng: ${parts}</p>
        ${was}
        <div class="row" data-apply-row>${cur === R.rec
          ? `<p class="small">App đang ra bài ${U.esc(SK[k]).toLowerCase()} ở mức ${U.esc(cur)}, đúng với kết quả này.</p>`
          : `<button class="btn primary" data-apply="${k}">Dùng trình độ này (${U.esc(R.rec)})</button><span class="muted small">Đang dùng: ${U.esc(cur)}</span>`}</div>
      </section>`;
    };
    const wrong = answers.filter(a => !a.ok);
    const saidOnce = new Set(); // lời đoạn nghe chỉ hiện một lần cho cả 3 câu hỏi
    const said = a => { if (!a.say || saidOnce.has(a.say)) return ''; saidOnce.add(a.say); return `<span class="small">Lời: ${U.esc(a.say)}</span><br>`; };
    const wrongHTML = wrong.length ? `<section class="card section"><details class="lv-wrong"><summary>Xem ${wrong.length} câu sai hoặc chưa biết</summary><ol>${wrong.map(a =>
      `<li><span class="muted small">${U.esc(SK[a.sk])} ${U.esc(a.lv)} · ${U.esc(PART[a.part] || '')}</span><br>${said(a)}${U.esc(a.q)}<br>Đáp án: <b>${U.esc(a.a)}</b>${a.skip ? ' <span class="muted small">(bạn bấm Chưa biết)</span>' : (a.given ? ` <span class="muted small">(bạn chọn: ${U.esc(a.given)})</span>` : '')}${a.why ? `<br><span class="small">${U.esc(a.why)}</span>` : ''}</li>`).join('')}</ol></details></section>` : '';
    el.innerHTML = `<div class="page lv-page"><div class="page-head"><h1 class="hand">Kết quả kiểm tra</h1>
        <p class="sub">Ngữ pháp trong bài vẫn chỉ dùng những bài bạn đã học. Khoảng 6 tuần nữa app sẽ nhắc kiểm tra lại.</p></div>
      <div class="grid two">${block('r')}${block('l')}</div>
      ${wrongHTML}
      <div class="row"><a class="btn" href="#today">Về Hôm nay</a></div></div>`;
    el.querySelectorAll('[data-apply]').forEach(b => b.onclick = () => {
      const k = b.dataset.apply, R = res[k];
      LV.apply(k, R.rec);
      rec.applied = Object.assign({}, rec.applied, { [k]: true }); Store.saveProfile();
      b.closest('[data-apply-row]').innerHTML = `<p class="small">Đã đổi: bài ${U.esc(SK[k]).toLowerCase()} ra ở mức <b>${U.esc(R.rec)}</b>.</p>`;
      U.toast && U.toast(`Đã cập nhật trình độ ${SK[k]}: ${R.rec}`);
    });
  }

  A.Views = A.Views || {};
  A.Views.level = { title: 'Kiểm tra trình độ', render(el) { A.focusMode(false); intro(el); } };

  /* Khối nhỏ dùng ở Cài đặt, Hôm nay, Tiến độ. */
  LV.optionsHTML = () => {
    const last = LV.last();
    return `<p class="small lv-opt">${last ? `Kiểm tra gần nhất ${U.esc(U.viDate(last.d))}: vững ${lastLine(last)}. ` : 'Chưa biết chọn mức nào? '}<a class="btn small" href="#level">${last ? 'Kiểm tra lại' : 'Làm bài kiểm tra trình độ'}</a></p>`;
  };
  LV.todayCard = () => {
    if (!LV.due()) return '';
    let hide = 0; try { hide = +localStorage.getItem('tabm.levelLater') || 0; } catch (e) { /* */ }
    if (Date.now() < hide) return '';
    const last = LV.last();
    return `<div class="card tint section lv-today" data-lv-today><h2>${last ? 'Đã 6 tuần, kiểm tra lại trình độ?' : 'Kiểm tra trình độ Đọc và Nghe'}</h2>
      <p class="small">${last ? 'Xem mình đã lên mức nào để app ra bài vừa sức hơn.' : 'Khoảng 15–20 phút, để app biết bạn đang ở mức nào mà ra bài vừa sức. Không tốn lượt AI.'}</p>
      <div class="row"><a class="btn primary small" href="#level">Làm ngay</a><button class="btn ghost small" data-lv-later>Để sau</button></div></div>`;
  };
  LV.statsHTML = () => {
    const h = LV.history().reverse();
    const nm = R => R ? U.esc(LV.name(R.passed)) : '<span class="muted">–</span>';
    const rc = R => R ? U.esc(R.rec) : '<span class="muted">–</span>';
    const body = h.length
      ? `<div class="scroll"><table class="rt lv-hist"><thead><tr><th>Ngày</th><th>Đọc</th><th>Nghe</th><th>Ra bài Đọc</th><th>Ra bài Nghe</th></tr></thead><tbody>${h.map(t =>
        `<tr><td>${U.esc(U.viDate(t.d))}</td><td><b>${nm(t.r)}</b></td><td><b>${nm(t.l)}</b></td><td>${rc(t.r)}</td><td>${rc(t.l)}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">${LV.due() ? 'Đã đến lúc kiểm tra lại. ' : `Lần kiểm tra lại tới: khoảng ${U.esc(U.viDate(U.addDays(h[0].d, LV.RETEST_DAYS)))}. `}<a href="#level">Kiểm tra trình độ</a></p>`
      : '<p class="muted small">Chưa làm bài kiểm tra trình độ nào. <a href="#level">Làm ngay (Đọc và Nghe, không tốn lượt AI)</a></p>';
    return `<section class="section card lv-stats"><h2>Trình độ</h2>${body}</section>`;
  };
  LV.bindToday = (root) => {
    const b = root.querySelector('[data-lv-later]');
    if (b) b.onclick = () => { try { localStorage.setItem('tabm.levelLater', String(Date.now() + 7 * 864e5)); } catch (e) { /* */ } const c = root.querySelector('[data-lv-today]'); if (c) c.remove(); };
  };
})(window.App);
