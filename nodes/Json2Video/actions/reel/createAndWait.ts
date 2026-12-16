import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { reelOf, simplifyReel } from '../../helpers/reel';
import { json2VideoApiRequest } from '../../transport';
import { buildReelBody } from './reelRequestBody';
import { waitForReel } from './waitForReel';

/**
 * Reel: Create and Wait — `POST /v2/reels`, then poll `GET /v2/reels/{id}`
 * until the reel stops (`done`, `waiting` at its Stop After Step, or `error`).
 *
 * Unlike a movie, the `POST` carries a `client_request_id`, so n8n's Retry On
 * Fail re-sends it safely: the API returns the reel it already started, and the
 * wait picks it up where it is.
 */
export async function execute(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const body = buildReelBody.call(this, itemIndex);
	// Dry Run is an option of Create only: there is no reel to wait for.
	delete body.dry_run;
	const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;

	const started = await json2VideoApiRequest.call(this, 'POST', '/reels', { body, itemIndex });
	const response = await waitForReel.call(this, itemIndex, started);

	const reel = reelOf(response);
	return [{ json: simplify ? simplifyReel(reel) : reel, pairedItem: { item: itemIndex } }];
}
