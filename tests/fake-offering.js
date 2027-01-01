// Made-up words for Your Offering Unfolds (offering.js), for the tests and the demo: eight short steps in four stages.
// The real steps, guides and reading sheet live in the Sovran cloud only (cloud/offering.sql), never in this repository.

const stages = [
  { title: 'Find it', count: 3, target: 'January 17', mission: 'Your mission, should you choose to accept it: By January 17, to know who it is for.' },
  { title: 'Shape it', count: 2, target: 'January 31', mission: 'Your mission, should you choose to accept it: By January 31, to have given it a form.' },
  { title: 'Build it', count: 2, target: 'February 14', mission: 'Your mission, should you choose to accept it: By February 14, to have made the first version.' },
  { title: 'Invite', count: 1, target: 'February 14', mission: 'Your mission, should you choose to accept it: By February 14, to have asked the first person.' },
];

export const madeUpPage = {
  mission: 'Your mission, should you choose to accept it: By the spring, to have made one thing of your own.',
  serve: 'Let what you love become a way of giving.',
  note: 'Daniel can see each choice you save, your chart readings and what you write to him here. He can’t see your notes, your talks with Sovran Advisor or your journal.',
  sees: { can: ['Each choice you save', 'The messages you write to him here'], cannot: ['Your own notes', 'Your journal'], off: 'If you’d rather he didn’t see your choices, tell him.' },
  stages,
  card: [['Who it’s for', [3]], ['How we do it', [4]]],
  name_step: 5,
  begin_steps: [1, 2],
  closing_call: { day: '2099-02-16', words: 'There is one more call. You can read your invitation aloud there.' },
  shared: 'Ask one question at a time.',
  sheet: 'Write what these readings say about the step, in everyday words.',
  check: 'Compare each line with what it was written from.',
  never: ['gates?', 'planets?', { exact: 'Mars' }],
};

export const madeUpSteps = [
  { n: 1, name: 'What is enough', touches: [3, 4], ask: 'What would be enough?', job: 'Help them name an amount or a feeling.',
    start: [{ id: 'money', question: 'Do you want to be paid for it?', tap: [['y', 'Yes'], ['n', 'No'], ['u', 'Not sure yet']] },
      { id: 'does', question: 'What do you do now?', hint: 'Nothing yet is a fine place to start.' }, { id: 'time', question: 'How much time do you have?', tap: [['a', 'An hour'], ['b', 'A day']] }],
    teach: ['Enough is a number you can stand on.', 'It keeps you steady when a bigger number calls.', 'You can change it later.'], teach_titles: [['Why', 1], ['Good to know', 2]],
    money: { n: { name: 'What it gives you', ask: 'What would it give you?', teach: ['Not everything is for money.'] } },
    opening: 'What would make this worth doing?', guide: { aim: 'One clear line.', questions: ['What would be enough?', 'Why that?'], good: 'It can be checked.', stuck: 'Ask about last month.' } },
  { n: 2, name: 'Start simple', touches: [], ask: 'Can you start small?', agree: 'I will start small, and make it better as I go.', no_charts: true, teach: ['A small start is a real start.'], turn: { where: 'You said what is enough (1).', do: ['Ask what in you wants it big.', 'Tick the box for __this one time__.'], note: 'You can change it.', stop: 'A voice may say it is too small.' }, opening: 'What is the smallest version?', guide: {} },
  { n: 3, name: 'Who it’s for', touches: [4, 5], ask: 'Who is it for?', teach: ['Think of one person.', 'Say what their days are like.'], pick: ['Neighbours', 'Parents'], saved: 'That’s your person.', opening: 'Who comes to mind?', guide: { aim: 'One person.' } },
  { n: 4, name: 'How we do it', touches: [5], ask: 'How will you do it together?', pick: ['One to one', 'In a circle', 'By letter'], pick_two: true, pick_notes: { 'One to one': 'a walk, a call', 'By letter': 'paper, a stamp', 'In a circle': 'four chairs, a pot of tea' }, teach: ['One to one, or a few at a time.'], opening: 'How do you like to be with people?', guide: {} },
  { n: 5, name: 'Its name', touches: [], ask: 'What is it called?', teach: ['A name people can say.'], no_charts: true,
    table: { title: 'Then and later', help: 'A few words are enough.', columns: ['Then', 'Later'], rows: ['Said', 'Sung'], notes: 'Notes' }, opening: 'What do you call it now?', guide: {} },
  { n: 6, name: 'The first version', touches: [7], ask: 'What is in the first version?', teach: ['Less than you think.'], bring: { step: 5, row: 1, column: 1, title: 'From before', words: 'This is what you wrote:' }, opening: 'What must be in it?', guide: {} },
  { n: 7, name: 'Try it with someone', touches: [], ask: 'Who will try it first?', teach: ['Someone kind.'], opening: 'Who would say yes?', guide: {} },
  { n: 8, name: 'The first invitation', touches: [], ask: 'What will you say?', teach: ['One line, then a question.'], opening: 'How would you say it to a friend?', guide: {} },
];

// The Library's own answer for a step: { parts: [{ question, text }] }; nothing for steps not named here.
export const madeUpReadings = {
  1: [{ question: 'How does money reach me?', text: 'Made up: comes in steadily when the work is shared.' }, { question: 'How do I work?', text: 'Made up: likes to finish things.' }],
  3: [{ question: 'Who do I speak to best?', text: 'Made up: speaks best to one person.' }, { question: 'Who comes to me?', text: 'Made up: people who are in between two things.' }],
};
