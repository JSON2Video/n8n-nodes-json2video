import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';

// The wait loop sleeps between checks; tests run it instantly.
vi.mock('n8n-workflow', async (importOriginal) => {
	const actual = await importOriginal<typeof import('n8n-workflow')>();
	return { ...actual, sleep: vi.fn(async () => {}) };
});

import { executeReelOperation } from '../nodes/Json2Video/actions/reel';
import { getAttachedReelId } from '../nodes/Json2Video/helpers/errors';
import {
	buildReelFontOptions,
	buildReelFormatOptions,
	buildReelLanguageOptions,
	buildReelMusicOptions,
	buildReelPictureOptions,
	buildReelRequestBody,
	buildReelStyleOptions,
	buildReelSubtitleOptions,
	defaultClientRequestId,
	humanize,
	isReelStopped,
	MAX_CLIENT_REQUEST_ID_LENGTH,
	parsePhotoUrls,
	reelOf,
	shortHash,
	simplifyReel,
	toReelType,
	toScript,
	toVoiceSearchItem,
	validateReelId,
} from '../nodes/Json2Video/helpers/reel';

// A trimmed copy of GET /v2/reels/options as the dev API answered it on 2026-12-12.
const OPTIONS: IDataObject = {
	success: true,
	photo: {
		formats: [
			{ id: 'vertical', width: 1080, height: 1920 },
			{ id: 'horizontal', width: 1920, height: 1080 },
			{ id: 'square', width: 1080, height: 1080 },
		],
		pictures: [
			{ id: 'auto', description: 'Stock photos or illustrations, chosen by the topic.' },
			{
				id: 'illustrations',
				description: 'Illustrations, drawn in one style for the whole video.',
			},
		],
		styles: [
			{ id: 'auto', name: 'Chosen by the topic' },
			{ id: 'watercolour', name: 'Watercolour' },
		],
		subtitles: ['none', 'classic', 'boxed-word'],
		music: [
			{ id: 'auto', label: 'Chosen by the topic' },
			{ id: 'none', label: 'No music' },
			{
				id: 'mixkit-69-ramp-it-up',
				label: 'Ramp it up',
				group: 'upbeat',
				mood: 'Energetic, a clear build',
			},
		],
		music_groups: [{ id: 'upbeat', label: 'Upbeat & pop' }],
		languages: [
			{ code: 'en', name: 'English' },
			{ code: 'es', name: 'Spanish' },
		],
	},
	motion: {
		formats: [
			{ id: 'vertical', width: 1080, height: 1920 },
			{ id: 'horizontal', width: 1920, height: 1080 },
		],
		styles: [
			{ id: 'auto', name: 'Chosen by the designer' },
			{ id: 'paper-cut', name: 'Paper cut' },
		],
		subtitles: ['none', 'boxed-word'],
		music: [{ id: 'auto', label: 'Chosen by the topic' }],
		languages: [{ code: 'en', name: 'English' }],
	},
};

describe('toReelType', () => {
	it('accepts photo and motion, case-insensitively', () => {
		expect(toReelType('photo')).toBe('photo');
		expect(toReelType(' Motion ')).toBe('motion');
	});

	it('refuses anything else, including the reserved video type', () => {
		expect(() => toReelType('video')).toThrow(/photo" or "motion/);
		expect(() => toReelType(undefined)).toThrow();
	});
});

describe('validateReelId', () => {
	it('accepts reel and older Studio ids', () => {
		expect(validateReelId(' r_k3j9x0q2m8tz ')).toBe('r_k3j9x0q2m8tz');
		expect(validateReelId('c_abc123')).toBe('c_abc123');
	});

	it('refuses empty values and characters that would break the URL', () => {
		expect(() => validateReelId('')).toThrow(/required/);
		expect(() => validateReelId('r_1/../movies')).toThrow(/not a reel ID/);
	});
});

