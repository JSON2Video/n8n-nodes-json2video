import type { IDataObject, INodeListSearchItems, INodePropertyOptions } from 'n8n-workflow';

import { keyValuePairsToObject } from './movie';

// Pure logic of the Reel resource (`/v2/reels`), kept free of the n8n runtime
// so it can be unit-tested. A reel is a short narrated video made from an idea
// or a script: scenes, a voice-over, music and subtitles. Two types:
//   photo  — pictures that slowly move: stock photos, illustrations drawn in one
//            style for the whole video, or the user's own photos
//   motion — every scene designed and animated in one style
// A reel is made in steps (script → storyboard → animate → export); `until`
// says where it stops and waits, and `POST /v2/reels/{id}/continue` goes on.
//
// Wording rule for every user-visible string: "illustrations", never "AI".

export const REEL_TYPES = ['photo', 'motion'] as const;
export type ReelType = (typeof REEL_TYPES)[number];

export const REEL_STEPS = ['script', 'storyboard', 'animate', 'export'] as const;

/** `status` values of a reel. `running` is the only one that is not a stop. */
export const REEL_STATUSES = ['running', 'waiting', 'done', 'error'] as const;

/** The API keeps `client_request_id` up to this many characters. */
export const MAX_CLIENT_REQUEST_ID_LENGTH = 64;

/** A motion reel takes about ten minutes, so the wait defaults to 20. */
export const DEFAULT_REEL_TIMEOUT_SECONDS = 1200;

/** Fields the API accepts for photo reels only. Dropped from a motion reel. */
const PHOTO_ONLY_FIELDS = [
	'photos',
	'pictures',
	'hook',
	'hook_color',
	'hook_background',
	'emojis',
	'brand',
	'save_as_template',
] as const;

/** The credit the API asks everyone who publishes a reel with emojis to give. */
export const EMOJI_CREDIT = 'Animated emoji: Noto Emoji Animation by Google, CC BY 4.0';

/**
 * The Subtitle Settings collection: n8n parameter name → `subtitle_settings`
 * key of the API (the names the subtitles element has in a movie JSON).
 */
export const SUBTITLE_SETTING_KEYS = {
	fontFamily: 'font-family',
	fontWeight: 'font-weight',
	fontSize: 'font-size',
	allCaps: 'all-caps',
	maxWordsPerLine: 'max-words-per-line',
	wordColor: 'word-color',
	lineColor: 'line-color',
	boxColor: 'box-color',
	outlineColor: 'outline-color',
	outlineWidth: 'outline-width',
	shadowColor: 'shadow-color',
	shadowOffset: 'shadow-offset',
	shadowBlur: 'shadow-blur',
	position: 'position',
} as const;

const NUMERIC_SUBTITLE_SETTINGS = new Set([
	'fontWeight',
	'fontSize',
	'maxWordsPerLine',
	'outlineWidth',
	'shadowOffset',
	'shadowBlur',
]);

/**
 * The `subtitle_settings` object from the Subtitle Settings collection: only
 * what the user added, under the API's own names. `undefined` when nothing was
 * added, so the reel keeps its usual look. Both reel types take it.
 */
