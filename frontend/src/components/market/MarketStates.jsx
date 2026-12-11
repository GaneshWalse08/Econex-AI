import { EmptyState, ErrorState, LoadingState } from '../feedback/States.jsx';

/** Standard loading / not-ready / error handling for market resources. */
export default function MarketStates({ loading, error, reload, children }) {
  if (loading) return <LoadingState label="Loading market data…" />;
  if (error?.code === 'DATA_NOT_READY') {
    return (
      <EmptyState
        title="Market data has not been ingested yet"
        description="An admin needs to run the market data pipeline (see the Phase 2 report). No placeholder numbers are shown."
      />
    );
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  return children;
}
