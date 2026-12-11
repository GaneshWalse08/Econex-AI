import { MarketSnapshot } from '../models/market.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

export const PROVIDER_LABEL = 'Yahoo Finance (unofficial, delayed; research use)';
const SNAPSHOT_TTL_SEC = 60;

/** Latest market snapshot written by the ingestion pipeline (one per quotes/EOD run). */
async function latestSnapshot() {
  const snap = await getOrSet('market:snapshot:latest', SNAPSHOT_TTL_SEC, async () => {
    const doc = await MarketSnapshot.findOne({}, { _id: 0, createdAt: 0 }).sort({ fetchedAt: -1 }).lean();
    return doc ?? null;
  });
  if (!snap) {
    throw new ApiError(503, 'DATA_NOT_READY', 'No market snapshot yet. Run the market ingestion job first.');
  }
  return snap;
}

export const snapshotMeta = (snap) => ({
  source: PROVIDER_LABEL,
  asOf: snap.asOf,
  fetchedAt: snap.fetchedAt,
  freshness: snap.freshness,
  sessionDate: snap.sessionDate,
  scope: `ECONEX universe (${snap.quotedCount}/${snap.universeSize} stocks quoted)`,
});

export async function getOverview() {
  const snap = await latestSnapshot();
  const { indices, breadth, gainers, losers, mostActiveByVolume, sectorPerformance, volatility } = snap;
  return {
    data: {
      indices,
      breadth,
      volatility,
      gainers: gainers.slice(0, 5),
      losers: losers.slice(0, 5),
      mostActive: mostActiveByVolume.slice(0, 5),
      sectors: sectorPerformance,
      missingSymbols: snap.missingSymbols ?? [],
    },
    meta: snapshotMeta(snap),
  };
}

export async function getSlice(field, limit = 10) {
  const snap = await latestSnapshot();
  const value = snap[field];
  return { data: Array.isArray(value) ? value.slice(0, limit) : value, meta: snapshotMeta(snap) };
}

export async function getIndices() {
  const snap = await latestSnapshot();
  return { data: snap.indices, meta: snapshotMeta(snap) };
}

export async function getActive() {
  const snap = await latestSnapshot();
  return { data: { byVolume: snap.mostActiveByVolume, byValue: snap.mostActiveByValue }, meta: snapshotMeta(snap) };
}
