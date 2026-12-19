import { App, Tags } from 'aws-cdk-lib';
import { BackendStack } from '../lib/backend-stack';
import { getStageConfig, PROJECT, REGION } from '../lib/config';
import { DataStack } from '../lib/data-stack';

const app = new App();
const stage = String(app.node.tryGetContext('stage') ?? 'dev');
const config = getStageConfig(stage);

// Account comes from your AWS profile at deploy time; synth works without credentials (CI).
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: REGION };
const prefix = `Ouroboros-${stage}`;

const data = new DataStack(app, `${prefix}-Data`, { env, config });
new BackendStack(app, `${prefix}-Backend`, { env, config, table: data.table });

Tags.of(app).add('project', PROJECT);
Tags.of(app).add('stage', stage);
Tags.of(app).add('owner', 'team');
