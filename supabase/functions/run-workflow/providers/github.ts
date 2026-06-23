import type { FilePayload, GithubConnectorConfig } from '../types.ts'

const GITHUB_API = 'https://api.github.com'

interface ParsedRepo {
  owner: string
  repo: string
}

function parseGithubRepo(url: string): ParsedRepo {
  const match = url.match(
    /github\.com[/:]([^/]+)\/([^/.]+?)(?:\.git)?(?:\/.*)?$/i,
  )
  if (!match) {
    throw new Error(`Invalid GitHub URL: ${url}`)
  }
  return { owner: match[1], repo: match[2] }
}

function requireConfig(config: GithubConnectorConfig): {
  owner: string
  repo: string
  branch: string
  filePath: string
  accessToken: string
} {
  if (!config.repoUrl) throw new Error('github: repoUrl is required')
  if (!config.accessToken) throw new Error('github: accessToken is required')
  if (!config.filePath) throw new Error('github: filePath is required')
  const { owner, repo } = parseGithubRepo(config.repoUrl)
  return {
    owner,
    repo,
    branch: config.branch ?? 'main',
    filePath: config.filePath.replace(/^\/+/, ''),
    accessToken: config.accessToken,
  }
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'gabagool-orchestrator',
  }
}

function b64encodeUtf8(input: string): string {
  return btoa(
    Array.from(new TextEncoder().encode(input), (b) =>
      String.fromCharCode(b),
    ).join(''),
  )
}

function b64decodeUtf8(input: string): string {
  const cleaned = input.replace(/\s/g, '')
  const bin = atob(cleaned)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

// -----------------------------------------------------------------------------
// Source: pull one JSON file from GitHub
// -----------------------------------------------------------------------------

export async function pullFromGithub(
  config: GithubConnectorConfig,
): Promise<FilePayload[]> {
  const { owner, repo, branch, filePath, accessToken } = requireConfig(config)
  const url = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(
    filePath,
  ).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`

  const res = await fetch(url, { headers: authHeaders(accessToken) })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(
      `github: failed to fetch ${filePath} (${res.status}): ${body}`,
    )
  }

  const json = (await res.json()) as {
    content?: string
    encoding?: string
    type?: string
    sha?: string
  }
  if (json.type && json.type !== 'file') {
    throw new Error(`github: ${filePath} is not a file (got ${json.type})`)
  }
  if (!json.content || json.encoding !== 'base64') {
    throw new Error(`github: ${filePath} has no base64 content`)
  }

  const raw = b64decodeUtf8(json.content)
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (_e) {
    throw new Error(`github: ${filePath} is not valid JSON`)
  }

  return [{ path: filePath, content: parsed }]
}

// -----------------------------------------------------------------------------
// Target: write a single JSON file to GitHub (create or update)
// -----------------------------------------------------------------------------

export async function pushToGithub(
  config: GithubConnectorConfig,
  payloads: FilePayload[],
): Promise<{ commits: { path: string; sha: string }[] }> {
  const { owner, repo, branch, filePath, accessToken } = requireConfig(config)
  if (payloads.length === 0) {
    throw new Error('github target: nothing to push (upstream produced no files)')
  }
  // MVP: only honor the first payload; write it to the configured filePath.
  const [payload] = payloads
  const serialized =
    typeof payload.content === 'string'
      ? payload.content
      : JSON.stringify(payload.content, null, 2) + '\n'

  // 1) Look up the existing file's sha (if any) so we can update vs. create.
  const lookupUrl = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(
    filePath,
  ).replace(/%2F/g, '/')}?ref=${encodeURIComponent(branch)}`
  let existingSha: string | undefined
  const existingRes = await fetch(lookupUrl, { headers: authHeaders(accessToken) })
  if (existingRes.ok) {
    const j = (await existingRes.json()) as { sha?: string }
    existingSha = j.sha
  } else if (existingRes.status !== 404) {
    const body = await existingRes.text()
    throw new Error(
      `github target: lookup failed (${existingRes.status}): ${body}`,
    )
  }

  // 2) PUT the new content. Same endpoint, payload includes message + content.
  const putUrl = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(
    filePath,
  ).replace(/%2F/g, '/')}`
  const body = {
    message: `chore(i18n): update ${filePath} via Gabagool`,
    content: b64encodeUtf8(serialized),
    branch,
    ...(existingSha ? { sha: existingSha } : {}),
  }
  const putRes = await fetch(putUrl, {
    method: 'PUT',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!putRes.ok) {
    const text = await putRes.text()
    throw new Error(`github target: write failed (${putRes.status}): ${text}`)
  }
  const j = (await putRes.json()) as { content?: { sha?: string } }
  return { commits: [{ path: filePath, sha: j.content?.sha ?? '' }] }
}
