// Developer names the speech model hears right but writes its own way ("Superbase", "comfy UI"), or mishears the same way
// every time ("cloud code"). Found by having it transcribe spoken test sentences. Only wordings nobody means are listed:
// "Laura", "traffic" and "Tokyo" stay as they are, though LoRA, Traefik and Tokio sound like them, and so do "a fast API" and
// "open code" (it writes the names with capitals). A space also matches a hyphen or nothing.
export const WORDS: Record<string, string> = {
  'Claude Code': 'claude code|cloud code|clawed code|claud code', 'CLAUDE.md': '(?:claude(?:\'s)?|cloud|clawed|clause|claw)(?: dot |.)md',
  Claude: 'claud|clawed', 'Claude Opus': 'cloud opus', 'Claude Sonnet': 'cloud sonnet|claude\'s sonnet', 'Claude Haiku': 'cloud haiku',
  'Breeze Code': 'breeze code', Codex: 'code x', OpenCode: '(?-i:O)pen (?-i:C)ode', ultracode: 'ultra code', Antigravity: 'anti gravity', OpenAI: 'openeye', OpenRouter: 'open router', DeepSeek: 'deep seek', Deepgram: 'deep gram',
  Qwen: 'quen|kwen', Qwen3: 'quentr(?:y|ee)', Llama: 'lama', Ollama: 'olama|o llama|oh llama', 'llama.cpp': 'l?lama cpp', LlamaIndex: 'llama index', 'LM Studio': 'elm studio',
  LangChain: 'lang chain', LangGraph: 'lang graph|langraph', vLLM: 'v llm', ComfyUI: 'comfy ui', ElevenLabs: '(?:eleven|11) labs', 'Hugging Face': 'hugging face',
  ROCm: 'rockham', pgvector: 'pg vector', 'scikit-learn': 'sci kit learn', 'Jupyter notebook': 'jupiter notebook', 'Jupyter notebooks': 'jupiter notebooks', pytest: 'py test',
  'C#': 'c sharp', 'NestJS': 'nest js|nest.js', 'Three.js': '(?:three|3).?js', SolidJS: 'solid js', npm: 'npm', npx: 'npx', pnpm: 'pnpm|p and pm', Vitest: 'v test',
  esbuild: 'es build', ESLint: 'es lint', Turborepo: 'turbo repo', shadcn: 'shad cn', tRPC: 'trpc', gRPC: 'grpc', SvelteKit: 'svelte kit', tsconfig: 'ts config',
  useEffect: 'use effect', useMemo: 'use memo', useRef: 'use ref', 'useState hook': 'use state hook',
  Supabase: 'supe?r?a? base', MySQL: 'my sequel', SQLite: 'sq lite|sequel ?ite|sequel light', SQLAlchemy: '(?:sql|sequel) alchemy', 'SQL query': 'sequel query', 'SQL queries': 'sequel queries', 'SQL Server': 'sequel server',
  PlanetScale: 'planet scale', FastAPI: '(?-i:F)ast api', WebSocket: 'web socket', WebSockets: 'web sockets', nginx: 'engine x', systemd: 'system d',
  kubectl: '[ck]ube (?:control|cuddle|ctl)', Dockerfile: 'docker file', Datadog: 'data dog', OpenTelemetry: 'open telemetry', 'CI/CD': 'ci cd', Tailscale: 'tail scale',
  Neovim: 'neo vim', PyCharm: 'pie charm', SwiftUI: 'swift ui', localhost: 'local host', 8080: 'eighty eighty', monorepo: 'mono repo', changelog: 'change log',
  codebase: 'code base', frontend: 'front end', backend: 'back end', middleware: 'middle ware',
};
const FIXES = Object.entries(WORDS).map(([right, heard]) => [new RegExp(`(?<![\\w.@/])(?:${heard.replace(/ /g, '[ -]?')})(?![a-z_])`, 'gi'), right] as const);

// Numbers come as digits, but not when they are read out one by one ("PR four eight two one"): three or more in a row.
export const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'], ONE = DIGITS.join('|');
const READ_OUT = new RegExp(`\\b(?:${ONE})(?:[ -](?:${ONE}|oh?))+[ -](?:${ONE})\\b`, 'gi');

export const devWords = (text: string): string => FIXES.reduce((t, [heard, right]) => t.replace(heard, right), text)
  .replace(READ_OUT, read => read.split(/[ -]/).map(d => Math.max(0, DIGITS.indexOf(d.toLowerCase()))).join(''));
