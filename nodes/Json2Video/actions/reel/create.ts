import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { reelOf } from '../../helpers/reel';
import { json2VideoApiRequest } from '../../transport';
import { buildReelBody } from './reelRequestBody';

/**
 * Reel: Create — `POST /v2/reels`.
 *
 * Returns at once with the reel (`status: "running"`), whose `id` is what Reel:
 * Get and Reel: Continue take. The work runs in the background and, with a
 * Webhook URL, JSON2Video calls it at each stop.
 *
 * Idempotent through `client_request_id` (always sent, see `buildReelBody`):
 * the same request within 24 hours returns the same reel and charges nothing
 * again.
 */
export async function execute(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const body = buildReelBody.call(this, itemIndex);

	const response = await json2VideoApiRequest.call(this, 'POST', '/reels', { body, itemIndex });

	// A dry run makes no reel: the answer is the estimate (credits, seconds).
	if (body.dry_run === true) return [{ json: response, pairedItem: { item: itemIndex } }];

	return [{ json: reelOf(response), pairedItem: { item: itemIndex } }];
}
