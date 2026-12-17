export type Role = "user" | "assistant" | "system";

export interface ToolCallRecord {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "running" | "done" | "error";
  result?: string;
  ms?: number;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  thinking?: string;
  tools?: ToolCallRecord[];
  ts: number;
  error?: boolean;
  model?: string;
  ms?: number;
}

export interface Session {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface AgentSettings {
  endpoint: string; // Ollama base (used when mode=direct, shown for reference otherwise)
  mode: "proxy" | "direct";
  directUrl: string;
  model: string;
  temperature: number;
  systemPrompt: string;
  token: string; // optional bearer forwarded to proxy -> Ollama Authorization header
}

export interface OllamaModel {
  name: string;
  size?: number;
  parameter_size?: string;
  quantization_level?: string;
  context_length?: number;
  capabilities?: string[];
}

export type AgentEvent =
  | { type: "status"; phase: string; detail?: string }
  | { type: "thinking"; text: string }
  | { type: "tool_start"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; id: string; name: string; result: string; ms: number; error?: boolean }
  | { type: "final"; content: string; model: string; ms: number }
  | { type: "error"; message: string };