describe('parsePhotoUrls', () => {
	it('splits a text on commas, spaces and new lines', () => {
		expect(parsePhotoUrls('https://a.com/1.jpg, https://a.com/2.jpg\nhttps://a.com/3.png')).toEqual(
			['https://a.com/1.jpg', 'https://a.com/2.jpg', 'https://a.com/3.png'],
		);
	});

	it('takes a list from an expression as it is', () => {
		expect(parsePhotoUrls(['https://a.com/1.jpg', '', null])).toEqual(['https://a.com/1.jpg']);
	});

	it('refuses a URL that is not https before any request', () => {
		expect(() => parsePhotoUrls('http://a.com/1.jpg')).toThrow(/not an https URL/);
	});

	it('is empty for an empty field', () => {
		expect(parsePhotoUrls('')).toEqual([]);
		expect(parsePhotoUrls(undefined)).toEqual([]);
	});
});

describe('toScript', () => {
	it('sends a text as one string: the API splits it at sentence ends', () => {
		expect(toScript(' One. Two. ', false)).toBe('One. Two.');
	});

	it('makes one scene per line when asked', () => {
		expect(toScript('First line\n\n  Second line \n', true)).toEqual(['First line', 'Second line']);
	});

	it('keeps a single line as a string even with one scene per line', () => {
		expect(toScript('Only one line.', true)).toBe('Only one line.');
	});

	it('makes one scene per item of a list', () => {
		expect(toScript(['A', ' ', 'B'], false)).toEqual(['A', 'B']);
	});

	it('refuses an empty script', () => {
		expect(() => toScript('  ', false)).toThrow(/required/);
		expect(() => toScript([], false)).toThrow(/no words/);
	});
});

describe('buildReelRequestBody', () => {
	it('sends only what the user set, so the API defaults apply', () => {
		expect(
			buildReelRequestBody({ type: 'photo', source: 'idea', idea: ' Octopuses ', options: {} }),
		).toEqual({ type: 'photo', idea: 'Octopuses' });
	});

	it('maps every option to its API field', () => {
		const body = buildReelRequestBody({
			type: 'photo',
			source: 'idea',
			idea: 'Octopuses',
			voice: 'UgBBYS2sOqTuMpoF3BR0',
			options: {
				stopAfter: 'script',
				format: 'square',
				length: 45,
				language: 'es',
				style: 'watercolour',
				music: 'mixkit-69-ramp-it-up',
				subtitles: 'boxed-line',
				pictures: 'illustrations',
				photos: 'https://a.com/1.jpg',
				hook: 'Nine brains',
				brand: true,
				saveAsTemplate: true,
				templateName: 'Octopus reel',
				webhookUrl: 'https://n8n.example.com/webhook/x',
				clientData: { data: [{ name: 'row', value: '12' }] },
				clientRequestId: 'row-12',
			},
		});

		expect(body).toEqual({
			type: 'photo',
			idea: 'Octopuses',
			voice: 'UgBBYS2sOqTuMpoF3BR0',
			until: 'script',
			format: 'square',
			length: 45,
			language: 'es',
			style: 'watercolour',
			music: 'mixkit-69-ramp-it-up',
			subtitles: 'boxed-line',
			pictures: 'illustrations',
			photos: ['https://a.com/1.jpg'],
			hook: 'Nine brains',
			brand: true,
			save_as_template: { name: 'Octopus reel' },
			webhook: 'https://n8n.example.com/webhook/x',
			client_data: { row: '12' },
			client_request_id: 'row-12',
		});
	});

	it('leaves out the defaults that mean "nothing to send"', () => {
		const body = buildReelRequestBody({
			type: 'photo',
			source: 'idea',
			idea: 'x',
			voice: '',
			options: {
				stopAfter: 'export',
				language: 'auto',
				hook: '',
				brand: false,
				saveAsTemplate: false,
			},
		});
		expect(body).toEqual({ type: 'photo', idea: 'x' });
	});

	it('saves a template without a name when none is given', () => {
		const body = buildReelRequestBody({
			type: 'photo',
			source: 'idea',
			idea: 'x',
			options: { saveAsTemplate: true },
		});
		expect(body.save_as_template).toBe(true);
	});

	it('prefers a music URL over the catalogue track', () => {
		const body = buildReelRequestBody({
			type: 'photo',
			source: 'idea',
			idea: 'x',
			options: { music: 'auto', musicUrl: 'https://a.com/track.mp3' },
		});
		expect(body.music).toBe('https://a.com/track.mp3');
	});

	it('drops photo-only fields from a motion reel', () => {
		const body = buildReelRequestBody({
			type: 'motion',
			source: 'idea',
			idea: 'x',
			voice: 'none',
			options: {
				pictures: 'stock',
				photos: 'https://a.com/1.jpg',
				hook: 'Title',
				brand: true,
				saveAsTemplate: true,
				style: 'paper-cut',
			},
		});
		expect(body).toEqual({ type: 'motion', idea: 'x', voice: 'none', style: 'paper-cut' });
	});

	it('sends a script instead of an idea', () => {
		const body = buildReelRequestBody({
			type: 'photo',
			source: 'script',
			script: 'Line one\nLine two',
			options: { onePerLine: true },
		});
		expect(body).toEqual({ type: 'photo', script: ['Line one', 'Line two'] });
	});

	it('refuses a missing idea before any request', () => {
		expect(() =>
			buildReelRequestBody({ type: 'photo', source: 'idea', idea: ' ', options: {} }),
		).toThrow(/Idea is required/);
	});
});