export function buildSubtitleSettings(settings: unknown): IDataObject | undefined {
	if (typeof settings !== 'object' || settings === null) return undefined;
	const out: IDataObject = {};
	for (const [name, apiKey] of Object.entries(SUBTITLE_SETTING_KEYS)) {
		const value = (settings as IDataObject)[name];
		if (value === undefined || value === null || value === '') continue;
		if (name === 'allCaps') {
			out[apiKey] = value === true;
		} else if (NUMERIC_SUBTITLE_SETTINGS.has(name)) {
			out[apiKey] = Number(value);
		} else {
			out[apiKey] = String(value).trim();
		}
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed === '' ? undefined : trimmed;
}

/** Validates the Reel Type parameter. */
export function toReelType(value: unknown): ReelType {
	const type = typeof value === 'string' ? value.trim().toLowerCase() : '';
	if ((REEL_TYPES as readonly string[]).includes(type)) return type as ReelType;
	throw new Error(`Reel Type must be "photo" or "motion", not "${String(value)}".`);
}

/**
 * A reel ID as sent by the user. IDs are opaque (`r_…` for reels made through
 * the API, `c_…` for older Reel Studio videos), so only emptiness and
 * characters that would break the URL path are checked.
 */
export function validateReelId(value: unknown): string {
	const id = typeof value === 'string' ? value.trim() : '';
	if (id === '') {
		throw new Error('Reel ID is required: use the "id" returned by Reel: Create.');
	}
	if (!/^[A-Za-z0-9_-]+$/.test(id)) {
		throw new Error(`"${id}" is not a reel ID. Reel IDs look like r_k3j9x0q2m8tz.`);
	}
	return id;
}

/**
 * The user's photo URLs, from either a list (an expression that returns an
 * array) or a text with one URL per line or comma-separated.
 */
export function parsePhotoUrls(value: unknown): string[] {
	const parts: unknown[] = Array.isArray(value)
		? value
		: typeof value === 'string'
			? value.split(/[\s,]+/)
			: [];

	const urls: string[] = [];
	for (const part of parts) {
		const url = nonEmptyString(part);
		if (url === undefined) continue;
		if (!/^https:\/\/\S+$/i.test(url)) {
			throw new Error(`Photo "${url}" is not an https URL.`);
		}
		urls.push(url);
	}
	return urls;
}

/**
 * The script as the API takes it: a text (split into scenes at sentence ends)
 * or a list of texts (one scene each). With `onePerLine`, each non-empty line
 * is a scene. An expression that returns an array is sent as one scene per item.
 */
export function toScript(value: unknown, onePerLine: boolean): string | string[] {
	if (Array.isArray(value)) {
		const scenes = value.map((scene) => String(scene ?? '').trim()).filter((scene) => scene !== '');
		if (scenes.length === 0) throw new Error('Script has no words.');
		return scenes;
	}

	const text = nonEmptyString(value);
	if (text === undefined) throw new Error('Script is required: the narration, read word for word.');

	if (!onePerLine) return text;

	const lines = text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== '');
	return lines.length > 1 ? lines : text;
}

export interface ReelFormInput {
	type: unknown;
	source: unknown;
	idea?: unknown;
	script?: unknown;
	/** The voice ID or name; empty for the default voice. */
	voice?: unknown;
	/** The Options collection. */
	options: IDataObject;
	/** The Subtitle Settings collection. */
	subtitleSettings?: IDataObject;
}

/**
 * Builds the `POST /v2/reels` body from the node's form. Only the fields the
 * user set are sent, so the API's defaults apply to the rest. Photo-only
 * fields are dropped from a motion reel: a value left in the collection after
 * switching the type must not turn into a refused request.
 */
