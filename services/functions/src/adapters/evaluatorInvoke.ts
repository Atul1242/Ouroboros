import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { cfg } from '../env.js';

const lambda = new LambdaClient({});

/** Runs the evaluator now. `sync` waits for it (replay controls need the fresh result). */
export async function invokeEvaluator(
  tripId: string,
  sync: boolean,
  source: 'api' | 'api-restart' = 'api',
): Promise<void> {
  const res = await lambda.send(
    new InvokeCommand({
      FunctionName: cfg('EVALUATOR_ARN'),
      InvocationType: sync ? 'RequestResponse' : 'Event',
      Payload: Buffer.from(JSON.stringify({ tripId, source })),
    }),
  );
  if (res.FunctionError) {
    throw new Error(`Evaluator failed: ${res.FunctionError}`);
  }
}