describe('emojis, hook colours, subtitle settings, dry run', () => {
	const photo = { type: 'photo', source: 'idea', idea: 'x' };

	it('sends emojis whenever the option was added, even "none"', () => {
		expect(buildReelRequestBody({ ...photo, options: { emojis: 'all' } }).emojis).toBe('all');
		expect(buildReelRequestBody({ ...photo, options: { emojis: 'none' } }).emojis).toBe('none');
		expect(buildReelRequestBody({ ...photo, options: {} }).emojis).toBeUndefined();
	});

	it('sends the hook colours, and nothing when they are empty', () => {
		const body = buildReelRequestBody({
			...photo,
			options: { hookColor: '#ffffff', hookBackground: '#E11D48' },
		});
		expect(body.hook_color).toBe('#ffffff');
		expect(body.hook_background).toBe('#E11D48');
		const none = buildReelRequestBody({ ...photo, options: { hookColor: '', hookBackground: ' ' } });
		expect(none).toEqual({ type: 'photo', idea: 'x' });
	});

	it('maps Subtitle Settings to the API names and only what was added', () => {
		const body = buildReelRequestBody({
			...photo,
			subtitleSettings: {
				fontFamily: 'Montserrat',
				fontWeight: 900,
				fontSize: '96',
				allCaps: false,
				maxWordsPerLine: 2,
				wordColor: '#39E75F',
				outlineWidth: 0,
				position: 'center-center',
				fontSize2: 'ignored',
				boxColor: '',
			},
			options: {},
		});
		expect(body.subtitle_settings).toEqual({
			'font-family': 'Montserrat',
			'font-weight': 900,
			'font-size': 96,
			'all-caps': false,
			'max-words-per-line': 2,
			'word-color': '#39E75F',
			'outline-width': 0,
			position: 'center-center',
		});
		expect(buildReelRequestBody({ ...photo, subtitleSettings: {}, options: {} })).toEqual({
			type: 'photo',
			idea: 'x',
		});
	});

	it('sends Subtitle Settings for a motion reel, but drops the photo-only new fields', () => {
		const body = buildReelRequestBody({
			type: 'motion',
			source: 'idea',
			idea: 'x',
			subtitleSettings: { fontFamily: 'Anton' },
			options: { emojis: 'all', hookColor: '#fff', hookBackground: '#000', subtitles: 'classic' },
		});
		expect(body).toEqual({
			type: 'motion',
			idea: 'x',
			subtitles: 'classic',
			subtitle_settings: { 'font-family': 'Anton' },
		});
	});

	it('sends dry_run only when on', () => {
		expect(buildReelRequestBody({ ...photo, options: { dryRun: true } }).dry_run).toBe(true);
		expect(buildReelRequestBody({ ...photo, options: { dryRun: false } }).dry_run).toBeUndefined();
	});

	it('lists the fonts with their weights', () => {
		const options: IDataObject = {
			photo: {
				subtitle_settings: {
					fonts: [
						{ family: 'Noto Sans', weights: [700] },
						{ family: 'Montserrat', weights: [600, 800, 900] },
					],
				},
			},
		};
		expect(buildReelFontOptions(options, 'photo')).toEqual([
			{ name: 'Noto Sans', value: 'Noto Sans', description: 'Weights: 700' },
			{ name: 'Montserrat', value: 'Montserrat', description: 'Weights: 600, 800, 900' },
		]);
		expect(buildReelFontOptions({}, 'photo')).toEqual([]);
	});
});

