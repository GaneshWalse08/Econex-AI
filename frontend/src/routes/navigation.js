import {
  Activity, Bot, Briefcase, BrainCircuit, Columns3, Eye, Gauge, LayoutDashboard, Leaf, Lightbulb, Newspaper,
  Search, Settings, ShieldCheck, Sigma, Sparkles, Target, TrendingUp, TriangleAlert, WandSparkles, Zap,
  ChartNoAxesCombined, PieChart,
} from 'lucide-react';

/**
 * Highest phase whose pages are built and wired to real APIs; nav items from later phases show a
 * "P#" tag. Phases follow the frozen 10-module plan (2026-12-13):
 *   1 foundation · 2 market + stock intelligence (M1, M2) · 3 ESG intelligence (M3)
 *   4 ESG prediction + greenwashing (M4, M5) · 5 news sentiment + impact (M6, M7)
 *   6 recommendations (M8) · 7 portfolio optimizer (M9) · 8 RAG assistant (M10)
 *   9 basic MLOps + testing · 10 deployment + documentation
 */
export const CURRENT_PHASE = 10;

/**
 * Single source of truth for the sidebar AND the router. `phase` = the roadmap phase that
 * delivers the page; `module` = which of the 10 modules it belongs to. Pages from future phases
 * render an honest "Planned" screen, never fake data.
 */
export const navGroups = [
  {
    label: 'Market · Module 1',
    items: [
      { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, phase: 1, module: 'M1' },
      { path: '/market', label: 'Market Overview', icon: Activity, phase: 2, module: 'M1' },
      { path: '/market/movers', label: 'Gainers & Losers', icon: TrendingUp, phase: 2, module: 'M1' },
      { path: '/watchlist', label: 'My Watchlist', icon: Eye, phase: 2, module: 'M1' },
    ],
  },
  {
    label: 'Stocks · Module 2',
    items: [{ path: '/stocks', label: 'Stock Explorer', icon: Search, phase: 2, module: 'M2' }],
  },
  {
    label: 'ESG · Modules 3–5',
    items: [
      { path: '/esg', label: 'ESG Rankings', icon: Leaf, phase: 3, module: 'M3' },
      { path: '/esg/sectors', label: 'ESG by Sector', icon: PieChart, phase: 3, module: 'M3' },
      { path: '/esg/reliability', label: 'Data Reliability', icon: ShieldCheck, phase: 3, module: 'M3' },
      { path: '/esg/prediction', label: 'ESG Prediction', icon: ChartNoAxesCombined, phase: 4, module: 'M4' },
      { path: '/greenwashing', label: 'Greenwashing Analyzer', icon: TriangleAlert, phase: 4, module: 'M5' },
    ],
  },
  {
    label: 'News · Modules 6–7',
    items: [
      { path: '/news', label: 'News', icon: Newspaper, phase: 5, module: 'M6' },
      { path: '/news/impact', label: 'News Impact', icon: Zap, phase: 5, module: 'M7' },
    ],
  },
  {
    label: 'Invest · Modules 8–9',
    items: [
      { path: '/onboarding', label: 'Investor Profile', icon: Target, phase: 6, module: 'M8' },
      { path: '/recommendations', label: 'Recommendations', icon: Sparkles, phase: 6, module: 'M8' },
      { path: '/portfolios/new', label: 'Portfolio Optimizer', icon: WandSparkles, phase: 7, module: 'M9' },
      { path: '/portfolios/suggested', label: 'Suggested Portfolios', icon: Lightbulb, phase: 7, module: 'M9' },
      { path: '/portfolios', label: 'My Portfolios', icon: Briefcase, phase: 7, module: 'M9' },
    ],
  },
  {
    label: 'Assistant · Module 10',
    items: [{ path: '/assistant', label: 'AI Research Assistant', icon: Bot, phase: 8, module: 'M10' }],
  },
  {
    label: 'Account & system',
    items: [
      { path: '/models', label: 'Model Evaluation', icon: BrainCircuit, phase: 9, module: 'MLOps' },
      { path: '/settings', label: 'Settings', icon: Settings, phase: 1, module: 'Account' },
      { path: '/system', label: 'System Status', icon: Gauge, phase: 1, module: 'Ops' },
    ],
  },
  {
    // Secondary ESG tools: useful for checking the score, not main features, so they sit last.
    label: 'More ESG tools',
    items: [
      { path: '/esg/compare', label: 'Compare Companies', icon: Columns3, phase: 3, module: 'M3' },
      { path: '/esg/methods', label: 'Scoring Methods', icon: Sigma, phase: 3, module: 'M3' },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);

