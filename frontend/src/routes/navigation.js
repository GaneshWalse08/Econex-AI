import {
  Activity, Bot, Briefcase, ChartLine, FlaskConical, Gauge, Landmark, LayoutDashboard, Leaf, Newspaper,
  PiggyBank, Scale, Search, Settings, ShieldCheck, Shuffle, Sparkles, Target, TrendingUp, TriangleAlert,
  WandSparkles, Layers, BrainCircuit,
} from 'lucide-react';

/**
 * Highest phase whose pages are built and wired to real APIs; nav items from later phases show a
 * "P#" tag. (Phase 3's ESG pages are built but show honest empty states until BRSR reports are
 * loaded; see docs/phase-reports/PHASE-3-esg-intelligence.md.)
 */
export const CURRENT_PHASE = 3;

/**
 * Single source of truth for the sidebar AND the router. `phase` = the roadmap phase that
 * delivers the page. Pages from future phases render an honest "Planned" screen — never fake data.
 */
export const navGroups = [
  {
    label: 'Overview',
    items: [
      { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, phase: 1, module: 'M1' },
      { path: '/market', label: 'Market Overview', icon: Activity, phase: 2, module: 'M1' },
      { path: '/market/movers', label: 'Gainers & Losers', icon: TrendingUp, phase: 2, module: 'M1' },
    ],
  },
  {
    label: 'Stocks',
    items: [{ path: '/stocks', label: 'Stock Explorer', icon: Search, phase: 2, module: 'M2' }],
  },
  {
    label: 'Sustainability',
    items: [
      { path: '/esg', label: 'ESG Rankings', icon: Leaf, phase: 3, module: 'M3' },
      { path: '/esg/reliability', label: 'Data Reliability', icon: ShieldCheck, phase: 3, module: 'M20' },
      { path: '/greenwashing', label: 'Greenwashing Analyzer', icon: TriangleAlert, phase: 4, module: 'M5' },
      { path: '/esg/controversies', label: 'Controversies', icon: Layers, phase: 4, module: 'M21' },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { path: '/news', label: 'News Intelligence', icon: Newspaper, phase: 4, module: 'M6/M7' },
      { path: '/macro', label: 'Macro Events', icon: Landmark, phase: 8, module: 'M8' },
      { path: '/forecasting', label: 'Forecasting', icon: ChartLine, phase: 5, module: 'M17/M18' },
      { path: '/models', label: 'Model Performance', icon: BrainCircuit, phase: 5, module: 'MLOps' },
    ],
  },
  {
    label: 'Invest',
    items: [
      { path: '/recommendations', label: 'Recommendations', icon: Sparkles, phase: 6, module: 'M10/M11' },
      { path: '/portfolios/new', label: 'Portfolio Maker', icon: WandSparkles, phase: 7, module: 'M12' },
      { path: '/portfolios', label: 'My Portfolios', icon: Briefcase, phase: 7, module: 'M13/M14' },
      { path: '/optimizer', label: 'Optimizer & Trade-offs', icon: Scale, phase: 7, module: 'M15/M22' },
      { path: '/rebalancing', label: 'Predictive Rebalancing', icon: Shuffle, phase: 7, module: 'M16' },
      { path: '/simulator', label: 'What-if Simulator', icon: FlaskConical, phase: 7, module: 'M23' },
    ],
  },
  {
    label: 'Planning',
    items: [
      { path: '/retirement', label: 'Retirement Planner', icon: PiggyBank, phase: 8, module: 'M19' },
      { path: '/onboarding', label: 'Investor Profile', icon: Target, phase: 6, module: 'M9' },
    ],
  },
  {
    label: 'Assistant',
    items: [{ path: '/assistant', label: 'AI Research Assistant', icon: Bot, phase: 8, module: 'M25' }],
  },
  {
    label: 'Account',
    items: [
      { path: '/settings', label: 'Settings', icon: Settings, phase: 1, module: 'Account' },
      { path: '/system', label: 'System Status', icon: Gauge, phase: 1, module: 'Ops' },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);
