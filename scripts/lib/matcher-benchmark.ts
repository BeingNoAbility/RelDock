import { matchReleaseAssets } from '@reldock/matcher';
import {
  REAL_RELEASE_CASES,
  type BenchmarkSummary,
  type ReleaseTestCase,
} from '../../packages/matcher/test/fixtures/real-releases.js';

function evaluateCase(testCase: ReleaseTestCase): BenchmarkSummary['perApp'][number] {
  const result = matchReleaseAssets(testCase.assets, {
    assetOverrides: testCase.assetOverrides,
  });
  const droppedSet = new Set(result.dropped.map((d) => d.name));
  const recSet = new Set(Object.values(result.recommendedByTarget).map((m) => m.name));
  const failures: string[] = [];
  let checksTotal = 0;
  let checksPassed = 0;

  for (const [target, expected] of Object.entries(testCase.expectedRecommended)) {
    checksTotal += 1;
    if (result.recommendedByTarget[target]?.name === expected) {
      checksPassed += 1;
    } else {
      failures.push(`target ${target}: expected ${expected}`);
    }
  }
  for (const drop of testCase.expectedDropped) {
    checksTotal += 1;
    if (droppedSet.has(drop)) {
      checksPassed += 1;
    } else {
      failures.push(`expected drop ${drop}`);
    }
  }
  for (const nonRec of testCase.expectedNotRecommended ?? []) {
    checksTotal += 1;
    if (!recSet.has(nonRec)) {
      checksPassed += 1;
    } else {
      failures.push(`unexpectedly recommended ${nonRec}`);
    }
  }

  return {
    appId: testCase.appId,
    repo: testCase.repo,
    assetCount: testCase.assets.length,
    checksPassed,
    checksTotal,
    recommendedCount: Object.keys(result.recommendedByTarget).length,
    droppedCount: result.dropped.length,
    failures,
  };
}

export function runMatcherBenchmark(): BenchmarkSummary {
  const perApp = REAL_RELEASE_CASES.map(evaluateCase);
  const totalAssets = perApp.reduce((sum, item) => sum + item.assetCount, 0);
  const totalChecks = perApp.reduce((sum, item) => sum + item.checksTotal, 0);
  const passedChecks = perApp.reduce((sum, item) => sum + item.checksPassed, 0);

  return {
    totalAssets,
    totalChecks,
    passedChecks,
    accuracy: totalChecks === 0 ? 1 : passedChecks / totalChecks,
    perApp,
  };
}
