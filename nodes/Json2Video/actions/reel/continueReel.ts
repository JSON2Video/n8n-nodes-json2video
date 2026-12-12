import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { attachReelId } from '../../helpers/errors';
import { reelOf, simplifyReel, validateReelId } from '../../helpers/reel';
import { json2VideoApiRequest } from '../../transport';
import { waitForReel } from './waitForReel';

/**
 * Reel: Continue — `POST /v2/reels/{id}/continue` with `{ until }`, then (by
 * default) wait until the reel stops again.
 *
 * Safe to retry: the API claims the reel's charge with a conditional write, so
 * a second call returns the reel and charges nothing. A reel that is not
 * waiting (still running, done or failed) answers `409 not_waiting`.
 */
export async function execute(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	let reelId: string;
	try {
		reelId = validateReelId(this.getNodeParameter('reelId', itemIndex));
	} catch (error) {
		throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex });
	}

	const until = this.getNodeParameter('stopAfter', itemIndex, 'export') as string;
	const wait = this.getNodeParameter('wait', itemIndex, true) as boolean;
	const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;

	let response;
	try {
		response = await json2VideoApiRequest.call(
			this,
			'POST',
			`/reels/${encodeURIComponent(reelId)}/continue`,
			{ body: { until }, itemIndex },
		);
	} catch (error) {
		throw attachReelId(error as Error, reelId);
	}

	if (wait) response = await waitForReel.call(this, itemIndex, response);

	const reel = reelOf(response);
	return [{ json: simplify ? simplifyReel(reel) : reel, pairedItem: { item: itemIndex } }];
}
