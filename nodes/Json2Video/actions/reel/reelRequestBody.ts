import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { buildReelRequestBody, defaultClientRequestId } from '../../helpers/reel';

/** The run index of this node in the execution (a loop runs it more than once). */
function runIndexOf(context: IExecuteFunctions, itemIndex: number): number {
	try {
		const runIndex = context.getWorkflowDataProxy(itemIndex).$thisRunIndex;
		return typeof runIndex === 'number' && Number.isFinite(runIndex) ? runIndex : 0;
	} catch {
		return 0;
	}
}

/**
 * Builds the `POST /v2/reels` body from the node parameters. Shared by Create
 * and Create and Wait, which expose the same form.
 *
 * Validation errors are thrown before any HTTP call, so a missing idea never
 * costs a request. Unless the user set a Client Request ID, one is derived
 * from the execution, the run, the item and the body (see
 * `defaultClientRequestId`): a retried node gets the same reel back instead of
 * paying for a second one.
 */
export function buildReelBody(this: IExecuteFunctions, itemIndex: number): IDataObject {
	const source = this.getNodeParameter('source', itemIndex, 'idea') as string;

	let body: IDataObject;
	try {
		body = buildReelRequestBody({
			type: this.getNodeParameter('type', itemIndex, 'photo'),
			source,
			idea: source === 'idea' ? this.getNodeParameter('idea', itemIndex, '') : undefined,
			script: source === 'script' ? this.getNodeParameter('script', itemIndex, '') : undefined,
			voice: this.getNodeParameter('voice', itemIndex, '', { extractValue: true }),
			options: this.getNodeParameter('options', itemIndex, {}) as IDataObject,
			subtitleSettings: this.getNodeParameter('subtitleSettings', itemIndex, {}) as IDataObject,
		});
	} catch (error) {
		throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex });
	}

	if (body.client_request_id === undefined) {
		body.client_request_id = defaultClientRequestId(
			this.getExecutionId(),
			runIndexOf(this, itemIndex),
			itemIndex,
			body,
		);
	}

	return body;
}
