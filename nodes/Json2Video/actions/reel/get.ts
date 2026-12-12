import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { reelOf, simplifyReel, validateReelId } from '../../helpers/reel';
import { json2VideoApiRequest } from '../../transport';

/**
 * Reel: Get — `GET /v2/reels/{id}`.
 *
 * A `200` is not proof of success: a reel that failed answers `200` with
 * `status: "error"`, so `status` always has to be inspected. Links to our own
 * files (video, voice clips) are signed for 1 hour; a new Get gives fresh ones.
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

	const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;

	const response = await json2VideoApiRequest.call(
		this,
		'GET',
		`/reels/${encodeURIComponent(reelId)}`,
		{
			itemIndex,
		},
	);

	const reel = reelOf(response);
	return [{ json: simplify ? simplifyReel(reel) : reel, pairedItem: { item: itemIndex } }];
}
