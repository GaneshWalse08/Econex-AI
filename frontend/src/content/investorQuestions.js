/** Questions and answers of the Investor Profile page. Values match backend/src/models/InvestorProfile.js. */
export const QUESTION_GROUPS = [
  {
    title: 'Your goal', explain: 'profileGoal',
    questions: [
      { key: 'goal', label: 'What do you want most from shares?', options: [
        ['growth', 'Growth', 'Let the money grow over many years'],
        ['income', 'Regular income', 'Companies that pay dividends'],
        ['preserve', 'Protect my money', 'Steadier, larger companies'],
        ['balanced', 'A bit of everything', 'A mix of the above'],
      ] },
    ],
  },
  {
    title: 'How much risk you can take', explain: 'profileCapacity',
    questions: [
      { key: 'horizon', label: 'When will you need this money?', options: [['under3', 'Within 3 years'], ['3to5', '3 to 5 years'], ['5to10', '5 to 10 years'], ['over10', 'After 10 years']] },
      { key: 'emergencyFund', label: 'Do you have savings for emergencies (about 6 months of expenses)?', options: [['none', 'No'], ['partly', 'Partly'], ['full', 'Yes']] },
      { key: 'incomeStability', label: 'How steady is your income?', options: [['uncertain', 'Uncertain'], ['variable', 'It goes up and down'], ['stable', 'Steady']] },
      { key: 'savingsShare', label: 'How much of your savings would this be?', options: [['most', 'Most of it'], ['half', 'About half'], ['small', 'A small part']] },
    ],
  },
  {
    title: 'How much risk you want', explain: 'profileWillingness',
    questions: [
      { key: 'dropReaction', label: 'Your ₹10,000 becomes ₹8,000 in a month. What do you do?', options: [['sellAll', 'Sell everything'], ['sellSome', 'Sell some'], ['wait', 'Wait'], ['buyMore', 'Buy more']] },
      { key: 'lossTolerance', label: 'What is the biggest temporary fall you could live with?', options: [['10', '10%', '₹10,000 → ₹9,000'], ['20', '20%', '₹10,000 → ₹8,000'], ['35', '35%', '₹10,000 → ₹6,500'], ['50', '50%', '₹10,000 → ₹5,000']] },
      { key: 'experience', label: 'Have you invested in shares before?', options: [['none', 'Never'], ['some', 'A little'], ['experienced', 'For several years']] },
    ],
  },
  {
    title: 'What you care about', explain: 'profileEsg',
    questions: [
      { key: 'esgImportance', label: 'How important is a good ESG score to you?', term: 'esg', options: [['low', 'A little'], ['medium', 'Quite important'], ['high', 'Very important']] },
      { key: 'esgFocus', label: 'Which part matters most?', options: [['balanced', 'All equally'], ['environment', 'Environment'], ['social', 'People'], ['governance', 'How it is run']] },
      { key: 'minEsg', label: 'Only show companies with at least…', options: [['none', 'No minimum'], ['average', 'ESG score 50', 'About average'], ['strong', 'ESG score 60', 'Strong: few companies']] },
    ],
  },
];

export const QUESTIONS = Object.fromEntries(QUESTION_GROUPS.flatMap((g) => g.questions.map((q) => [q.key, q])));
export const answerLabel = (key, value) => QUESTIONS[key]?.options.find(([v]) => v === value)?.[1] ?? '—';
export const EMPTY_PROFILE = { ...Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, null])), amount: null, preferredSectors: [], avoidedSectors: [] };