export function buildReelRequestBody(input: ReelFormInput): IDataObject {
	const type = toReelType(input.type);
	const options = input.options ?? {};
	const body: IDataObject = { type };

	if (input.source === 'script') {
		body.script = toScript(input.script, options.onePerLine === true);
	} else {
		const idea = nonEmptyString(input.idea);
		if (idea === undefined) {
			throw new Error('Idea is required: the topic or a short brief of the video.');
		}
		body.idea = idea;
	}

	const voice = nonEmptyString(input.voice);
	if (voice !== undefined) body.voice = voice;

	const until = nonEmptyString(options.stopAfter);
	if (until !== undefined && until !== 'export') body.until = until;

	const format = nonEmptyString(options.format);
	if (format !== undefined) body.format = format;

	if (options.length !== undefined && options.length !== null && options.length !== '') {
		body.length = Number(options.length);
	}

	const language = nonEmptyString(options.language);
	if (language !== undefined && language !== 'auto') body.language = language;

	const style = nonEmptyString(options.style);
	if (style !== undefined) body.style = style;

	// A URL typed in Music URL wins over the catalogue track.
	const musicUrl = nonEmptyString(options.musicUrl);
	const music = musicUrl ?? nonEmptyString(options.music);
	if (music !== undefined) body.music = music;

	const subtitles = nonEmptyString(options.subtitles);
	if (subtitles !== undefined) body.subtitles = subtitles;

	const subtitleSettings = buildSubtitleSettings(input.subtitleSettings);
	if (subtitleSettings !== undefined) body.subtitle_settings = subtitleSettings;

	if (type === 'photo') {
		const pictures = nonEmptyString(options.pictures);
		if (pictures !== undefined) body.pictures = pictures;

		const photos = parsePhotoUrls(options.photos);
		if (photos.length > 0) body.photos = photos;

		if (options.hook !== undefined) {
			const hook = nonEmptyString(options.hook);
			if (hook !== undefined) body.hook = hook;
		}

		// The colors of the opening title; empty = the API's (dark letters on yellow).
		const hookColor = nonEmptyString(options.hookColor);
		if (hookColor !== undefined) body.hook_color = hookColor;
		const hookBackground = nonEmptyString(options.hookBackground);
		if (hookBackground !== undefined) body.hook_background = hookBackground;

		// Sent whenever the option was added (even "none"): the API's default may change.
		const emojis = nonEmptyString(options.emojis);
		if (emojis !== undefined) body.emojis = emojis;

		if (options.brand === true) body.brand = true;

		if (options.saveAsTemplate === true) {
			const name = nonEmptyString(options.templateName);
			body.save_as_template = name === undefined ? true : { name };
		}
	}

	if (options.dryRun === true) body.dry_run = true;

	const webhook = nonEmptyString(options.webhookUrl);
	if (webhook !== undefined) body.webhook = webhook;

	const clientData = keyValuePairsToObject(options.clientData, 'data');
	if (Object.keys(clientData).length > 0) body.client_data = clientData;

	const clientRequestId = nonEmptyString(options.clientRequestId);
	if (clientRequestId !== undefined) body.client_request_id = clientRequestId;

	if (type === 'motion') {
		for (const field of PHOTO_ONLY_FIELDS) delete body[field];
	}

	return body;
}