describe('defaultClientRequestId', () => {
	const body = { type: 'photo', idea: 'x' };

	it('is the same for a retry of the same node, item and body', () => {
		expect(defaultClientRequestId('1234', 0, 2, body)).toBe(
			defaultClientRequestId('1234', 0, 2, { ...body }),
		);
	});

	it('differs per item, per loop iteration, per execution and per body', () => {
		const base = defaultClientRequestId('1234', 0, 0, body);
		expect(defaultClientRequestId('1234', 0, 1, body)).not.toBe(base);
		expect(defaultClientRequestId('1234', 1, 0, body)).not.toBe(base);
		expect(defaultClientRequestId('1235', 0, 0, body)).not.toBe(base);
		expect(defaultClientRequestId('1234', 0, 0, { ...body, idea: 'y' })).not.toBe(base);
	});

	it('fits the 64 characters the API keeps, even with a long execution id', () => {
		const id = defaultClientRequestId('9'.repeat(200), 12345, 67890, body);
		expect(id.length).toBeLessThanOrEqual(MAX_CLIENT_REQUEST_ID_LENGTH);
		expect(id).toMatch(/^n8n-/);
	});

	it('falls back to a fixed word when there is no execution id', () => {
		expect(defaultClientRequestId('', 0, 0, body)).toMatch(/^n8n-manual-0-0-[0-9a-f]{8}$/);
	});
});

describe('shortHash', () => {
	it('is 8 hex characters and stable', () => {
		expect(shortHash('abc')).toMatch(/^[0-9a-f]{8}$/);
		expect(shortHash('abc')).toBe(shortHash('abc'));
		expect(shortHash('abc')).not.toBe(shortHash('abd'));
	});
});

describe('reel answers', () => {
	const reel: IDataObject = {
		id: 'r_k3j9x0q2m8tz',
		type: 'photo',
		status: 'done',
		stage: 'export',
		next_stage: null,
		next_charge: null,
		title: 'Octopuses',
		estimated_seconds: 31,
		settings: { format: 'vertical' },
		scenes: [
			{
				n: 1,
				voiceover: 'An octopus has nine brains.',
				picture: { source: 'stock', url: 'https://x' },
			},
		],
		preview: { movie: { scenes: [] } },
		video: { url: 'https://v/1.mp4', download_url: 'https://v/1.mp4?dl', duration: 31 },
		movie: { scenes: [] },
		project: 'abc',
		template_id: null,
		credits: { charged: 100, refunded: 0 },
		warnings: [],
		error: null,
		client_data: { row: 1 },
		created_at: 'a',
		updated_at: 'b',
	};

	it('reads the reel out of { success, reel }', () => {
		expect(reelOf({ success: true, reel })).toBe(reel);
		expect(reelOf({ success: true })).toEqual({});
	});

	it('knows when a reel has stopped', () => {
		expect(isReelStopped({ status: 'running' })).toBe(false);
		for (const status of ['waiting', 'done', 'error']) expect(isReelStopped({ status })).toBe(true);
	});

	it('simplifies to the fields a workflow maps, with the scene words kept', () => {
		const simple = simplifyReel(reel);
		expect(simple.url).toBe('https://v/1.mp4');
		expect(simple.scenes).toEqual([{ n: 1, voiceover: 'An octopus has nine brains.' }]);
		expect(simple).not.toHaveProperty('movie');
		expect(simple).not.toHaveProperty('preview');
		expect(simple.credits).toEqual({ charged: 100, refunded: 0 });
	});

	it('has a null url before the video exists', () => {
		expect(simplifyReel({ ...reel, video: null }).url).toBeNull();
	});
});

