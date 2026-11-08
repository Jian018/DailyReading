/* ScrollMind AI — 30 original B1-level reading passages.
   All articles are included offline. External links are optional further reading,
   not live AI-generated text. To add an article, copy one object below. */

globalThis.SCROLLMIND_ARTICLES = [
  // ── AI / TECHNOLOGY ──────────────────────────────────────────────────
  {
    id: 'tech-01', category: 'technology', title: 'How AI Learns to Notice Patterns',
    subtitle: 'A useful way to understand machine learning without difficult mathematics.',
    source: { name: 'NIST · AI Risk Management Framework', url: 'https://www.nist.gov/itl/ai-risk-management-framework' },
    body: `Imagine that you want a computer to recognize pictures of cats. You could write many rules: cats have ears, eyes, and tails. But dogs have these things too. Writing enough rules would be very difficult.

Machine learning takes another path. We show the computer many examples and let it find useful patterns. During training, a model changes its internal numbers to make better predictions. When the answer is wrong, the training process adjusts those numbers.

A model can become very good at a task without understanding it as a person does. It may also learn mistakes from its examples. If most training pictures show cats indoors, a model might wrongly connect cats with sofas.

This is why testing matters. A good AI system needs clear goals, varied examples, and checks on new data. The important question is not only, “Can it give an answer?” It is also, “When should we trust that answer?”`,
    vocab: { recognize: '辨认', patterns: '模式', predictions: '预测', varied: '多样的' },
    quiz: [
      { q: 'What is the main idea of machine learning in the article?', options: ['Writing every possible rule', 'Finding patterns from examples', 'Storing only cat pictures'], correct: 1, reason: 'The model learns useful patterns from many examples.' },
      { q: 'Why should we test an AI model with new data?', options: ['To find possible mistakes', 'To make the screen brighter', 'To remove all numbers'], correct: 0, reason: 'New data can reveal errors that training examples did not show.' }
    ]
  },
  {
    id: 'tech-02', category: 'technology', title: 'Why Websites Need a Frontend and a Backend',
    subtitle: 'Follow one online order from your browser to a server.',
    source: { name: 'MDN · How the Web Works', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works' },
    body: `When you visit an online shop, you see pictures, prices, and buttons. This visible part is the frontend. It runs mainly in your browser and helps you interact with the website.

Now imagine you click “Buy.” The website must check whether the item is available, calculate a total, and save your order. These tasks often happen in the backend, which runs on a server. The server may also talk to a database, where information is stored.

The frontend and backend send messages to each other. A common way to do this is through an API. Think of an API as a waiter who carries requests from your table to a kitchen and brings back the result.

Not every website needs a backend. A simple reading page can work with HTML, CSS, and JavaScript alone. But when many users need accounts, shared data, or private information, a backend usually becomes important.`,
    vocab: { interact: '互动', available: '有货的；可用的', database: '数据库', requests: '请求' },
    quiz: [
      { q: 'Where does a website frontend mainly run?', options: ['In the browser', 'Inside a printer', 'Only in a database'], correct: 0, reason: 'The frontend is the part you use in a browser.' },
      { q: 'What is one job of an API?', options: ['Painting photos', 'Carrying requests and results', 'Charging your phone'], correct: 1, reason: 'APIs help different parts of software communicate.' }
    ]
  },
  {
    id: 'tech-03', category: 'technology', title: 'The Hidden Cost of Free Apps',
    subtitle: 'What to consider before exchanging personal data for convenience.',
    source: { name: 'FTC · Privacy and Security', url: 'https://www.ftc.gov/business-guidance/privacy-security' },
    body: `A free app can feel like a wonderful deal. You get maps, games, or useful tools without paying money. But building and operating an app costs money, so companies need another way to support the service.

Some apps earn money through advertising. Others sell extra features or offer paid plans. A few collect information about how people use their services. That information can help improve a product, but it may also create privacy risks.

Before installing an app, ask what information it needs. A weather app may need your rough location, but does it need access to every photo? Permission requests should make sense for the service you are using.

Free does not always mean unsafe, and paid does not always mean private. A better habit is to read the important privacy settings, choose strong passwords, and give apps only the access they need. Your attention and data have value.`,
    vocab: { advertising: '广告', collect: '收集', privacy: '隐私', permission: '权限' },
    quiz: [
      { q: 'Why can a free app still have a cost?', options: ['It may use your attention or data', 'It always sends a paper bill', 'It cannot work offline'], correct: 0, reason: 'Some services are supported by ads or user information.' },
      { q: 'What is a sensible app-permission habit?', options: ['Allow every request', 'Check whether access is necessary', 'Never update any app'], correct: 1, reason: 'Permissions should match what the app needs to do.' }
    ]
  },
  {
    id: 'tech-04', category: 'technology', title: 'Why Recommendation Systems Feel So Personal',
    subtitle: 'How a feed guesses what you may want to see next.',
    source: { name: 'NIST · Trustworthy AI', url: 'https://www.nist.gov/itl/ai-risk-management-framework' },
    body: `Two people can open the same video app and see very different pages. The app may use a recommendation system to choose which items appear first. It looks for signals about what each person seems to enjoy.

Signals can include what you click, how long you watch, and which topics you skip. The system compares these actions with patterns found in other users. It then makes a guess about what might keep your interest.

This can be useful. A person who loves cooking may quickly find new recipes. However, recommendations can also create a narrow view. If you only see ideas similar to your old choices, you may miss interesting or important information.

You can shape your feed by searching for different topics and following reliable sources. Remember that a system designed to hold your attention is not necessarily designed to improve your knowledge. Your choices still matter.`,
    vocab: { recommendation: '推荐', signals: '信号', narrow: '狭窄的', reliable: '可靠的' },
    quiz: [
      { q: 'Which action may act as a signal to a recommendation system?', options: ['How long you watch', 'Your phone color only', 'The weather in space'], correct: 0, reason: 'Viewing time can help a system guess your interests.' },
      { q: 'What is one risk of a highly personal feed?', options: ['It shows too many books', 'It may limit different viewpoints', 'It turns off the internet'], correct: 1, reason: 'Similar recommendations can create a narrow view.' }
    ]
  },
  {
    id: 'tech-05', category: 'technology', title: 'What Happens When You Type a Web Address?',
    subtitle: 'A small journey from your keyboard to a distant computer.',
    source: { name: 'MDN · How the Web Works', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works' },
    body: `You type a web address and press Enter. A page appears a moment later. Several important steps happen during that short wait, even though you cannot see them.

First, your browser needs to find the computer that hosts the website. A service called DNS helps turn a familiar domain name into an IP address. You can think of this as looking up a phone number in an address book.

Next, your browser sends a request across the internet. The website's server sends back information. HTML describes the structure of the page, CSS controls its appearance, and JavaScript can add interaction. Your browser combines these pieces into what you see.

A slow connection, a busy server, or a large image can delay the result. Once you understand these steps, website problems feel less mysterious. The internet is not magic: it is many computers exchanging carefully organized messages.`,
    vocab: { hosts: '托管', domain: '域名', structure: '结构', delay: '延迟' },
    quiz: [
      { q: 'What does DNS help a browser find?', options: ['A website’s IP address', 'A better keyboard', 'Your favorite song'], correct: 0, reason: 'DNS connects domain names with network addresses.' },
      { q: 'What is CSS mainly used for?', options: ['Saving passwords', 'Controlling page appearance', 'Sending packages'], correct: 1, reason: 'CSS styles the visible webpage.' }
    ]
  },
  {
    id: 'tech-06', category: 'technology', title: 'Why Good Software Needs Testing',
    subtitle: 'A small mistake can teach a big lesson about quality.',
    source: { name: 'MDN · Debugging JavaScript', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/What_went_wrong' },
    body: `Imagine building a calculator. It works when you enter 2 + 3, so you decide it is finished. Later, a user enters a negative number, and the calculator gives a strange result.

This is a common software problem. A program can work in one situation and fail in another. Testing means checking different examples, including unusual cases. Developers call these edge cases.

A useful test has three parts: an input, an expected result, and the actual result. If the expected and actual results are different, you have found something to investigate. Fixing the problem is called debugging.

Testing is not a sign that a developer is weak. It is a sign that software is being treated seriously. For a reading website, you might test what happens when the user pauses, changes speed, or closes the tab. Good quality comes from asking what could go wrong before users discover it themselves.`,
    vocab: { unusual: '不寻常的', expected: '预期的', investigate: '调查', debugging: '除错' },
    quiz: [
      { q: 'What is an edge case?', options: ['An unusual situation to test', 'A type of mouse', 'The first website page'], correct: 0, reason: 'Edge cases help reveal failures that normal examples may miss.' },
      { q: 'Why do developers test software?', options: ['To make code longer', 'To find problems before users do', 'To avoid learning'], correct: 1, reason: 'Testing checks whether software works in different situations.' }
    ]
  },

  // ── PSYCHOLOGY ───────────────────────────────────────────────────────
  {
    id: 'psy-01', category: 'psychology', title: 'Why Sleep Helps You Remember',
    subtitle: 'Your brain does important work after you close your eyes.',
    source: { name: 'NIH · Healthy Sleep', url: 'https://health.nih.gov/health-topics-a-z/healthy-sleep' },
    body: `Many people study late into the night because they want to remember more. Yet sleep is not simply a break from learning. It plays an important part in how the brain handles new information.

During the day, you collect facts, skills, and experiences. While you sleep, the brain helps strengthen some of those memories. Different sleep stages support learning in different ways. A lack of sleep can also make it harder to focus the next day.

Imagine studying ten English words. You read them, test yourself, and go to bed at a reasonable time. The next morning, you try to remember them without looking. This combination of practice and rest is usually more useful than reading the same list while feeling exhausted.

Good learning is not about being busy every minute. Give yourself time to practice, pause, and sleep. Your brain needs recovery as well as effort.`,
    vocab: { strengthen: '加强', stages: '阶段', focus: '专注', exhausted: '疲惫不堪的' },
    quiz: [
      { q: 'What does sleep support?', options: ['Memory and learning', 'Only muscle growth', 'The need to study all night'], correct: 0, reason: 'Sleep helps the brain work with new memories.' },
      { q: 'What is a helpful word-learning routine?', options: ['Read once and never return', 'Practice, sleep, then test yourself', 'Avoid all breaks'], correct: 1, reason: 'Active recall and enough sleep can support learning.' }
    ]
  },
  {
    id: 'psy-02', category: 'psychology', title: 'The Problem with Multitasking',
    subtitle: 'Why doing two thinking tasks at once often feels harder.',
    source: { name: 'APA · Multitasking Research', url: 'https://www.apa.org/topics/research/multitasking' },
    body: `You are writing an email when a message arrives. You answer it, return to the email, and then check a new video. After twenty minutes, you have been busy, but the email is still unfinished.

People often call this multitasking. For many thinking tasks, the brain is actually switching attention from one activity to another. Each switch can create a small cost because you need to remember where you stopped.

Some tasks work well together. You may enjoy walking while listening to music. But writing a report and reading a chat both need language and attention. Doing them together can increase mistakes and make work feel slower.

Try a simple experiment tomorrow. Work on one task for fifteen minutes with notifications turned off. Then take a short break to check messages. You may discover that focus is less about forcing your brain and more about removing unnecessary choices.`,
    vocab: { multitasking: '多任务处理', attention: '注意力', notifications: '通知', unnecessary: '不必要的' },
    quiz: [
      { q: 'What often happens during two difficult thinking tasks?', options: ['Attention switches between them', 'Memory becomes unlimited', 'Time stops'], correct: 0, reason: 'Switching attention adds a mental cost.' },
      { q: 'Which method does the article suggest?', options: ['Open more notifications', 'Focus for fifteen minutes', 'Answer every message at once'], correct: 1, reason: 'A short period without interruptions may improve focus.' }
    ]
  },
  {
    id: 'psy-03', category: 'psychology', title: 'Why We Notice Information That Agrees with Us',
    subtitle: 'A gentle introduction to confirmation bias.',
    source: { name: 'Britannica · Confirmation Bias', url: 'https://www.britannica.com/science/confirmation-bias' },
    body: `Suppose you believe that people who wake up early are always more successful. You read an interview with a business leader who wakes at five. You remember the story because it supports your belief.

Later, you meet a successful person who works best at night. You may ignore that example or tell yourself it is unusual. This is one way confirmation bias can appear. We tend to notice and accept information that fits what we already think.

The problem is not that we have opinions. Everyone does. The problem comes when we stop checking them. A single story may be interesting, but it does not prove a general rule. We need to look at different examples and stronger evidence.

When you read an article, ask: “What information would change my mind?” This question can feel uncomfortable, but it helps turn reading into real thinking. Being willing to update an opinion is a strength.`,
    vocab: { belief: '信念', confirmation: '确认', bias: '偏见', evidence: '证据' },
    quiz: [
      { q: 'What is confirmation bias?', options: ['Preferring information that agrees with our beliefs', 'Always remembering numbers', 'Being unable to read'], correct: 0, reason: 'We may focus on evidence that supports our existing view.' },
      { q: 'Which question can improve critical thinking?', options: ['Who has the loudest voice?', 'What could change my mind?', 'How can I avoid all news?'], correct: 1, reason: 'Looking for opposing evidence helps us question our ideas.' }
    ]
  },
  {
    id: 'psy-04', category: 'psychology', title: 'Why Small Rewards Change Our Behavior',
    subtitle: 'How habits grow from repeated actions and results.',
    source: { name: 'NIH · Healthy Habits', url: 'https://newsinhealth.nih.gov/2018/03/creating-healthy-habits' },
    body: `Imagine you read English for five minutes and then mark a box on a calendar. That small mark may give you a sense of progress. Over time, the good feeling can make it easier to begin again.

Many habits are connected to cues, actions, and rewards. A cue reminds you to do something. The action is what you do. The reward is the result that makes the action feel useful or pleasant. This pattern is not perfect, but it is helpful for planning routines.

For example, you could place a book beside your breakfast table. After breakfast, read one short page. Then enjoy a cup of tea. Keeping the action small makes it easier to repeat on difficult days.

Rewards do not need to cost money. A clear progress chart, a quiet moment, or the satisfaction of finishing can be enough. A habit becomes powerful when it is easy to start and worth repeating.`,
    vocab: { rewards: '奖励', progress: '进步', cues: '提示信号', routines: '日常习惯' },
    quiz: [
      { q: 'What can act as a cue for reading?', options: ['A book beside breakfast', 'A random distant noise', 'A closed shop'], correct: 0, reason: 'A visible book can remind you of your reading routine.' },
      { q: 'Why keep a new habit small?', options: ['To make it easy to repeat', 'To make it expensive', 'To remove all progress'], correct: 0, reason: 'Small actions are easier to do consistently.' }
    ]
  },
  {
    id: 'psy-05', category: 'psychology', title: 'What Stress Does to Attention',
    subtitle: 'Why a busy mind can struggle with a simple task.',
    source: { name: 'NIH · Stress', url: 'https://www.nimh.nih.gov/health/publications/so-stressed-out-fact-sheet' },
    body: `A little stress can help you act quickly. Before an important meeting, your body may become more alert. You notice possible problems and prepare carefully. Stress is part of the body's response to a challenge.

However, when stress stays high, it may become difficult to pay attention, sleep, or think clearly. You might read one paragraph three times and still forget its meaning. This does not mean your brain has stopped working. It means your attention is carrying a heavy load.

Simple actions may help manage everyday stress. You can take a short walk, write down the next task, or speak to someone you trust. Breaking a large problem into smaller steps may also make it feel more manageable.

Stress has many causes, and serious or ongoing problems may need professional support. For normal study days, remember that calm reading is often better than forcing yourself to race through words.`,
    vocab: { alert: '警觉的', challenge: '挑战', manageable: '可管理的', ongoing: '持续的' },
    quiz: [
      { q: 'What can happen when stress stays high?', options: ['Attention may become harder', 'All memories become perfect', 'You no longer need sleep'], correct: 0, reason: 'High stress can affect focus and clear thinking.' },
      { q: 'Which action may help with everyday stress?', options: ['Add more tasks at once', 'Take a short walk', 'Ignore sleep forever'], correct: 1, reason: 'Movement and smaller steps may help manage stress.' }
    ]
  },
  {
    id: 'psy-06', category: 'psychology', title: 'The Difference Between Confidence and Evidence',
    subtitle: 'A confident answer can still be wrong.',
    source: { name: 'NIST · AI Risk Management Framework', url: 'https://www.nist.gov/itl/ai-risk-management-framework' },
    body: `A person can explain an idea with a strong voice and clear words. Listeners may feel that the speaker knows the truth. But confidence is a feeling or a way of speaking; it is not the same thing as evidence.

Think about a friend who says a new product will succeed. Your friend might have good reasons, or might simply be excited. To judge the claim, you need information about customers, costs, competition, and real results.

The same problem appears when we use AI tools. An AI answer can sound polished even when some details are mistaken. A well-written sentence is not proof that every fact is correct.

A useful habit is to separate three questions: What is the claim? What evidence supports it? What information is missing? These questions help you make decisions without attacking the person who made the claim. Good thinking is curious, not only confident.`,
    vocab: { confidence: '信心', evidence: '证据', polished: '流畅精致的', claim: '主张' },
    quiz: [
      { q: 'What does the article say about a confident answer?', options: ['It is always right', 'It can still be wrong', 'It does not need evidence'], correct: 1, reason: 'Confidence and evidence are different things.' },
      { q: 'Which question checks a claim?', options: ['Who speaks fastest?', 'What evidence supports it?', 'How loud is the voice?'], correct: 1, reason: 'Evidence helps us test whether a claim is true.' }
    ]
  },

  // ── BUSINESS / MONEY ─────────────────────────────────────────────────
  {
    id: 'biz-01', category: 'business', title: 'Why Customers Buy a Solution, Not a Feature',
    subtitle: 'The first question a small business should ask.',
    source: { name: 'US SBA · Market Research', url: 'https://www.sba.gov/business-guide/plan-your-business/market-research-competitive-analysis' },
    body: `Imagine that you build an app with twenty beautiful features. It has charts, colors, and buttons. You are proud of the work. But after the launch, almost nobody uses it. What went wrong?

One possible problem is that you built features before learning about a real need. Customers usually want to solve a problem or reach a goal. They do not buy a feature simply because a developer thinks it is clever.

Suppose office workers spend an hour every week copying information into forms. A simple tool that saves thirty minutes may be more valuable than an app with many impressive screens. The saved time is the real benefit.

Before building, talk to possible users. Ask what task is difficult, how often it happens, and what they do today. Listen more than you sell. A good business begins with understanding a problem, not with writing code as quickly as possible.`,
    vocab: { launch: '推出', features: '功能', valuable: '有价值的', benefit: '益处' },
    quiz: [
      { q: 'What should a product builder understand first?', options: ['A real customer problem', 'The logo color', 'The most complex coding language'], correct: 0, reason: 'A useful product should solve a real need.' },
      { q: 'Why might a simple tool be valuable?', options: ['It has more screens', 'It saves users time', 'It uses difficult words'], correct: 1, reason: 'Saving time can be a clear customer benefit.' }
    ]
  },
  {
    id: 'biz-02', category: 'business', title: 'Compound Interest: Money That Can Grow on Itself',
    subtitle: 'A simple example of growth over time.',
    source: { name: 'CFPB · Compound Interest', url: 'https://www.consumerfinance.gov/ask-cfpb/how-does-compound-interest-work-en-1683/' },
    body: `Suppose you save $1,000 in an account that pays 5% interest each year. After the first year, you have $1,050. If you leave that money in the account, the next year's interest can be calculated on $1,050, not only the original $1,000.

This is compound interest. You earn interest on your savings and on interest earned earlier. Over many years, the effect can become much larger. Time is an important part of the process.

But the idea has two sides. Compound interest can help savings grow, while compound interest on debt can increase what you owe. Rates, fees, and how often interest is added all matter. Investment returns are not guaranteed like the simple example.

The lesson is not that getting rich is easy. It is that small financial choices today can have a larger effect in the future. Understanding interest helps you compare saving, borrowing, and investing more carefully.`,
    vocab: { compound: '复合的', original: '原本的', debt: '债务', guaranteed: '有保证的' },
    quiz: [
      { q: 'What makes compound interest different?', options: ['Interest can earn more interest', 'Money never changes', 'Interest is always negative'], correct: 0, reason: 'Earlier interest can become part of the next calculation.' },
      { q: 'Where can compounding work against you?', options: ['On some debt', 'In a notebook', 'In a calendar'], correct: 0, reason: 'Unpaid debt interest can also grow over time.' }
    ]
  },
  {
    id: 'biz-03', category: 'business', title: 'The Simple Idea Behind an Emergency Fund',
    subtitle: 'A financial safety net is about choices, not excitement.',
    source: { name: 'CFPB · Emergency Savings', url: 'https://www.consumerfinance.gov/consumer-tools/savings/' },
    body: `Your phone breaks on the same week that your bicycle needs repairs. Both expenses are unexpected, but you still need to pay for them. Without savings, you might have to borrow money or delay another important payment.

An emergency fund is money kept for unplanned but necessary costs. It is different from saving for a holiday or a new computer. Its job is to give you more options when life becomes difficult.

There is no single amount that fits every person. Your income, bills, family responsibilities, and job situation all matter. Some people begin with a small goal and add a little money after each payday. A separate savings account may make the money easier to protect.

The fund is not meant to make you rich. It is meant to reduce the damage of a financial surprise. A strong plan often starts by making everyday life more stable.`,
    vocab: { unexpected: '意外的', expenses: '开支', borrow: '借款', stable: '稳定的' },
    quiz: [
      { q: 'What is an emergency fund mainly for?', options: ['Unexpected necessary costs', 'Buying every new gadget', 'Daily entertainment only'], correct: 0, reason: 'Emergency savings help with unplanned important expenses.' },
      { q: 'Why is there no perfect amount for everyone?', options: ['People have different situations', 'Money is imaginary', 'All jobs pay the same'], correct: 0, reason: 'Needs depend on income, bills, and responsibilities.' }
    ]
  },
  {
    id: 'biz-04', category: 'business', title: 'Why a Small Business Must Understand Cash Flow',
    subtitle: 'A company can make sales and still struggle to pay bills.',
    source: { name: 'US SBA · Manage Your Finances', url: 'https://www.sba.gov/business-guide/manage-your-business/manage-your-finances' },
    body: `A small bakery sells many cakes to a hotel. The hotel promises to pay next month. Sales look strong on paper, but the bakery must buy flour and pay workers this week. This creates a cash flow problem.

Cash flow means money coming into and going out of a business. It is different from profit. A business can record a sale before it receives the money. It may be profitable over a period but still lack cash at the wrong moment.

Business owners need to know when bills are due and when customers are likely to pay. Keeping a simple weekly plan can help them see problems early. They may need to ask for deposits, reduce unnecessary costs, or build a cash reserve.

Many new founders focus on how much they can sell. That matters, but survival also depends on timing. The question is not only “Did we earn money?” It is also “Can we pay what we owe today?”`,
    vocab: { promises: '承诺', 'cash flow': '现金流', profitable: '有利润的', reserve: '储备' },
    quiz: [
      { q: 'Why can a company with good sales have trouble?', options: ['Customers may pay later than bills are due', 'It has a website', 'Workers like cake'], correct: 0, reason: 'Cash timing can be different from sales timing.' },
      { q: 'What does cash flow describe?', options: ['Money in and out of a business', 'Only the business logo', 'Only the number of products'], correct: 0, reason: 'Cash flow tracks payments received and made.' }
    ]
  },
  {
    id: 'biz-05', category: 'business', title: 'What Diversification Can and Cannot Do',
    subtitle: 'Spreading risk is useful, but it is not a magic shield.',
    source: { name: 'Investor.gov · Diversification', url: 'https://www.investor.gov/introduction-investing/getting-started/asset-allocation' },
    body: `Imagine keeping all your money in the shares of one company. If that company has serious trouble, much of your money could be at risk. One way to reduce this specific risk is to spread investments among different assets.

This is called diversification. Instead of depending on one result, you own a mix. Some investors spread money across companies, industries, and types of assets, such as shares and bonds.

However, diversification does not remove every risk. During a major market problem, many investments can lose value at the same time. A plan must still consider when you need the money and how much loss you could accept.

There is also a difference between learning about investing and making a real investment decision. Before acting, understand costs, risks, and the product itself. Diversification is a useful tool, but careful thinking remains necessary.`,
    vocab: { shares: '股票', diversification: '分散投资', industries: '行业', accept: '接受' },
    quiz: [
      { q: 'What is the main purpose of diversification?', options: ['Spreading investment risk', 'Guaranteeing profit', 'Avoiding all decisions'], correct: 0, reason: 'Different investments can reduce dependence on a single result.' },
      { q: 'Does diversification guarantee that you will never lose money?', options: ['Yes', 'No', 'Only on Mondays'], correct: 1, reason: 'Many investments may fall together.' }
    ]
  },
  {
    id: 'biz-06', category: 'business', title: 'The First Ten Customers Matter More Than a Logo',
    subtitle: 'A realistic way to test a small business idea.',
    source: { name: 'US SBA · Market Research', url: 'https://www.sba.gov/business-guide/plan-your-business/market-research-competitive-analysis' },
    body: `When people imagine starting a business, they often think about a name, a logo, and a beautiful website. These things can help, but they do not prove that customers want the product.

A better early question is simple: can you find ten people with a problem worth solving? Talk to them before building everything. Ask how they solve the problem now, what is frustrating, and whether they have paid for a solution before.

Next, build a small version that does one important job. Show it to real users. Watch where they get confused and what they ask for. Their actions may teach you more than polite compliments.

Even a few paying customers are useful because payment is a strong sign of value. Ten customers do not guarantee a successful company, but they can help you learn much faster than spending months on decoration. Build evidence before building size.`,
    vocab: { frustrating: '令人沮丧的', solution: '解决方案', compliments: '赞美', decoration: '装饰' },
    quiz: [
      { q: 'What should founders check before adding many features?', options: ['Whether people have a real problem', 'Whether the logo is gold', 'Whether the app has 100 pages'], correct: 0, reason: 'Customer problems are more important than decoration.' },
      { q: 'Why can paying customers teach you something important?', options: ['Payment suggests real value', 'They always know programming', 'They never complain'], correct: 0, reason: 'Paying for a solution is stronger evidence than a compliment.' }
    ]
  },
  // ── SCIENCE / HISTORY ────────────────────────────────────────────────
  {
    id: 'sci-01', category: 'science', title: 'How Scientists Know Earth Is Getting Warmer',
    subtitle: 'Why climate science depends on many kinds of evidence.',
    source: { name: 'NASA · Climate Evidence', url: 'https://science.nasa.gov/climate-change/evidence/' },
    body: `Weather changes from day to day. One afternoon may be cold, even during a warmer year. Climate is different: it describes patterns over many years. Scientists study these long-term patterns to understand changes on Earth.

They use information from weather stations, ocean measurements, satellites, and natural records such as tree rings and ice. Each source gives part of the picture. Together, they show that the planet has warmed over the modern period.

Scientists also investigate why the change is happening. Greenhouse gases, including carbon dioxide, hold some heat in the atmosphere. Human activities, especially burning fossil fuels, have added large amounts of these gases. The evidence supports the conclusion that people are the main cause of recent global warming.

A strong scientific explanation does not depend on one hot day or one photograph. It depends on many measurements that tell a consistent story over time.`,
    vocab: { climate: '气候', measurements: '测量数据', atmosphere: '大气层', consistent: '一致的' },
    quiz: [
      { q: 'How is climate different from daily weather?', options: ['Climate describes long-term patterns', 'Climate is one afternoon', 'Climate never changes'], correct: 0, reason: 'Climate is studied over long periods, not single days.' },
      { q: 'Which evidence do scientists use?', options: ['Only one photo', 'Satellites and many other measurements', 'Only personal guesses'], correct: 1, reason: 'Many independent sources help build the climate picture.' }
    ]
  },
  {
    id: 'sci-02', category: 'science', title: 'The Journey of a Drop of Water',
    subtitle: 'Meet the natural process that connects oceans, clouds, and rivers.',
    source: { name: 'USGS · Water Cycle', url: 'https://www.usgs.gov/special-topics/water-science-school/science/water-cycle' },
    body: `Imagine a drop of water in the ocean. Sunlight warms the sea, and some water becomes vapor, a gas that rises into the air. This process is called evaporation. Salt usually stays behind in the ocean.

Higher in the sky, water vapor can cool and form tiny liquid drops. Many drops together make clouds. When drops grow large enough, they may fall as rain. In colder conditions, water can fall as snow instead.

Once rain reaches the ground, different things can happen. Some water flows into rivers and returns to the sea. Some enters the soil and becomes groundwater. Plants can also take in water and later release some back into the air.

This movement is called the water cycle. It does not have one clear starting point because water is always moving and changing form. Understanding the cycle helps people think about drinking water, farming, floods, and droughts.`,
    vocab: { vapor: '水蒸气', evaporation: '蒸发', groundwater: '地下水', droughts: '干旱' },
    quiz: [
      { q: 'What is evaporation?', options: ['Liquid water becoming vapor', 'Clouds turning into mountains', 'Rivers becoming salt'], correct: 0, reason: 'Warmth can change liquid water into water vapor.' },
      { q: 'Why does the water cycle have no single start?', options: ['Water keeps moving and changing', 'Rain never falls', 'Oceans are empty'], correct: 0, reason: 'It is a continuous natural cycle.' }
    ]
  },
  {
    id: 'sci-03', category: 'science', title: 'Why Human Life Expectancy Increased',
    subtitle: 'A major change in world history is about everyday life.',
    source: { name: 'Our World in Data · Life Expectancy', url: 'https://ourworldindata.org/life-expectancy' },
    body: `In the past, many families faced diseases that were difficult to prevent or treat. Clean drinking water was less common in many places. Babies and young children faced especially high risks.

Over time, public health and medical care improved in many parts of the world. Better water systems, sanitation, nutrition, vaccines, and treatments helped more people survive. These changes did not happen at the same speed everywhere.

Researchers use life expectancy to understand how health conditions change. Life expectancy at birth is a summary based on death rates across ages. It does not predict the exact age that one person will die.

Global life expectancy has risen greatly over the last two centuries, although serious inequalities remain. The story teaches an important lesson: progress is often made through many small improvements working together. Clean water and basic health systems can matter as much as an exciting new invention.`,
    vocab: { sanitation: '环境卫生', nutrition: '营养', expectancy: '预期寿命', inequalities: '不平等现象' },
    quiz: [
      { q: 'Which change helped people live longer?', options: ['Cleaner water and medical progress', 'Less public health care', 'More dirty water'], correct: 0, reason: 'Public health and treatment improvements helped survival.' },
      { q: 'Does life expectancy predict one person’s exact lifespan?', options: ['Yes', 'No', 'Only for children'], correct: 1, reason: 'It summarizes death rates in a population.' }
    ]
  },
  {
    id: 'sci-04', category: 'science', title: 'Why the Moon Looks Different Each Night',
    subtitle: 'Moon phases are about sunlight and your point of view.',
    source: { name: 'NASA · Moon Phases', url: 'https://science.nasa.gov/moon/moon-phases/' },
    body: `Look at the Moon on different nights. Sometimes it looks like a thin curved line, sometimes like half a circle, and sometimes like a bright full disk. The Moon itself is not changing its shape.

The Sun lights up half of the Moon at any moment. As the Moon moves around Earth, we see different parts of that sunlit half. These changing views are called phases. A full Moon appears when the side facing us is almost fully lit.

A common mistake is to think that Earth's shadow creates the regular Moon phases. Earth's shadow can cause a lunar eclipse, but that is a different event. Normal Moon phases happen because of the positions of the Sun, Earth, and Moon.

You can learn a lot by watching the same object carefully over time. Try drawing the Moon for a week and writing down what you see. Observation is the beginning of many scientific questions.`,
    vocab: { curved: '弯曲的', disk: '圆盘', phases: '月相', eclipse: '食（日食或月食）' },
    quiz: [
      { q: 'What causes the regular phases of the Moon?', options: ['Different views of the sunlit Moon', 'The Moon changing shape', 'Rain clouds only'], correct: 0, reason: 'Our viewing angle changes as the Moon travels around Earth.' },
      { q: 'What can Earth’s shadow cause?', options: ['A lunar eclipse', 'Every normal phase', 'The Moon to disappear forever'], correct: 0, reason: 'A lunar eclipse is different from ordinary Moon phases.' }
    ]
  },
  {
    id: 'sci-05', category: 'science', title: 'How the Printing Press Changed Ideas',
    subtitle: 'A communication technology that helped knowledge travel.',
    source: { name: 'Britannica · Printing Press', url: 'https://www.britannica.com/technology/printing-press' },
    body: `Long ago, making copies of books could take a great deal of time. People sometimes copied pages by hand. This made books expensive and limited how many copies could be produced.

Printing methods existed in Asia long before modern European printing. In fifteenth-century Europe, Johannes Gutenberg developed a system using movable metal type and a press. This helped make the production of printed books faster and more practical in that region.

More copies meant that ideas could reach more readers. Religious writings, scientific observations, and political arguments could travel across cities and countries. Printing did not automatically make every idea correct, but it made public debate and the sharing of information easier.

Today we face a similar question with the internet. Information can spread quickly, but speed is not the same as truth. The history of printing reminds us that a powerful communication tool needs thoughtful readers.`,
    vocab: { copies: '副本', movable: '可移动的', arguments: '论点', debate: '讨论；辩论' },
    quiz: [
      { q: 'What did faster printing make easier?', options: ['Sharing ideas widely', 'Removing all errors', 'Stopping scientific work'], correct: 0, reason: 'More books made information easier to distribute.' },
      { q: 'Does fast information sharing guarantee truth?', options: ['Yes', 'No', 'Only in books'], correct: 1, reason: 'Speed does not prove that information is accurate.' }
    ]
  },
  {
    id: 'sci-06', category: 'science', title: 'Why Scientists Compare Groups',
    subtitle: 'Fair tests help separate real effects from simple guesses.',
    source: { name: 'NIH · Understanding Clinical Studies', url: 'https://newsinhealth.nih.gov/2016/06/understanding-clinical-studies' },
    body: `Suppose a new study method promises to improve reading scores. Ten students try it, and their scores rise. Does that prove the method works? Not necessarily. Perhaps the students also practiced more, had easier questions, or improved naturally.

Researchers often compare groups to understand what caused a change. One group may use a new method while another uses the usual approach. When possible, other conditions should be similar. This helps reduce the effect of unrelated factors.

The size and design of a study matter too. A result from a very small group may happen by chance. Good researchers also explain limits and look for results that other studies can repeat.

You do not need to become a scientist to use this idea. When someone says “This method changed my life,” ask what else changed at the same time. A personal story can inspire a question, but careful comparisons provide stronger answers.`,
    vocab: { promises: '承诺', naturally: '自然地', unrelated: '不相关的', repeat: '重复' },
    quiz: [
      { q: 'Why do researchers compare groups?', options: ['To better test what caused a change', 'To make results colorful', 'To avoid questions'], correct: 0, reason: 'Comparison can reduce the effect of other factors.' },
      { q: 'Why might a tiny study be uncertain?', options: ['Chance can affect results', 'Numbers never matter', 'All students are identical'], correct: 0, reason: 'Small groups can produce results that do not generalize.' }
    ]
  },

  // ── PERSONAL GROWTH ──────────────────────────────────────────────────
  {
    id: 'growth-01', category: 'growth', title: 'The Five-Minute Start',
    subtitle: 'A practical trick for beginning difficult work.',
    source: { name: 'NIH · Creating Healthy Habits', url: 'https://newsinhealth.nih.gov/2018/03/creating-healthy-habits' },
    body: `A large task can feel frightening before you begin. You imagine the hours it will take, the mistakes you could make, and the other things you might prefer to do. Sometimes the hardest part is simply starting.

One practical approach is to make the first step very small. Instead of promising to study English for one hour, promise to read for five minutes. Instead of building a whole website, open your editor and create the first page.

After five minutes, you can stop if you need to. Often, however, starting removes part of the fear. You now have a clear next action instead of a large, unclear problem. Small beginnings are especially useful when your energy is low.

This is not a magic answer for every problem. Rest, health, and realistic goals also matter. But on an ordinary day, a short start can help you move from thinking about progress to making progress.`,
    vocab: { frightening: '令人害怕的', approach: '方法', realistic: '现实可行的', progress: '进步' },
    quiz: [
      { q: 'What is the idea behind the five-minute start?', options: ['Begin with a small action', 'Finish everything immediately', 'Never take breaks'], correct: 0, reason: 'A small first step can make a task easier to begin.' },
      { q: 'Why can starting help?', options: ['It may make the next step clearer', 'It removes the need to sleep', 'It guarantees success'], correct: 0, reason: 'Action can reduce uncertainty and make progress visible.' }
    ]
  },
  {
    id: 'growth-02', category: 'growth', title: 'How to Read Without Forgetting Everything',
    subtitle: 'Use active recall instead of only looking at words.',
    source: { name: 'The Learning Scientists · Retrieval Practice', url: 'https://www.learningscientists.org/retrieval-practice' },
    body: `Have you ever finished an article and realized you could not explain it to a friend? Your eyes moved across every sentence, but very little information stayed in your memory.

One useful learning method is called retrieval practice. After reading a section, look away and try to remember its main point. Do not worry if your answer is imperfect. The effort of bringing information back can support learning.

You can also turn headings into questions. If an article is called “Why Sleep Helps Memory,” ask yourself what the answer is before checking the text again. Later, review the idea after a day or two rather than only reading it five times in one sitting.

Reading speed can be useful, but understanding matters more. For every article in this website, try to explain one idea in your own words. If you can do that clearly, you have gained something more valuable than a completed scroll.`,
    vocab: { retrieval: '检索；回忆提取', imperfect: '不完美的', effort: '努力', valuable: '有价值的' },
    quiz: [
      { q: 'What is retrieval practice?', options: ['Trying to remember without looking', 'Reading the same line forever', 'Skipping all questions'], correct: 0, reason: 'Active recall asks your brain to bring information back.' },
      { q: 'What should be more important than reading speed?', options: ['Understanding', 'A bigger font only', 'Finishing without thinking'], correct: 0, reason: 'The goal is to learn, not only to move through text.' }
    ]
  },
  {
    id: 'growth-03', category: 'growth', title: 'Why Asking Better Questions Changes Conversations',
    subtitle: 'A small communication skill with a big effect.',
    source: { name: 'Harvard Program on Negotiation · Active Listening', url: 'https://www.pon.harvard.edu/tag/active-listening/' },
    body: `A friend tells you that work has been difficult. You quickly reply, “You should change jobs.” Your advice may be well meant, but perhaps you do not yet understand the real problem.

A better first step can be to ask an open question: “Which part of work has been most difficult?” This gives the other person space to explain. Questions beginning with what, how, and why often invite more detail than questions that only need yes or no.

Good listening also includes checking your understanding. You might say, “So the main problem is the changing schedule, not the job itself?” This allows the speaker to correct you if needed.

You do not need perfect words to have a useful conversation. Curiosity, patience, and attention often matter more than giving a fast solution. Better questions can improve friendships, work meetings, and even conversations with future customers.`,
    vocab: { advice: '建议', invite: '邀请', patience: '耐心', curiosity: '好奇心' },
    quiz: [
      { q: 'What is an open question?', options: ['A question inviting a longer answer', 'A question with no words', 'A question that must be answered yes'], correct: 0, reason: 'Open questions encourage more explanation.' },
      { q: 'Why repeat your understanding to a speaker?', options: ['To check whether you understood correctly', 'To end the conversation', 'To make them agree'], correct: 0, reason: 'Checking understanding gives the other person a chance to clarify.' }
    ]
  },
  {
    id: 'growth-04', category: 'growth', title: 'Build a Learning System, Not a Perfect Plan',
    subtitle: 'What to do after the excitement of day one disappears.',
    source: { name: 'NIH · Creating Healthy Habits', url: 'https://newsinhealth.nih.gov/2018/03/creating-healthy-habits' },
    body: `At the start of a new goal, motivation may feel very strong. You buy a notebook, make a schedule, and imagine becoming excellent in only a few months. A week later, ordinary life becomes busy again.

A learning system is different from a perfect plan. A plan says what you hope will happen. A system gives you a repeatable action even when you are tired. For example, read one article after breakfast, answer two questions, and save one new word.

You can make the system easier by preparing in advance. Keep your reading website in your bookmarks. Choose a regular time. Track whether you showed up, not only whether you had an amazing session.

Missing one day does not destroy the system. You can return the next day with a smaller goal. The purpose is to make learning a normal part of your life rather than a special event that needs perfect conditions.`,
    vocab: { motivation: '动力', repeatable: '可重复的', advance: '预先', conditions: '条件' },
    quiz: [
      { q: 'What makes a system different from a perfect plan?', options: ['It uses repeatable actions', 'It needs constant excitement', 'It avoids all routines'], correct: 0, reason: 'A system gives you practical actions to repeat.' },
      { q: 'What should you do after missing one day?', options: ['Return with a manageable goal', 'Quit forever', 'Double every task'], correct: 0, reason: 'Returning is more helpful than demanding perfection.' }
    ]
  },
  {
    id: 'growth-05', category: 'growth', title: 'The Difference Between Feedback and Criticism',
    subtitle: 'How to learn from comments without losing direction.',
    source: { name: 'Harvard Business Review · Feedback Topic', url: 'https://hbr.org/topic/subject/feedback' },
    body: `You show a website to a friend. Your friend says, “I could not find the Start button.” You may feel disappointed because you spent many hours building the page. But the comment contains useful information.

Helpful feedback describes a specific experience and gives you something to improve. “The button was difficult to see on my phone” is more useful than “Your website is bad.” It tells you where to investigate.

Not all feedback deserves the same weight. One person's taste is different from a problem that many users face. Ask follow-up questions and look for repeated patterns. You can accept a helpful detail without agreeing with every opinion.

When giving feedback, focus on the work rather than attacking the person. When receiving it, try to separate your feelings from the facts. Feedback is not a final judgment of your ability; it is information that can help you make the next version better.`,
    vocab: { disappointed: '失望的', specific: '具体的', investigate: '调查', judgment: '判断' },
    quiz: [
      { q: 'Which comment gives more useful feedback?', options: ['The Start button is hard to see', 'Everything is terrible', 'You always fail'], correct: 0, reason: 'Specific observations can guide improvements.' },
      { q: 'Why look for repeated feedback?', options: ['It may show a common problem', 'It proves every opinion right', 'It removes the need to test'], correct: 0, reason: 'Repeated issues deserve more attention.' }
    ]
  },
  {
    id: 'growth-06', category: 'growth', title: 'How Curiosity Makes Ordinary Days Interesting',
    subtitle: 'Turn one small question into a deeper learning journey.',
    source: { name: 'Smithsonian · Science & Nature', url: 'https://www.smithsonianmag.com/science-nature/' },
    body: `You are standing in a supermarket and notice that fresh bread is near the entrance. Why is it placed there? You could ignore the question, or you could use it as the beginning of a small investigation.

Perhaps the smell makes the shop feel welcoming. Perhaps that area simply has space for the bakery. Without asking or collecting evidence, you cannot know the reason. Curiosity begins with noticing something and being willing to explore more than one explanation.

Try keeping a question list on your phone. Write down things you do not understand: Why do ships float? Why do prices change? Why do we remember songs? Choose one question each day and find a trustworthy answer.

Not every question needs a long research project. Five careful minutes may teach you something surprising. Over time, these small discoveries connect to each other. Learning becomes less like homework and more like a way of seeing the world.`,
    vocab: { investigation: '调查', evidence: '证据', curiosity: '好奇心', discoveries: '发现' },
    quiz: [
      { q: 'What is a good first step for curiosity?', options: ['Notice something and ask why', 'Assume one answer is always correct', 'Stop asking questions'], correct: 0, reason: 'Curiosity begins with observation and questions.' },
      { q: 'Why keep a list of questions?', options: ['To choose ideas to explore later', 'To prove you know everything', 'To avoid reading'], correct: 0, reason: 'A question list can guide future learning.' }
    ]
  }
];