/** 32-bit FNV-1a, as 8 hex characters. Enough to tell two request bodies apart. */
export function shortHash(text: string): string {
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * The `client_request_id` sent when the user sets none. The API returns the
 * same reel for the same ID within 24 hours and never charges twice, so this
 * is what makes n8n's "Retry On Fail" safe: a retry of the same node, in the
 * same execution, on the same item, with the same body, gets the same ID.
 *
 * - The run index keeps loop iterations (Loop Over Items) apart: item 0 of the
 *   second batch is not item 0 of the first.
 * - The body hash keeps two different reels apart even if everything else
 *   matches, so the API never answers `409 idempotency_conflict` to the node.
 */
export function defaultClientRequestId(
	executionId: string,
	runIndex: number,
	itemIndex: number,
	body: IDataObject,
): string {
	const execution =
		String(executionId ?? '')
			.replace(/[^A-Za-z0-9-]/g, '')
			.slice(-24) || 'manual';
	const id = `n8n-${execution}-${runIndex}-${itemIndex}-${shortHash(JSON.stringify(body))}`;
	return id.slice(0, MAX_CLIENT_REQUEST_ID_LENGTH);
}

/** The reel object of a `/v2/reels/{id}` answer (`{ success, reel }`). */
export function reelOf(response: IDataObject): IDataObject {
	const reel = response.reel;
	return typeof reel === 'object' && reel !== null && !Array.isArray(reel)
		? (reel as IDataObject)
		: {};
}

/** Whether the reel stopped: waiting at its `until` step, done, or failed. */
export function isReelStopped(reel: IDataObject): boolean {
	return reel.status === 'waiting' || reel.status === 'done' || reel.status === 'error';
}

/**
 * The reel without its heavy parts: the movie JSON behind a photo reel, the
 * browser preview and the per-scene pictures and voice clips. Each scene keeps
 * its number and its words, which is what an approval step (stop after the
 * script) needs. `url` is the video's URL, lifted to the top for mapping.
 */
export function simplifyReel(reel: IDataObject): IDataObject {
	const video =
		typeof reel.video === 'object' && reel.video !== null ? (reel.video as IDataObject) : null;
	const scenes = Array.isArray(reel.scenes)
		? (reel.scenes as IDataObject[]).map((scene) => ({ n: scene.n, voiceover: scene.voiceover }))
		: [];

	return {
		id: reel.id,
		type: reel.type,
		status: reel.status,
		stage: reel.stage,
		next_stage: reel.next_stage ?? null,
		next_charge: reel.next_charge ?? null,
		title: reel.title ?? null,
		url: video?.url ?? null,
		estimated_seconds: reel.estimated_seconds ?? null,
		video,
		scenes,
		settings: reel.settings ?? null,
		project: reel.project ?? null,
		template_id: reel.template_id ?? null,
		credits: reel.credits ?? null,
		warnings: reel.warnings ?? [],
		error: reel.error ?? null,
		client_data: reel.client_data ?? null,
		created_at: reel.created_at,
		updated_at: reel.updated_at,
	};
}

// ---------------------------------------------------------------------------
// Dropdowns, from GET /v2/reels/options
// ---------------------------------------------------------------------------

function listOf(value: unknown): IDataObject[] {
	return Array.isArray(value)
		? (value as unknown[]).filter((v): v is IDataObject => typeof v === 'object' && v !== null)
		: [];
}

/**
 * The choices of one reel type. Motion choices are listed only to API keys
 * that may make motion reels; otherwise the photo lists stand in for the
 * choices both types share (formats aside).
 */
function typeChoices(options: IDataObject, type: string): IDataObject {
	const own = options[type];
	if (typeof own === 'object' && own !== null) return own as IDataObject;
	const photo = options.photo;
	return typeof photo === 'object' && photo !== null ? (photo as IDataObject) : {};
}

/** "boxed-word" → "Boxed word". */
export function humanize(id: string): string {
	const words = id.replace(/[-_]+/g, ' ').trim();
	return words === '' ? id : words[0].toUpperCase() + words.slice(1);
}

export function buildReelFormatOptions(options: IDataObject, type: string): INodePropertyOptions[] {
	return listOf(typeChoices(options, type).formats).map((format) => {
		const id = String(format.id);
		const size =
			format.width !== undefined && format.height !== undefined
				? ` (${String(format.width)}x${String(format.height)})`
				: '';
		return { name: `${humanize(id)}${size}`, value: id };
	});
}

export function buildReelLanguageOptions(
	options: IDataObject,
	type: string,
): INodePropertyOptions[] {
	const languages = listOf(typeChoices(options, type).languages).map((language) => ({
		name: String(language.name ?? language.code),
		value: String(language.code),
	}));
	return [
		{
			name: 'Auto',
			value: 'auto',
			description: 'The language of the idea or the script',
		},
		...languages,
	];
}

export function buildReelStyleOptions(options: IDataObject, type: string): INodePropertyOptions[] {
	const own = options[type];
	// A closed motion type has no style list of its own: only "auto" is safe.
	if (type !== 'photo' && (typeof own !== 'object' || own === null)) {
		return [{ name: 'Auto', value: 'auto' }];
	}
	return listOf(typeChoices(options, type).styles).map((style) => ({
		name: String(style.name ?? humanize(String(style.id))),
		value: String(style.id),
	}));
}

export function buildReelMusicOptions(options: IDataObject, type: string): INodePropertyOptions[] {
	const choices = typeChoices(options, type);
	const groups = new Map(
		listOf(choices.music_groups).map((group) => [
			String(group.id),
			String(group.label ?? group.id),
		]),
	);

	return listOf(choices.music).map((track) => {
		const id = String(track.id);
		const label = String(track.label ?? id);
		const group =
			track.group !== undefined && track.group !== null
				? groups.get(String(track.group))
				: undefined;
		const option: INodePropertyOptions = {
			name: group === undefined ? label : `${label} (${group})`,
			value: id,
		};
		if (typeof track.mood === 'string' && track.mood !== '') option.description = track.mood;
		return option;
	});
}

const SUBTITLE_DESCRIPTIONS: Record<string, string> = {
	none: 'No subtitles',
	classic: 'One line at a time',
	'classic-progressive': 'One line at a time, the words appearing as they are said',
	'classic-one-word': 'One word at a time',
	'boxed-line': 'One line at a time, the word being said in a box',
	'boxed-word': 'A few words at a time, the word being said in a box',
};

export function buildReelSubtitleOptions(
	options: IDataObject,
	type: string,
): INodePropertyOptions[] {
	const ids = Array.isArray(typeChoices(options, type).subtitles)
		? (typeChoices(options, type).subtitles as unknown[]).map(String)
		: [];
	return ids.map((id) => {
		const option: INodePropertyOptions = { name: humanize(id), value: id };
		if (SUBTITLE_DESCRIPTIONS[id] !== undefined) option.description = SUBTITLE_DESCRIPTIONS[id];
		return option;
	});
}

/** The fonts subtitles can use (`subtitle_settings.fonts` of the options), with the weights each one has. */
export function buildReelFontOptions(options: IDataObject, type: string): INodePropertyOptions[] {
	const settings = typeChoices(options, type).subtitle_settings;
	const fonts =
		typeof settings === 'object' && settings !== null ? listOf((settings as IDataObject).fonts) : [];
	return fonts.flatMap((font) => {
		const family = nonEmptyString(font.family);
		if (family === undefined) return [];
		const weights = Array.isArray(font.weights) ? (font.weights as unknown[]).map(String) : [];
		const option: INodePropertyOptions = { name: family, value: family };
		if (weights.length > 0) option.description = `Weights: ${weights.join(', ')}`;
		return [option];
	});
}

export function buildReelPictureOptions(options: IDataObject): INodePropertyOptions[] {
	return listOf(typeChoices(options, 'photo').pictures).map((picture) => {
		const id = String(picture.id);
		const option: INodePropertyOptions = { name: humanize(id), value: id };
		if (typeof picture.description === 'string') option.description = picture.description;
		return option;
	});
}

// ---------------------------------------------------------------------------
// Voices, from GET /v2/voices
// ---------------------------------------------------------------------------

const PROVIDER_NAMES: Record<string, string> = { elevenlabs: 'ElevenLabs', azure: 'Azure' };

/** One voice of the catalogue as a resource locator entry. */
export function toVoiceSearchItem(voice: IDataObject): INodeListSearchItems | undefined {
	const id = nonEmptyString(voice.id);
	if (id === undefined) return undefined;

	// The full name ("Mark - Natural Conversations"), not the short one: several
	// voices share a short name ("Mark"), and the list must tell them apart.
	const name = nonEmptyString(voice.name) ?? nonEmptyString(voice.short_name) ?? id;
	const details = [
		nonEmptyString(voice.language_name) ?? nonEmptyString(voice.language),
		nonEmptyString(voice.accent),
		nonEmptyString(voice.gender),
		PROVIDER_NAMES[String(voice.provider)] ?? nonEmptyString(voice.provider),
	].filter((detail): detail is string => detail !== undefined);

	const item: INodeListSearchItems = {
		name: details.length > 0 ? `${name} (${details.join(', ')})` : name,
		value: id,
	};
	const preview = nonEmptyString(voice.preview_url);
	if (preview !== undefined && /^https:\/\//i.test(preview)) item.url = preview;
	return item;
}