describe('dropdowns from GET /v2/reels/options', () => {
	it('labels formats with their size', () => {
		expect(buildReelFormatOptions(OPTIONS, 'photo')).toEqual([
			{ name: 'Vertical (1080x1920)', value: 'vertical' },
			{ name: 'Horizontal (1920x1080)', value: 'horizontal' },
			{ name: 'Square (1080x1080)', value: 'square' },
		]);
		expect(buildReelFormatOptions(OPTIONS, 'motion')).toHaveLength(2);
	});

	it('puts Auto first in the languages', () => {
		const languages = buildReelLanguageOptions(OPTIONS, 'photo');
		expect(languages[0].value).toBe('auto');
		expect(languages.slice(1)).toEqual([
			{ name: 'English', value: 'en' },
			{ name: 'Spanish', value: 'es' },
		]);
	});

	it('lists the styles of the selected type', () => {
		expect(buildReelStyleOptions(OPTIONS, 'photo').map((o) => o.value)).toEqual([
			'auto',
			'watercolour',
		]);
		expect(buildReelStyleOptions(OPTIONS, 'motion').map((o) => o.value)).toEqual([
			'auto',
			'paper-cut',
		]);
	});

	it('offers only Auto as a motion style when motion reels are closed to this key', () => {
		const photoOnly: IDataObject = { ...OPTIONS };
		delete photoOnly.motion;
		expect(buildReelStyleOptions(photoOnly, 'motion')).toEqual([{ name: 'Auto', value: 'auto' }]);
		// The lists both types share fall back to the photo ones.
		expect(buildReelLanguageOptions(photoOnly, 'motion')).toHaveLength(3);
	});

	it('names each music track with its group and mood', () => {
		const music = buildReelMusicOptions(OPTIONS, 'photo');
		expect(music[0]).toEqual({ name: 'Chosen by the topic', value: 'auto' });
		expect(music[2]).toEqual({
			name: 'Ramp it up (Upbeat & pop)',
			value: 'mixkit-69-ramp-it-up',
			description: 'Energetic, a clear build',
		});
	});

	it('describes the subtitle styles', () => {
		const subtitles = buildReelSubtitleOptions(OPTIONS, 'photo');
		expect(subtitles.map((o) => o.value)).toEqual(['none', 'classic', 'boxed-word']);
		expect(subtitles[2].name).toBe('Boxed word');
		expect(subtitles[2].description).toBeTruthy();
	});

	it('lists where the pictures come from, with the API descriptions', () => {
		expect(buildReelPictureOptions(OPTIONS)).toEqual([
			{
				name: 'Auto',
				value: 'auto',
				description: 'Stock photos or illustrations, chosen by the topic.',
			},
			{
				name: 'Illustrations',
				value: 'illustrations',
				description: 'Illustrations, drawn in one style for the whole video.',
			},
		]);
	});

	it('humanizes ids', () => {
		expect(humanize('classic-one-word')).toBe('Classic one word');
	});
});

