export type Role = 'user' | 'assistant' | 'system';

export interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  kind: 'pdf' | 'pptx' | 'link';
  /** İndirilebilir dosya için base64 veri (sayfa yenilense de saklanır). */
  dataBase64?: string;
  /** Barındırılan indirme bağlantısı (yedek PDF sağlayıcıları için). */
  url?: string;
  size?: number;
  createdAt: number;
}

export interface ToolRun {
  id: string;
  name: string;
  server: string;
  status: 'running' | 'done' | 'error';
  /** OpenRouter'a geri gönderilen ham araç adı ve argümanları. */
  toolName?: string;
  args?: Record<string, unknown>;
  resultText?: string;
  detail?: string;
  attachment?: Attachment;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  reasoning?: string;
  createdAt: number;
  model?: string;
  stopped?: boolean;
  error?: boolean;
  toolRuns?: ToolRun[];
  attachments?: Attachment[];
}

export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  apiKey: string;
  model: string;
  soundEnabled: boolean;
  showThinking: boolean;
  voiceEnabled: boolean;
  readAloud: boolean;
}

export interface ORModelPricing {
  prompt?: string;
  completion?: string;
  request?: string;
  image?: string;
  web_search?: string;
  internal_reasoning?: string;
}

export interface ORModel {
  id: string;
  name: string;
  description?: string;
  context_length?: number;
  pricing?: ORModelPricing;
  supported_parameters?: string[];
}
