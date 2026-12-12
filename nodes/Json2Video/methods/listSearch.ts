import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchItems,
	INodeListSearchResult,
} from 'n8n-workflow';

import { toVoiceSearchItem } from '../helpers/reel';
import { json2VideoApiRequest } from '../transport';

/** Cap what is rendered so an account with thousands of templates stays usable. */
const MAX_RESULTS = 200;

/** Voices per page of the Voice list (the catalogue has about 25,000). */
const VOICE_PAGE_SIZE = 50;

/**
 * Searches the voice catalogue (`GET /v2/voices`) for the Reel Voice resource
 * locator, one page at a time.
 *
 * - The search box is the catalogue's own word search (name, language, accent…).
 * - When the reel's Language option is set, only voices of that language show.
 * - A motion reel speaks with ElevenLabs voices only, and may have no voice:
 *   "No voice (words on screen)" heads its list.
 *
 * Degrades gracefully like the template search: "By ID or Name" always works.
 */
export async function searchVoices(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	let type = 'photo';
	let language = '';
	try {
		type = String(this.getCurrentNodeParameter('type') ?? 'photo');
		const options = this.getCurrentNodeParameter('options') as IDataObject | undefined;
		if (typeof options?.language === 'string' && options.language !== 'auto') {
			language = options.language;
		}
	} catch {
		// The form is read best-effort: the search still works without it.
	}

	const qs: IDataObject = { limit: VOICE_PAGE_SIZE, facets: false };
	const needle = filter?.trim() ?? '';
	if (needle !== '') qs.q = needle;
	if (/^[a-z]{2,3}$/.test(language)) qs.language = language;
	if (type === 'motion') qs.provider = 'elevenlabs';
	if (paginationToken !== undefined && paginationToken !== '') qs.cursor = paginationToken;

	let response: IDataObject;
	try {
		response = await json2VideoApiRequest.call(this, 'GET', '/voices', { qs });
	} catch {
		return { results: [] };
	}

	const voices = Array.isArray(response.voices) ? (response.voices as IDataObject[]) : [];
	const results: INodeListSearchItems[] = [];

	if (type === 'motion' && qs.cursor === undefined && needle === '') {
		results.push({ name: 'No Voice (Words on Screen)', value: 'none' });
	}
	for (const voice of voices) {
		const item = toVoiceSearchItem(voice);
		if (item !== undefined) results.push(item);
	}

	const next =
		typeof response.next === 'string' && response.next !== '' ? response.next : undefined;
	return next === undefined ? { results } : { results, paginationToken: next };
}

/**
 * Lists the account's templates for the Template resource locator.
 *
 * Degrades gracefully: an expired key or a key whose role is too low returns an
 * empty list instead of breaking the whole parameter panel — the "By ID" mode
 * always stays available.
 */
export async function searchTemplates(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	let templates: IDataObject[] = [];

	try {
		const response = await json2VideoApiRequest.call(this, 'GET', '/templates');
		templates = Array.isArray(response.templates) ? (response.templates as IDataObject[]) : [];
	} catch {
		return { results: [] };
	}

	const needle = filter?.trim().toLowerCase() ?? '';

	const results: INodeListSearchItems[] = [];
	for (const template of templates) {
		const id = typeof template.id === 'string' ? template.id : undefined;
		if (id === undefined) continue;

		const name = typeof template.name === 'string' && template.name !== '' ? template.name : id;
		const tags = Array.isArray(template.tags)
			? (template.tags as unknown[]).filter((tag): tag is string => typeof tag === 'string')
			: [];

		const label = tags.length > 0 ? `${name} — ${tags.join(', ')}` : name;

		if (
			needle !== '' &&
			!label.toLowerCase().includes(needle) &&
			!id.toLowerCase().includes(needle)
		) {
			continue;
		}

		results.push({ name: label, value: id });
		if (results.length >= MAX_RESULTS) break;
	}

	return { results };
}

/**
 * Lists the curated public template gallery for the "Source Template ID"
 * resource locator on Template: Duplicate (Appendix C, "Library Template").
 *
 * Degrades gracefully the same way `searchTemplates` does: an empty list
 * never breaks the parameter panel, and "By ID" always remains available.
 */
export async function searchLibraryTemplates(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	let templates: IDataObject[] = [];

	try {
		const response = await json2VideoApiRequest.call(this, 'GET', '/templates/library');
		templates = Array.isArray(response.templates) ? (response.templates as IDataObject[]) : [];
	} catch {
		return { results: [] };
	}

	const needle = filter?.trim().toLowerCase() ?? '';

	const results: INodeListSearchItems[] = [];
	for (const template of templates) {
		const id = typeof template.id === 'string' ? template.id : undefined;
		if (id === undefined) continue;

		const name = typeof template.name === 'string' && template.name !== '' ? template.name : id;
		const width = typeof template.width === 'number' ? template.width : undefined;
		const height = typeof template.height === 'number' ? template.height : undefined;

		const label =
			width !== undefined && height !== undefined ? `${name} (${width}x${height})` : name;

		if (
			needle !== '' &&
			!label.toLowerCase().includes(needle) &&
			!id.toLowerCase().includes(needle)
		) {
			continue;
		}

		results.push({ name: label, value: id });
		if (results.length >= MAX_RESULTS) break;
	}

	return { results };
}
