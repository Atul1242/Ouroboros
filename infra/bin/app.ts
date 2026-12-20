import { App, Tags } from 'aws-cdk-lib';
import { BackendStack } from '../lib/backend-stack';
import { getStageConfig, PROJECT, REGION } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { FrontendStack } from '../lib/frontend-stack';
import * as fs from 'node:fs';
import * as path from 'node:path';

const app = new App();
const stage = String(app.node.tryGetContext('stage') ?? 'dev');
const config = getStageConfig(stage);

// Account comes from your AWS profile at deploy time; synth works without credentials (CI).
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: REGION };
const prefix = `Ouroboros-${stage}`;

const data = new DataStack(app, `${prefix}-Data`, { env, config });
const opsEmail = app.node.tryGetContext('opsEmail') as string | undefined;
const backend = new BackendStack(app, `${prefix}-Backend`, {
  env,
  config,
  table: data.table,
  opsEmail,
});

// The web stack needs a built SPA; skip it (with a note) if apps/web/dist doesn't exist yet.
const webDistPath = path.join(__dirname, '..', '..', 'apps', 'web', 'dist');
if (fs.existsSync(path.join(webDistPath, 'index.html'))) {
  new FrontendStack(app, `${prefix}-Frontend`, {
    env,
    config,
    httpApi: backend.httpApi,
    webDistPath,
  });
} else {
  console.warn(
    'apps/web/dist missing: run `npm run build -w @ouroboros/web` to include the Frontend stack.',
  );
}

Tags.of(app).add('project', PROJECT);
Tags.of(app).add('stage', stage);
Tags.of(app).add('owner', 'team');
