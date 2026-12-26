/**
 * Arkadia ücretsiz MCP köprüsü (Vercel Edge Function).
 * Yalnızca allowlist'teki ücretsiz, anahtarsız MCP sunucularına yönlendirir.
 * API anahtarı, kullanıcı verisi veya ücretli işlem barındırmaz.
 */
export const config = { runtime: 'edge' };

const SERVERS: Record<string, string> = {
  paper: 'https://latex-tools.online/mcp',
  stremit: 'https://stremit.io/mcp/research',
  cutgpt: 'https://mcp.cutgpt.app/mcp',
  md2pdf: 'https://md2pdf.free/mcp',
  mdtopdf: 'https://mdtopdf.tigzig.com/mcp',
  bulletpoint: 'https://bulletpoint.dev/api/mcp',
};

/**
 * Ücretli veya imza/e-posta akışına yönlendiren araçlar asla çağrılamaz.
 * (Örn. md2pdf -> send_for_signature, md2sign üzerinden ücretli hizmete geçer.)
 */
const ALLOWED_TOOLS: Record<string, string[]> = {
  paper: [
    'search_all', 'search_papers', 'search_medical', 'get_paper', 'read_paper',
    'get_paper_citations', 'get_paper_references', 'search_snippets',
    'search_papers_bulk', 'get_papers_batch', 'search_openalex_works',
    'get_openalex_work', 'get_openalex_citations', 'get_openalex_trends',
    'search_authors', 'get_author_papers', 'list_recent', 'match_paper_title',
    'lint_latex', 'extract_pdf', 'extract_pdf_result', 'list_paper_sources',
  ],
  stremit: ['search_arxiv', 'search_pubmed', 'search_openalex', 'search_semantic_scholar', 'get_paper_details'],
  cutgpt: ['find_fact_checks', 'read_url', 'check_grounding', 'search_papers', 'wikipedia_lookup', 'find_archived_page', 'inspect_source', 'text_stats'],
  md2pdf: ['render_pdf', 'validate_markdown', 'get_markdown_spec'],
  mdtopdf: ['convert_markdown_to_pdf'],
  bulletpoint: ['md2ppt', 'ppt2md', 'validate_deck'],
};

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Sadece POST desteklenir.' }, 405);
  }

  let payload: { server?: string; body?: unknown; sessionId?: string };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const server = typeof payload.server === 'string' ? payload.server : '';
  const target = SERVERS[server];
  if (!target) return json({ error: 'Bilinmeyen MCP sunucusu.' }, 400);
  if (!payload.body || typeof payload.body !== 'object') {
    return json({ error: 'JSON-RPC gövdesi eksik.' }, 400);
  }
  // Yalnızca MCP metotlarına izin ver.
  const method = (payload.body as { method?: unknown }).method;
  if (typeof method !== 'string' || !/^(initialize|notifications\/initialized|tools\/list|tools\/call|ping)$/.test(method)) {
    return json({ error: 'İzin verilmeyen MCP metodu.' }, 400);
  }
  if (method === 'tools/call') {
    const toolName = (payload.body as { params?: { name?: unknown } }).params?.name;
    if (typeof toolName !== 'string' || !(ALLOWED_TOOLS[server] ?? []).includes(toolName)) {
      return json({ error: 'Bu araç ücretsiz kapsam dışında olduğu için devre dışı.' }, 403);
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-03-26',
    'User-Agent': 'Arkadia-MCP/1.0',
  };
  if (payload.sessionId) headers['Mcp-Session-Id'] = payload.sessionId;

  try {
    const upstream = await fetch(target, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload.body),
      signal: AbortSignal.timeout(55_000),
    });
    const outHeaders: Record<string, string> = {
      ...CORS,
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
    };
    const sid = upstream.headers.get('mcp-session-id');
    if (sid) outHeaders['Mcp-Session-Id'] = sid;
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Bağlantı hatası';
    return json({ error: `MCP sunucusuna ulaşılamadı: ${msg}` }, 502);
  }
}
