export const PROJECT = 'ouroboros';
export const REGION = 'ap-south-1';

export interface StageConfig {
  stage: string;
  /** Browser origins allowed by API CORS. CloudFront domain is added in Phase 3.7. */
  allowedOrigins: string[];
  /** Keep data when the stack is deleted (demo stage only). */
  retainData: boolean;
  /** Base URL used in alert emails. Set to the CloudFront URL once Phase 3.7 deploys it. */
  appUrl: string;
}

const STAGES: Record<string, Omit<StageConfig, 'stage'>> = {
  dev: {
    allowedOrigins: ['http://localhost:5173'],
    retainData: false,
    appUrl: 'http://localhost:5173',
  },
  demo: {
    allowedOrigins: ['http://localhost:5173'],
    retainData: true,
    appUrl: 'http://localhost:5173',
  },
};

export function getStageConfig(stage: string): StageConfig {
  const config = STAGES[stage];
  if (!config) {
    throw new Error(`Unknown stage "${stage}". Use one of: ${Object.keys(STAGES).join(', ')}`);
  }
  return { stage, ...config };
}

/** `ouroboros-<stage>-<name>` — every resource name includes the stage (RULES.md §4). */
export function resourceName(stage: string, name: string): string {
  return `${PROJECT}-${stage}-${name}`;
}
