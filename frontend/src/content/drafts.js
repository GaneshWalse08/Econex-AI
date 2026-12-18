import { Banknote, Building2, Gem, HeartPulse, Landmark, Laptop, Leaf, PiggyBank, Rocket, Scale, ShieldCheck, ShoppingBasket, SlidersHorizontal, Sprout, Tag, TrendingUp, UserRound, Users, Wind, Zap } from 'lucide-react';

/**
 * Names and plain words for the ready-made portfolios. The companies and the split come from ml-service/src/portfolio/drafts.py.
 * A name says how the companies were chosen, never what they will earn.
 */
export const GROUPS = [['all', 'All'], ['green', 'Greener'], ['money', 'Aiming for return'], ['safe', 'Safer'], ['sector', 'One business type']];

export const DRAFTS = {
  greenest: { group: 'green', icon: Leaf, title: 'Greenest', plain: 'Companies with the best ESG scores: good to nature and people, and well run.' },
  planet: { group: 'green', icon: Sprout, title: 'Planet first', plain: 'Companies that do best on energy, water, waste and pollution.' },
  people: { group: 'green', icon: Users, title: 'People first', plain: 'Companies that do best on worker safety, fair treatment and customers.' },
  well_run: { group: 'green', icon: Landmark, title: 'Well run', plain: 'Companies with the best scores for honest and careful management.' },
  green_strong: { group: 'green', icon: Gem, title: 'Green and strong', plain: 'Good ESG scores and healthy finances, both together.' },
  past_winners: { group: 'money', icon: TrendingUp, title: 'Past winners', plain: 'Shares that rose the most in the last 3 years.', careful: 'Shares that rose a lot can also fall a lot. In our 2018–2026 test, following past winners was not clearly better than an equal split.' },
  growing: { group: 'money', icon: Rocket, title: 'Fast growing', plain: 'Companies whose sales and profit grew the fastest last year.', careful: 'Fast-growing companies are often expensive. If growth slows, the price can drop quickly.' },
  dividends: { group: 'money', icon: Banknote, title: 'Regular income', plain: 'Companies that pay out the most cash (dividends) for their price.', careful: 'A company can cut or stop its dividend at any time, and some pay an extra one only once.' },
  low_price: { group: 'money', icon: Tag, title: 'Low price', plain: 'Shares that are cheap compared with the profit the company makes.', careful: 'A share can be cheap for a reason: people may expect lower profits.' },
  calm: { group: 'safe', icon: Wind, title: 'Calm ride', plain: 'Shares that moved up and down the least. For people who dislike big falls.' },
  strong: { group: 'safe', icon: ShieldCheck, title: 'Strong finances', plain: 'Companies with the best financial health scores: good profits and manageable debt.' },
  giants: { group: 'safe', icon: Building2, title: 'India’s biggest', plain: 'The largest companies in our list. Well known, and easy to buy and sell.' },
  overall: { group: 'safe', icon: Scale, title: 'A bit of everything', plain: 'Up to 2 companies from each business type, so you do not depend on one.' },
  banks: { group: 'sector', icon: PiggyBank, title: 'Banks and finance', plain: 'Banks, lenders and insurance companies.' },
  technology: { group: 'sector', icon: Laptop, title: 'Technology', plain: 'IT services and telecom companies.' },
  health: { group: 'sector', icon: HeartPulse, title: 'Health', plain: 'Medicine makers and hospitals.' },
  energy: { group: 'sector', icon: Zap, title: 'Energy and power', plain: 'Electricity, oil, gas and renewable energy.' },
  everyday: { group: 'sector', icon: ShoppingBasket, title: 'Everyday life', plain: 'Food, household goods, travel and shopping brands.' },
};
export const ONE_TYPE = 'All its companies are in similar businesses, so they often fall together. Do not put all your money here.';

/** Two that need something from the user first, so they have no ready split. */
export const PERSONAL = {
  for_you: { icon: UserRound, title: 'Made for you', plain: 'Chosen from your Investor Profile: your goal, your comfort with risk and what you care about.' },
  sector: { icon: SlidersHorizontal, title: 'Choose business types', plain: 'You pick the business types, ECONEX picks the companies in them.' },
};

/** Ups and downs in one word, against the NIFTY 50 over the same 12 months. */
export function riskWord(volatility, market) {
  if (!(volatility > 0) || !(market > 0)) return null;
  const r = volatility / market;
  if (r < 0.95) return { word: 'Low', cls: 'text-gain' };
  return r <= 1.1 ? { word: 'Medium', cls: 'text-amber-300' } : { word: 'High', cls: 'text-loss' };
}
