"""Evidence retrieval over a company's own BRSR text: BM25 vs Sentence-Transformers vs hybrid.

Benchmark (built from the filings themselves, no manual labelling):
  * a BRSR question (XBRL text element) defines a topic, e.g. "details of projects to reduce GHG";
  * for every company that answered it, two queries are asked against ALL of that company's
    passages: a plain-language paraphrase (few shared words) and a keyword-style query;
  * relevant = the passages that answer that BRSR question.
Metrics: hit@1, hit@5 (a relevant passage in the top 5), MRR@10, nDCG@10. The same passage pool,
queries and relevance labels are used for every retriever. Relevance by question under-counts
(other sections can also be relevant), which lowers all retrievers equally.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict

import numpy as np

ST_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
_TOKEN = re.compile(r"[a-z0-9]+")
STOP = set("a an the and or of to in on for by with at from as is are was were be been this that these those its it "
           "their our we us your you they them has have had do does did what which who how any all such into "
           "other than about over under per also not no can may will would should shall entity company".split())

TOPICS = {
    "ghg_projects": (["DetailsOfProjectRelatedToReducingGreenHouseGasEmissionExplanatoryTextBlock"],
                     "What is the business doing to cut the pollution that warms the planet?",
                     "projects to reduce greenhouse gas emissions"),
    "waste": (["DetailsOfWasteManagementPracticesAdoptedInYourEstablishmentsAndTheStrategyAdoptedByCompanyToReduceUsageOfHazardousAndToxicChemicalsExplanatoryTextBlock"],
              "How does the firm deal with the rubbish and dangerous chemicals it produces?",
              "waste management practices hazardous toxic chemicals"),
    "targets": (["SpecificCommitmentsGoalsAndTargetsSetByTheEntityWithDefinedTimelinesExplanatoryTextBlock"],
                "Which promises with deadlines has the business made about its future impact?",
                "sustainability commitments goals targets timelines"),
    "target_performance": (["PerformanceOfTheEntityAgainstTheSpecificCommitmentsGoalsAndTargetsAlongWithReasonsInCaseTheSameAreNotMetExplanatoryTextBlock"],
                           "Did they actually deliver on the promises they made, and if not why?",
                           "performance against goals and targets"),
    "workplace_safety": (["DescribeTheMeasuresTakenByTheEntityToEnsureASafeAndHealthyWorkPlaceExplanatoryTextBlock",
                          "DetailsOfOccupationalHealthAndSafetyManagementSystemExplanatoryTextBlock"],
                         "How are staff protected from getting hurt or sick on the job?",
                         "occupational health and safety measures workplace"),
    "hazard_identification": (["DesclosureOfTheProcessesUsedToIdentifyWorkRelatedHazardsAndAssessRisksOnARoutineAndNonRoutineBasisByTheEntityExplanatoryTextBlock"],
                              "How do they spot dangers at work before accidents happen?",
                              "process to identify work-related hazards and assess risks"),
    "anti_corruption": (["AntiCorruptionOrAntiBriberyPolicyExplanatoryTextBlock"],
                        "Are there rules stopping people from taking or paying bribes?",
                        "anti-corruption anti-bribery policy"),
    "consumer_complaints": (["DescribeTheMechanismsInPlaceToReceiveAndRespondToConsumerComplaintsAndFeedbackExplanatoryTextBlock"],
                            "If a buyer is unhappy, how can they tell the business and get it fixed?",
                            "consumer complaints and feedback mechanism"),
    "community_grievances": (["DescribeTheMechanismsToReceiveAndRedressGrievancesOfTheCommunityExplanatoryTextBlock"],
                             "How can people living near its sites raise problems with the business?",
                             "community grievance redressal mechanism"),
    "human_rights_grievances": (["DescribeTheInternalMechanismsInPlaceToRedressGrievancesRelatedToHumanRightsIssuesExplanatoryTextBlock"],
                                "What happens when someone says their basic rights were violated?",
                                "grievances related to human rights issues"),
    "director_statement": (["StatementByDirectorResponsibleForTheBusinessResponsibilityReportHighlightingESGRelatedChallengesTargetsAndAchievementsExplanatoryTextBlock"],
                           "What does the senior leader say were this year's biggest challenges and wins?",
                           "director statement ESG challenges targets achievements"),
    "sustainability_committee": (["DetailsOfSpecifiedCommitteeOfTheBoardOrDirectorResponsibleForDecisionMakingOnSustainabilityRelatedIssuesExplanatoryTextBlock"],
                                 "Who at the top is in charge of decisions on its social and environmental impact?",
                                 "board committee responsible for sustainability"),
    "plastic_reclaim": (["DescribeTheProcessesInPlaceToSafelyReclaimYourProductsForReusingRecyclingAndDisposingAtTheEndOfLifeForPlasticsIncludingPackagingExplanatoryTextBlock"],
                        "What happens to the packaging after customers throw it away?",
                        "reclaim plastic packaging recycling end of life"),
    "ewaste_reclaim": (["DescribeTheProcessesInPlaceToSafelyReclaimYourProductsForReusingRecyclingAndDisposingAtTheEndOfLifeForEWasteExplanatoryTextBlock"],
                       "How are old electronic devices collected and disposed of?",
                       "e-waste reclaim recycling disposal"),
    "zero_liquid_discharge": (["DetailsOfCoverageAndImplementationIfForZeroLiquidDischargeExplanatoryTextBlock"],
                              "Does dirty water from its plants get released or fully reused?",
                              "zero liquid discharge implementation"),
    "conflict_of_interest": (["DetailsOfTheEntityHaveProcessesInPlaceToAvoidOrManageConflictOfInterestsInvolvingMembersOfTheBoardExplanatoryTextBlock"],
                             "How do they stop board members from favouring their own private interests?",
                             "conflict of interest board members"),
    "stakeholder_identification": (["DescribeTheProcessesForIdentifyingKeyStakeholderGroupsOfTheEntityExplanatoryTextBlock"],
                                   "How does the business decide whose views matter most to it?",
                                   "process for identifying key stakeholder groups"),
    "value_chain_impact": (["DiscloseAnySignificantAdverseImpactToTheEnvironmentArisingFromTheValueChainOfTheEntityWhatMitigationOrAdaptationMeasuresHaveBeenTakenByTheEntityInThisRegardExplanatoryTextBlock"],
                           "Do its suppliers harm nature, and what is being done about it?",
                           "adverse environmental impact value chain mitigation"),
    "vulnerable_groups": (["DetailsOfInstancesOfEngagementWithAndActionsTakenToAddressTheConcernsOfVulnerableMarginalizedStakeholderGroupsExplanatoryTextBlock"],
                          "How does it help poor or excluded people affected by its work?",
                          "vulnerable marginalized stakeholder groups engagement"),
    "biodiversity": (["DetailsOfSignificantDirectAndIndirectImpactOfTheEntityOnBiodiversityInSuchAreasAlongWithPreventionAndRemediationActivitiesExplanatoryTextBlock"],
                     "Is it damaging forests, animals or protected land, and how is that repaired?",
                     "impact on biodiversity prevention remediation"),
}
STYLES = ("plain", "keyword")


def tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN.findall(text.lower()) if t not in STOP and len(t) > 1]


class BM25Index:
    def __init__(self, texts: list[str]):
        from rank_bm25 import BM25Okapi
        self.bm25 = BM25Okapi([tokenize(t) or ["_"] for t in texts])

    def scores(self, query: str) -> np.ndarray:
        return np.asarray(self.bm25.get_scores(tokenize(query)), dtype=float)


_ST = None


def st_model():
    global _ST
    if _ST is None:
        from sentence_transformers import SentenceTransformer
        _ST = SentenceTransformer(ST_MODEL, device="cpu")
    return _ST


def embed(texts: list[str], batch: int = 64) -> np.ndarray:
    return st_model().encode(texts, batch_size=batch, normalize_embeddings=True, show_progress_bar=False,
                             convert_to_numpy=True)


def rrf(rank_lists: list[np.ndarray], k: int = 60) -> np.ndarray:
    """Reciprocal-rank fusion: score = Σ 1/(k + rank)."""
    n = len(rank_lists[0])
    s = np.zeros(n)
    for order in rank_lists:
        ranks = np.empty(n)
        ranks[order] = np.arange(1, n + 1)
        s += 1.0 / (k + ranks)
    return s


def rank_all(query: str, q_emb: np.ndarray | None, bm25: BM25Index, emb: np.ndarray) -> dict[str, np.ndarray]:
    """Ranked passage indices (best first) for each retriever."""
    b = np.argsort(-bm25.scores(query), kind="stable")
    d = np.argsort(-(emb @ q_emb), kind="stable") if q_emb is not None else None
    out = {"bm25": b}
    if d is not None:
        out["sentence_transformer"] = d
        out["hybrid"] = np.argsort(-rrf([b, d]), kind="stable")
    return out


def score_ranking(order: np.ndarray, relevant: set[int], k: int = 10) -> dict:
    top = list(order[:k])
    hits = [1 if i in relevant else 0 for i in top]
    first = next((r for r, h in enumerate(hits, 1) if h), None)
    dcg = sum(h / math.log2(r + 1) for r, h in enumerate(hits, 1))
    idcg = sum(1 / math.log2(r + 1) for r in range(1, min(len(relevant), k) + 1))
    return {"hit1": float(hits[0] == 1) if hits else 0.0, "hit5": float(any(hits[:5])),
            "mrr10": 1.0 / first if first else 0.0, "ndcg10": dcg / idcg if idcg else 0.0}


def benchmark(rows: list[dict], embeddings: np.ndarray | None) -> dict:
    """rows: corpus passages (with element); embeddings aligned with rows (or None = BM25 only)."""
    by_company = defaultdict(list)
    for i, r in enumerate(rows):
        by_company[r["symbol"]].append(i)
    q_texts = {(t, s): spec[1 if s == "plain" else 2] for t, spec in TOPICS.items() for s in STYLES}
    q_emb = dict(zip(q_texts, embed(list(q_texts.values())))) if embeddings is not None else {}
    per = defaultdict(lambda: defaultdict(list))  # retriever -> style -> list of metric dicts
    by_topic = defaultdict(lambda: defaultdict(list))
    n_queries = 0
    for sym, idx in by_company.items():
        texts = [rows[i]["text"] for i in idx]
        bm25 = BM25Index(texts)
        emb = embeddings[idx] if embeddings is not None else None
        for topic, (elements, _, _) in TOPICS.items():
            relevant = {j for j, i in enumerate(idx) if rows[i]["element"] in elements}
            if not relevant or len(relevant) == len(idx):
                continue
            for style in STYLES:
                n_queries += 1
                orders = rank_all(q_texts[(topic, style)], q_emb.get((topic, style)), bm25, emb)
                for name, order in orders.items():
                    m = score_ranking(order, relevant)
                    per[name][style].append(m)
                    by_topic[name][topic].append(m)

    def mean(ms: list[dict]) -> dict:
        return {k: float(np.mean([m[k] for m in ms])) for k in ms[0]} if ms else {}

    result = {"queries": n_queries, "companies": len(by_company), "passages": len(rows), "retrievers": {}}
    for name, styles in per.items():
        allm = [m for s in styles.values() for m in s]
        result["retrievers"][name] = {"all": mean(allm), **{s: mean(v) for s, v in styles.items()},
                                      "byTopic": {t: mean(v)["ndcg10"] for t, v in by_topic[name].items()}}
    result["perQuery"] = {name: [m["ndcg10"] for s in STYLES for m in per[name][s]] for name in per}
    return result


def paired_test(a: list[float], b: list[float]) -> float | None:
    """Wilcoxon signed-rank p-value (two-sided) on per-query nDCG@10."""
    from scipy.stats import wilcoxon
    x, y = np.asarray(a), np.asarray(b)
    if len(x) != len(y) or not np.any(x != y):
        return None
    return float(wilcoxon(x, y).pvalue)
