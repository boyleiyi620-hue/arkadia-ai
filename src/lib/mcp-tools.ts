import type { McpServerKey } from './mcp';

export interface ToolDefinition {
  /** OpenRouter'a gönderilen araç adı. */
  name: string;
  server: McpServerKey;
  /** MCP sunucusundaki gerçek araç adı. */
  tool: string;
  /** Arayüzde gösterilen kısa etiket. */
  label: string;
  /** Üretilen dosya ekini yakalamak için kullanılır. */
  artifact?: 'pdf' | 'pptx' | 'link';
  /** Modele döndürülen metnin üst sınırı. */
  maxChars?: number;
  parameters: {
    type: 'object';
    properties: Record<string, Record<string, unknown>>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

const str = (description: string) => ({ type: 'string', description });
const int = (description: string) => ({ type: 'integer', description });
const bool = (description: string) => ({ type: 'boolean', description });

/**
 * 6 ücretsiz MCP sunucusundan seçilmiş, doğrulanmış ve yalnızca ücretsiz/okuma
 * veya belge üretimi yapan araçlar. Model bu araçları OpenRouter function calling ile çağırır.
 */
export const TOOL_DEFINITIONS: ToolDefinition[] = [
  // --- paper-search: 4 akademik korpus + tıbbi literatür ---
  {
    name: 'search_academic_papers',
    server: 'paper',
    tool: 'search_all',
    label: 'Akademik makale araması',
    maxChars: 14000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Aranacak akademik konu veya araştırma sorusu. Türkçe veya İngilizce olabilir.'),
        max_results: int('Döndürülecek makale sayısı (1-10, varsayılan 6).'),
        sources: str('Kaynaklar: arxiv, semanticscholar, openalex, yongleji (virgülle ayırın; boşsa hepsi).'),
      },
      required: ['query'],
    },
  },
  {
    name: 'search_paper_database',
    server: 'paper',
    tool: 'search_papers',
    label: 'Korpus içi makale araması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Arama sorgusu.'),
        source: str('Korpus: arxiv, semanticscholar, openalex, yongleji, pubmed veya europepmc.'),
        max_results: int('Sonuç sayısı (1-10).'),
      },
      required: ['query'],
    },
  },
  {
    name: 'search_medical_literature',
    server: 'paper',
    tool: 'search_medical',
    label: 'Tıbbi literatür taraması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Tıbbi / biyomedikal araştırma sorusu.'),
        max_results: int('Sonuç sayısı (1-10).'),
        year_from: int('En eski yayın yılı.'),
      },
      required: ['query'],
    },
  },
  {
    name: 'get_academic_paper',
    server: 'paper',
    tool: 'get_paper',
    label: 'Makale kaydı ve özeti',
    maxChars: 10000,
    parameters: {
      type: 'object',
      properties: {
        paper_id: str('Makale kimliği: arXiv ID, DOI, OpenAlex W... veya Semantic Scholar ID.'),
        source: str('Opsiyonel korpus: arxiv, semanticscholar, openalex.'),
      },
      required: ['paper_id'],
    },
  },
  {
    name: 'read_paper_fulltext',
    server: 'paper',
    tool: 'read_paper',
    label: 'Makale tam metni',
    maxChars: 18000,
    parameters: {
      type: 'object',
      properties: {
        paper_id: str('Makale kimliği (arXiv ID, DOI veya OpenAlex ID).'),
        format: str('Çıktı biçimi: markdown (varsayılan), html veya latex.'),
        source: str('Opsiyonel korpus.'),
      },
      required: ['paper_id'],
    },
  },
  {
    name: 'get_paper_citations',
    server: 'paper',
    tool: 'get_paper_citations',
    label: 'Atıf yapan makaleler',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        paper_id: str('S2 ID, DOI:, ARXIV: veya CorpusId: biçiminde makale kimliği.'),
        max_results: int('Sonuç sayısı (1-20).'),
      },
      required: ['paper_id'],
    },
  },
  {
    name: 'get_paper_references',
    server: 'paper',
    tool: 'get_paper_references',
    label: 'Makale kaynakçası',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        paper_id: str('S2 ID, DOI:, ARXIV: veya CorpusId: biçiminde makale kimliği.'),
        max_results: int('Sonuç sayısı (1-20).'),
      },
      required: ['paper_id'],
    },
  },
  {
    name: 'search_inside_papers',
    server: 'paper',
    tool: 'search_snippets',
    label: 'Makale içi metin araması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Makale tam metinlerinin içinde aranacak ifade.'),
        max_results: int('Parça sayısı (1-10).'),
      },
      required: ['query'],
    },
  },
  {
    name: 'search_openalex_works',
    server: 'paper',
    tool: 'search_openalex_works',
    label: 'Gelişmiş OpenAlex taraması',
    maxChars: 14000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Tüm disiplinlerde arama sorgusu.'),
        from_year: int('Başlangıç yılı.'),
        to_year: int('Bitiş yılı.'),
        is_oa: bool('Yalnızca açık erişim çalışmalar.'),
        min_citations: int('Minimum atıf sayısı.'),
        sort_by: str('relevance | cited_by_count:desc | publication_date:desc'),
        max_results: int('Sonuç sayısı (1-10).'),
      },
    },
  },
  {
    name: 'get_openalex_trends',
    server: 'paper',
    tool: 'get_openalex_trends',
    label: 'Yayın trendi analizi',
    maxChars: 10000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Trend analizi yapılacak konu.'),
        group_by: str('Yıl için "year" (varsayılan), kurum için "institutions.id", ülke için "authorships.countries".'),
      },
      required: ['query'],
    },
  },

  // --- stremit-research: tamamlayıcı akademik korpuslar ---
  {
    name: 'search_arxiv',
    server: 'stremit',
    tool: 'search_arxiv',
    label: 'arXiv ön baskı araması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('arXiv arama sorgusu.'),
        max_results: int('Sonuç sayısı (1-10).'),
      },
      required: ['query'],
    },
  },
  {
    name: 'search_pubmed',
    server: 'stremit',
    tool: 'search_pubmed',
    label: 'PubMed araması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('PubMed arama sorgusu.'),
        max_results: int('Sonuç sayısı (1-10).'),
      },
      required: ['query'],
    },
  },
  {
    name: 'search_semantic_scholar',
    server: 'stremit',
    tool: 'search_semantic_scholar',
    label: 'Semantic Scholar araması',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        query: str('Semantic Scholar arama sorgusu.'),
        max_results: int('Sonuç sayısı (1-10).'),
        year: str('Yıl aralığı, örn. "2020-2026".'),
      },
      required: ['query'],
    },
  },
  {
    name: 'get_paper_details',
    server: 'stremit',
    tool: 'get_paper_details',
    label: 'Makale meta verisi',
    maxChars: 10000,
    parameters: {
      type: 'object',
      properties: {
        identifier: str('DOI, arXiv ID veya OpenAlex ID.'),
      },
      required: ['identifier'],
    },
  },

  // --- cutgpt: doğrulama, ansiklopedi, web okuma ---
  {
    name: 'wikipedia_lookup',
    server: 'cutgpt',
    tool: 'wikipedia_lookup',
    label: 'Ansiklopedi özeti',
    maxChars: 8000,
    parameters: {
      type: 'object',
      properties: {
        topic: str('Aranacak konu.'),
        language: str('Dil kodu: tr veya en.'),
      },
      required: ['topic'],
    },
  },
  {
    name: 'read_web_page',
    server: 'cutgpt',
    tool: 'read_url',
    label: 'Web sayfası okuma',
    maxChars: 12000,
    parameters: {
      type: 'object',
      properties: {
        url: str('Okunacak herkese açık http(s) adresi.'),
        max_chars: int('Maksimum karakter (en az 1000, örn. 8000).'),
      },
      required: ['url'],
    },
  },
  {
    name: 'fact_check_claim',
    server: 'cutgpt',
    tool: 'find_fact_checks',
    label: 'Olgu doğrulama',
    maxChars: 10000,
    parameters: {
      type: 'object',
      properties: {
        claim: str('Doğrulanacak iddia.'),
        limit: int('Maksimum sonuç (1-10).'),
      },
      required: ['claim'],
    },
  },
  {
    name: 'check_source_grounding',
    server: 'cutgpt',
    tool: 'check_grounding',
    label: 'Kaynak-metin uyum kontrolü',
    maxChars: 8000,
    parameters: {
      type: 'object',
      properties: {
        source: str('Dayanak kaynak metni.'),
        draft: str('Kontrol edilecek taslak metin.'),
      },
      required: ['source', 'draft'],
    },
  },

  // --- Belge üretimi: çıktı dosyası otomatik kullanıcıya indirilir / paylaşılır ---
  {
    name: 'create_pdf_document',
    server: 'md2pdf',
    tool: 'render_pdf',
    label: 'PDF belge oluşturma',
    artifact: 'pdf',
    parameters: {
      type: 'object',
      properties: {
        markdown: str('PDF olarak hazırlanacak tam Markdown belgesi (başlık, bölümler, tablolar, kaynakça).'),
      },
      required: ['markdown'],
    },
  },
  {
    name: 'create_pdf_link',
    server: 'mdtopdf',
    tool: 'convert_markdown_to_pdf',
    label: 'PDF indirme bağlantısı',
    artifact: 'link',
    parameters: {
      type: 'object',
      properties: {
        content: str('PDF olarak hazırlanacak Markdown metni.'),
        filename: str('Dosya adı, örn. makale.pdf.'),
        page_size: str('A4 veya Letter.'),
      },
      required: ['content'],
    },
  },
  {
    name: 'create_presentation_pptx',
    server: 'bulletpoint',
    tool: 'md2ppt',
    label: 'PowerPoint sunumu oluşturma',
    artifact: 'pptx',
    parameters: {
      type: 'object',
      properties: {
        markdown: str('Slayt metni: her "# Başlık" yeni bir slayt, "- madde" madde işareti, "> not" konuşmacı notudur. En az 8 slayt hazırlayın.'),
        title: str('Dosya adı / sunum başlığı.'),
      },
      required: ['markdown'],
    },
  },
];

export const TOOL_BY_NAME = new Map(TOOL_DEFINITIONS.map((t) => [t.name, t]));

/** OpenRouter tools parametresi için şema üretir. */
export function openRouterTools() {
  return TOOL_DEFINITIONS.map((d) => ({
    type: 'function' as const,
    function: {
      name: d.name,
      description: `${d.label}. ${d.server} ücretsiz MCP sunucusu üzerinden çalışır.`,
      parameters: d.parameters,
    },
  }));
}