describe('toVoiceSearchItem', () => {
	it('names a voice with its language, accent, gender and provider, and links its sample', () => {
		expect(
			toVoiceSearchItem({
				id: 'UgBBYS2sOqTuMpoF3BR0',
				provider: 'elevenlabs',
				name: 'Mark - Natural Conversations',
				short_name: 'Mark',
				language_name: 'English',
				accent: 'american',
				gender: 'male',
				preview_url: 'https://storage.example.com/mark.mp3',
			}),
		).toEqual({
			name: 'Mark - Natural Conversations (English, american, male, ElevenLabs)',
			value: 'UgBBYS2sOqTuMpoF3BR0',
			url: 'https://storage.example.com/mark.mp3',
		});
	});

	it('skips a voice without an id', () => {
		expect(toVoiceSearchItem({ name: 'x' })).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Operations, driven through a fake IExecuteFunctions
// ---------------------------------------------------------------------------

interface Call {
	method: string;
	url: string;
	body?: IDataObject;
}

function fakeContext(params: IDataObject, answers: Array<IDataObject | Error>) {
	const calls: Call[] = [];
	const context = {
		getNode: () => ({
			name: 'JSON2Video',
			type: 'json2Video',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		getExecutionId: () => '5150',
		getWorkflowDataProxy: () => ({ $thisRunIndex: 0 }),
		getNodeParameter: (name: string, _itemIndex: number, fallback?: unknown) =>
			name in params ? params[name] : fallback,
		helpers: {
			httpRequestWithAuthentication: async (_credential: string, options: IDataObject) => {
				calls.push({
					method: String(options.method),
					url: String(options.url),
					body: options.body as IDataObject,
				});
				const answer = answers.shift();
				if (answer === undefined) throw new Error('no answer left');
				if (answer instanceof Error) throw answer;
				return answer;
			},
		},
	};
	return { context: context as unknown as IExecuteFunctions, calls };
}

const reelAnswer = (status: string, extra: IDataObject = {}): IDataObject => ({
	success: true,
	reel: { id: 'r_k3j9x0q2m8tz', type: 'photo', status, stage: 'export', ...extra },
});

describe('Reel operations', () => {
	const createParams: IDataObject = {
		type: 'photo',
		source: 'idea',
		idea: 'Octopuses',
		voice: '',
		options: {},
		simplify: true,
		waitOptions: {},
	};

	it('Create posts once, with a client_request_id, and returns the reel', async () => {
		const { context, calls } = fakeContext(createParams, [reelAnswer('running')]);
		const [item] = await executeReelOperation.call(context, 'create', 0);

		expect(calls).toHaveLength(1);
		expect(calls[0].method).toBe('POST');
		expect(calls[0].url).toBe('https://api.json2video.com/v2/reels');
		expect(calls[0].body).toMatchObject({ type: 'photo', idea: 'Octopuses' });
		expect(calls[0].body?.client_request_id).toMatch(/^n8n-5150-0-0-[0-9a-f]{8}$/);
		expect(item.json.id).toBe('r_k3j9x0q2m8tz');
	});

	it('Create with Dry Run returns the estimate as it is; Create and Wait never sends it', async () => {
		const estimate = { success: true, dry_run: true, credits: 100, estimated_seconds: 30 };
		const dry = fakeContext({ ...createParams, options: { dryRun: true } }, [estimate]);
		const [item] = await executeReelOperation.call(dry.context, 'create', 0);
		expect(dry.calls[0].body?.dry_run).toBe(true);
		expect(item.json).toEqual(estimate);

		const wait = fakeContext({ ...createParams, options: { dryRun: true } }, [
			reelAnswer('done', { video: { url: 'https://v/1.mp4' } }),
		]);
		await executeReelOperation.call(wait.context, 'createAndWait', 0);
		expect(wait.calls[0].body?.dry_run).toBeUndefined();
	});

	it('Create and Wait polls until done and returns the simplified reel', async () => {
		const { context, calls } = fakeContext(createParams, [
			reelAnswer('running'),
			reelAnswer('running'),
			reelAnswer('done', { video: { url: 'https://v/1.mp4' } }),
		]);
		const [item] = await executeReelOperation.call(context, 'createAndWait', 0);

		expect(calls.map((c) => c.method)).toEqual(['POST', 'GET', 'GET']);
		expect(calls[1].url).toBe('https://api.json2video.com/v2/reels/r_k3j9x0q2m8tz');
		expect(item.json.status).toBe('done');
		expect(item.json.url).toBe('https://v/1.mp4');
	});

	it('Create and Wait makes no poll when the API returns a reel that already stopped', async () => {
		const { context, calls } = fakeContext(createParams, [
			reelAnswer('waiting', { stage: 'script' }),
		]);
		const [item] = await executeReelOperation.call(context, 'createAndWait', 0);

		expect(calls).toHaveLength(1);
		expect(item.json.status).toBe('waiting');
	});

	it('Create and Wait fails on a failed reel, with the API message and the reel id', async () => {
		const { context } = fakeContext(createParams, [
			reelAnswer('running'),
			reelAnswer('error', {
				error: { code: 'voice_failed', message: 'The voice could not be made.' },
			}),
		]);

		const error = await executeReelOperation.call(context, 'createAndWait', 0).catch((e) => e);
		expect(error.message).toBe('The voice could not be made.');
		expect(error.description).toContain('voice_failed');
		expect(getAttachedReelId(error)).toBe('r_k3j9x0q2m8tz');
	});

	it('Create and Wait returns the failed reel when Fail On Reel Error is off', async () => {
		const { context } = fakeContext({ ...createParams, waitOptions: { failOnError: false } }, [
			reelAnswer('error', { error: { code: 'internal', message: 'x' } }),
		]);
		const [item] = await executeReelOperation.call(context, 'createAndWait', 0);
		expect(item.json.status).toBe('error');
	});

	it('Create and Wait survives transient poll failures', async () => {
		const transient = Object.assign(new Error('socket hang up'), { statusCode: 502 });
		const { context, calls } = fakeContext(createParams, [
			reelAnswer('running'),
			transient,
			transient,
			reelAnswer('done'),
		]);
		const [item] = await executeReelOperation.call(context, 'createAndWait', 0);
		expect(calls).toHaveLength(4);
		expect(item.json.status).toBe('done');
	});

	it('Create and Wait stops at once on a 4xx while polling, with the reel id', async () => {
		const notFound = Object.assign(new Error('No such reel on this account.'), {
			statusCode: 404,
		});
		const { context, calls } = fakeContext(createParams, [
			reelAnswer('running'),
			notFound,
			reelAnswer('done'),
		]);

		const error = await executeReelOperation.call(context, 'createAndWait', 0).catch((e) => e);
		expect(error.message).toMatch(/404/);
		expect(getAttachedReelId(error)).toBe('r_k3j9x0q2m8tz');
		expect(calls).toHaveLength(2);
	});

	it('Create and Wait times out with the reel id, so the paid reel is not lost', async () => {
		let now = 0;
		const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 400_000));
		try {
			const { context, calls } = fakeContext({ ...createParams, waitOptions: { timeout: 30 } }, [
				reelAnswer('running'),
			]);

			const error = await executeReelOperation.call(context, 'createAndWait', 0).catch((e) => e);
			expect(error.message).toBe('Timed out after 30s waiting for reel r_k3j9x0q2m8tz');
			expect(error.description).toContain('Reel: Get');
			expect(getAttachedReelId(error)).toBe('r_k3j9x0q2m8tz');
			expect(calls).toHaveLength(1);
		} finally {
			clock.mockRestore();
		}
	});

	it('Get validates the id before any request', async () => {
		const { context, calls } = fakeContext({ reelId: '' }, []);
		await expect(executeReelOperation.call(context, 'get', 0)).rejects.toThrow(/required/);
		expect(calls).toHaveLength(0);
	});

	it('Get returns the raw reel when Simplify is off', async () => {
		const { context } = fakeContext({ reelId: 'r_k3j9x0q2m8tz', simplify: false }, [
			reelAnswer('done', { movie: { scenes: [] } }),
		]);
		const [item] = await executeReelOperation.call(context, 'get', 0);
		expect(item.json.movie).toEqual({ scenes: [] });
	});

	it('Continue posts the step to stop after, then waits', async () => {
		const { context, calls } = fakeContext(
			{
				reelId: 'r_k3j9x0q2m8tz',
				stopAfter: 'export',
				wait: true,
				simplify: true,
				waitOptions: {},
			},
			[reelAnswer('running', { stage: 'storyboard' }), reelAnswer('done')],
		);
		const [item] = await executeReelOperation.call(context, 'continue', 0);

		expect(calls[0]).toMatchObject({
			method: 'POST',
			url: 'https://api.json2video.com/v2/reels/r_k3j9x0q2m8tz/continue',
			body: { until: 'export' },
		});
		expect(calls[1].method).toBe('GET');
		expect(item.json.status).toBe('done');
	});

	it('Continue returns at once when Wait for Result is off', async () => {
		const { context, calls } = fakeContext(
			{ reelId: 'r_k3j9x0q2m8tz', stopAfter: 'storyboard', wait: false, simplify: true },
			[reelAnswer('running', { stage: 'storyboard' })],
		);
		const [item] = await executeReelOperation.call(context, 'continue', 0);
		expect(calls).toHaveLength(1);
		expect(item.json.status).toBe('running');
	});
});
