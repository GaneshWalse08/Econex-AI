import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { LoadingState } from '../components/feedback/States.jsx';
import AppLayout from '../layouts/AppLayout.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';
import NotFoundPage from '../pages/NotFound/NotFoundPage.jsx';
import PlannedPage from '../pages/Planned/PlannedPage.jsx';
import { allNavItems } from './navigation.js';
import { GuestRoute, ProtectedRoute } from './ProtectedRoute.jsx';

// Route-level code splitting: chart libraries load only with the pages that use them, and the
// form stack (zod + react-hook-form) only with the auth pages.
const LandingPage = lazy(() => import('../pages/Landing/LandingPage.jsx'));
const LoginPage = lazy(() => import('../pages/Auth/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../pages/Auth/RegisterPage.jsx'));
const DashboardPage = lazy(() => import('../pages/Dashboard/DashboardPage.jsx'));
const MarketOverviewPage = lazy(() => import('../pages/Market/MarketOverviewPage.jsx'));
const MoversPage = lazy(() => import('../pages/Market/MoversPage.jsx'));
const StockExplorerPage = lazy(() => import('../pages/Stocks/StockExplorerPage.jsx'));
const StockDetailsPage = lazy(() => import('../pages/Stocks/StockDetailsPage.jsx'));
const EsgRankingsPage = lazy(() => import('../pages/Esg/EsgRankingsPage.jsx'));
const ReliabilityPage = lazy(() => import('../pages/Esg/ReliabilityPage.jsx'));
const EsgSectorsPage = lazy(() => import('../pages/Esg/EsgSectorsPage.jsx'));
const EsgComparePage = lazy(() => import('../pages/Esg/EsgComparePage.jsx'));
const EsgMethodsPage = lazy(() => import('../pages/Esg/EsgMethodsPage.jsx'));
const EsgPredictionPage = lazy(() => import('../pages/Esg/EsgPredictionPage.jsx'));
const GreenwashingPage = lazy(() => import('../pages/Greenwashing/GreenwashingPage.jsx'));
const NewsPage = lazy(() => import('../pages/News/NewsPage.jsx'));
const NewsImpactPage = lazy(() => import('../pages/News/NewsImpactPage.jsx'));
const InvestorProfilePage = lazy(() => import('../pages/Recommendations/InvestorProfilePage.jsx'));
const RecommendationsPage = lazy(() => import('../pages/Recommendations/RecommendationsPage.jsx'));
const WatchlistPage = lazy(() => import('../pages/Watchlist/WatchlistPage.jsx'));
const OptimizerPage = lazy(() => import('../pages/Portfolios/OptimizerPage.jsx'));
const SuggestedPage = lazy(() => import('../pages/Portfolios/SuggestedPage.jsx'));
const MyPortfoliosPage = lazy(() => import('../pages/Portfolios/MyPortfoliosPage.jsx'));
const PortfolioDetailPage = lazy(() => import('../pages/Portfolios/PortfolioDetailPage.jsx'));
const AssistantPage = lazy(() => import('../pages/Assistant/AssistantPage.jsx'));
const ModelsPage = lazy(() => import('../pages/Models/ModelsPage.jsx'));
const SettingsPage = lazy(() => import('../pages/Settings/SettingsPage.jsx'));
const SystemStatusPage = lazy(() => import('../pages/Settings/SystemStatusPage.jsx'));

const implemented = {
  '/dashboard': DashboardPage,
  '/market': MarketOverviewPage,
  '/market/movers': MoversPage,
  '/stocks': StockExplorerPage,
  '/esg': EsgRankingsPage,
  '/esg/reliability': ReliabilityPage,
  '/esg/sectors': EsgSectorsPage,
  '/esg/compare': EsgComparePage,
  '/esg/methods': EsgMethodsPage,
  '/esg/prediction': EsgPredictionPage,
  '/greenwashing': GreenwashingPage,
  '/news': NewsPage,
  '/news/impact': NewsImpactPage,
  '/onboarding': InvestorProfilePage,
  '/recommendations': RecommendationsPage,
  '/portfolios/new': OptimizerPage,
  '/portfolios/suggested': SuggestedPage,
  '/portfolios': MyPortfoliosPage,
  '/watchlist': WatchlistPage,
  '/assistant': AssistantPage,
  '/models': ModelsPage,
  '/settings': SettingsPage,
  '/system': SystemStatusPage,
};

const page = (Component) => (
  <Suspense fallback={<LoadingState />}>
    <Component />
  </Suspense>
);

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={page(LandingPage)} />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={page(LoginPage)} />
          <Route path="/register" element={page(RegisterPage)} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          {allNavItems.map((item) => {
            const Page = implemented[item.path];
            return <Route key={item.path} path={item.path} element={Page ? page(Page) : <PlannedPage item={item} />} />;
          })}
          <Route path="/stocks/:symbol" element={page(StockDetailsPage)} />
          <Route path="/portfolios/:id" element={page(PortfolioDetailPage)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
