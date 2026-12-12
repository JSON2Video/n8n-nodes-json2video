import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import * as continueReel from './continueReel';
import * as create from './create';
import * as createAndWait from './createAndWait';
import * as get from './get';

const operations = {
	continue: continueReel.execute,
	create: create.execute,
	createAndWait: createAndWait.execute,
	get: get.execute,
} as const;

export type ReelOperation = keyof typeof operations;

/** Routes one input item to the Reel operation the user selected. */
export async function executeReelOperation(
	this: IExecuteFunctions,
	operation: string,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const handler = operations[operation as ReelOperation];

	if (handler === undefined) {
		throw new NodeOperationError(
			this.getNode(),
			`The operation "${operation}" is not supported for the Reel resource`,
			{ itemIndex },
		);
	}

	return await handler.call(this, itemIndex);
}
