import type { IDataObject, IExecuteFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

import { attachReelId, extractApiErrorMessage, getErrorStatusCode } from '../../helpers/errors';
import {
	clampPollInterval,
	clampTimeout,
	computePollInterval,
	DEFAULT_POLL_INTERVAL_SECONDS,
	MAX_CONSECUTIVE_POLL_FAILURES,
} from '../../helpers/polling';
import { DEFAULT_REEL_TIMEOUT_SECONDS, isReelStopped, reelOf } from '../../helpers/reel';
import { json2VideoApiRequest } from '../../transport';

/**
 * Polls `GET /v2/reels/{id}` until the reel stops: `done`, `waiting` (it
 * reached its Stop After Step) or `error`. Returns the last `{ success, reel }`
 * answer.
 *
 * Same rules as Movie: Render and Wait:
 * - the first check comes one interval after the reel was started;
 * - transient network / 5xx failures are retried up to 3 consecutive times,
 *   and a 4xx aborts at once (wrong key, wrong ID);
 * - every failure quotes the reel ID, so a reel already paid for is never lost.
 *
 * `first` is the answer that started the work (the reel as `POST` or
 * `continue` returned it). If it already stopped (a retried request whose
 * reel is done), no poll is made.
 */
export async function waitForReel(
	this: IExecuteFunctions,
	itemIndex: number,
	first: IDataObject,
): Promise<IDataObject> {
	const reelId = String(reelOf(first).id ?? '');
	if (reelId === '') {
		throw new NodeOperationError(
			this.getNode(),
			'The JSON2Video API accepted the reel but did not return its ID',
			{
				itemIndex,
				description:
					'The reel may still have started. Check the Reel Studio of your JSON2Video dashboard before running this node again.',
			},
		);
	}

	const waitOptions = this.getNodeParameter('waitOptions', itemIndex, {}) as IDataObject;
	const pollInterval = clampPollInterval(
		Number(waitOptions.pollInterval ?? DEFAULT_POLL_INTERVAL_SECONDS),
	);
	const timeout = clampTimeout(Number(waitOptions.timeout ?? DEFAULT_REEL_TIMEOUT_SECONDS));
	const failOnError = waitOptions.failOnError !== false;

	let response = first;
	const startedAt = Date.now();
	const elapsedSeconds = () => (Date.now() - startedAt) / 1000;
	let consecutiveFailures = 0;

	while (!isReelStopped(reelOf(response))) {
		const remaining = timeout - elapsedSeconds();
		if (remaining <= 0) {
			throw attachReelId(
				new NodeOperationError(
					this.getNode(),
					`Timed out after ${timeout}s waiting for reel ${reelId}`,
					{
						itemIndex,
						description: `The reel is still being made. Use Reel: Get with reel ID ${reelId} to retrieve it, or increase the Timeout option.`,
					},
				),
				reelId,
			);
		}

		await sleep(Math.min(computePollInterval(pollInterval, elapsedSeconds()), remaining) * 1000);

		try {
			response = await json2VideoApiRequest.call(
				this,
				'GET',
				`/reels/${encodeURIComponent(reelId)}`,
				{ itemIndex },
			);
			consecutiveFailures = 0;
		} catch (error) {
			const statusCode = getErrorStatusCode(error);
			if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
				throw attachReelId(error as Error, reelId);
			}

			consecutiveFailures += 1;
			if (consecutiveFailures > MAX_CONSECUTIVE_POLL_FAILURES) {
				throw attachReelId(
					new NodeApiError(this.getNode(), error as JsonObject, {
						message: `Lost contact with the JSON2Video API while waiting for reel ${reelId}: ${extractApiErrorMessage(error)}`,
						description: `The reel is probably still being made. Use Reel: Get with reel ID ${reelId} to retrieve it.`,
						itemIndex,
					}),
					reelId,
				);
			}
		}
	}

	const reel = reelOf(response);
	if (reel.status === 'error' && failOnError) {
		const apiError =
			typeof reel.error === 'object' && reel.error !== null ? (reel.error as IDataObject) : {};
		const message =
			typeof apiError.message === 'string' && apiError.message.trim() !== ''
				? apiError.message.trim()
				: 'The reel could not be made';
		const code = typeof apiError.code === 'string' ? ` (${apiError.code})` : '';

		throw attachReelId(
			new NodeApiError(this.getNode(), reel as JsonObject, {
				message,
				description: `Reel ${reelId} failed${code}. Its credits are given back. Disable Fail On Reel Error to get the failed reel as an output item instead.`,
				itemIndex,
			}),
			reelId,
		);
	}

	return response;
}
