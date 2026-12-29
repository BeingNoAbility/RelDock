const GITHUB_URL_RE =
  /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[/?#].*)?$/i;

export function extractGithubRepoFromQuery(rawQuery: string): string | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return null;
  }
  const match = GITHUB_URL_RE.exec(trimmed);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, '');
  if (!repo || owner.toLowerCase() === 'topics' || owner.toLowerCase() === 'orgs') {
    return null;
  }
  return `${owner}/${repo}`;
}

export function buildSubmissionIssueUrl(requestedRepo: string, projectRepo: string): string {
  const title = `[App Request] ${requestedRepo}`;
  const body = [
    `Repository: https://github.com/${requestedRepo}`,
    '',
    'Submitted via RelDock search funnel. Please verify POLICY.md compliance before adding to registry/apps.yaml.',
  ].join('\n');

  const params = new URLSearchParams({
    template: 'add-app.yml',
    title,
    repo: requestedRepo,
    body,
  });
  return `https://github.com/${projectRepo}/issues/new?${params.toString()}`;
}
