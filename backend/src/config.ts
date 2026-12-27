/**
 * Configuration du backend.
 *
 * Toute la configuration vient de l'environnement ; aucune valeur par défaut
 * n'est codée en dur pour un secret. Les quotas ont des valeurs par défaut
 * explicites (miroir de .env.example), conformément aux conventions maison.
 */
export const config = {
  port: Number(process.env.PORT) || 3001,

  // Secret partagé avec le front : il signe les jetons internes qui portent
  // l'identité de l'élève. Le backend ne l'accepte jamais depuis le navigateur.
  internalSecret: process.env.INTERNAL_API_SECRET || '',

  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  nvidiaKey: process.env.NVIDIA_API_KEY || '',
  nvidiaModel:
    process.env.NVIDIA_MODEL && process.env.NVIDIA_MODEL !== 'nvidia/nemotron-3-super-120b-a12b'
      ? process.env.NVIDIA_MODEL
      : 'nvidia/nemotron-3.5-super-vl-120b-a12b',
  nvidiaBaseUrl: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, ''),

  // Secret de signature des jetons d'aperçu (iframe sandboxée, origine opaque).
  previewSecret: process.env.PREVIEW_SECRET || '',

  // Origines autorisées à appeler l'API (le front, et l'outillage local).
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  quota: {
    messagesPerDay: Number(process.env.QUOTA_MESSAGES_PER_DAY) || 60,
    filesPerUser: Number(process.env.QUOTA_FILES_PER_USER) || 40,
    fileBytes: Number(process.env.QUOTA_FILE_BYTES) || 200000,
    memoryPerUser: Number(process.env.QUOTA_MEMORY_PER_USER) || 100,
    maxMessageChars: Number(process.env.QUOTA_MESSAGE_CHARS) || 8000,
  },
} as const;

export const dbEnabled = () => Boolean(config.supabaseUrl && config.supabaseServiceKey);

/** Extensions autorisées : le programme du Bac Informatique. */
export const ALLOWED_EXT = /\.(html|css|js|py|json|txt|md)$/i;
