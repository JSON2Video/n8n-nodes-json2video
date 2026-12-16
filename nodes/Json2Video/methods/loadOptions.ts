import type { IDataObject, ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';

import { buildFileOptions, buildFolderOptions, toListFolderPath } from '../helpers/media';
import {
	buildReelFontOptions,
	buildReelFormatOptions,
	buildReelLanguageOptions,
	buildReelMusicOptions,
	buildReelPictureOptions,
	buildReelStyleOptions,
	buildReelSubtitleOptions,
} from '../helpers/reel';
import { collectSortedTags } from '../helpers/template';
import { json2VideoApiRequest } from '../transport';

/** Cap what a dropdown renders so a big Drive cannot freeze the parameter panel. */
const MAX_FILE_OPTIONS = 100;

/**
 * "Template Tag" dropdown (Appendix C): the union of every tag across the
 * account's templates, deduplicated and sorted. Backs Template: Get Many →
 * Additional Options → Tag.
 *
 * Degrades gracefully: an expired key, a key whose role is too low, or a
 * transient failure returns an empty list instead of breaking the parameter
 * panel.
 */
export async function getTemplateTags(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	try {
		const response = await json2VideoApiRequest.call(this, 'GET', '/templates');
		const templates = Array.isArray(response.templates)
			? (response.templates as IDataObject[])
			: [];

		return collectSortedTags(templates).map((tag) => ({ name: tag, value: tag }));
	} catch {
		return [];
	}
}

/**
 * "Folder" dropdown (Appendix C, "Media Folder"): every folder in the Drive, from
 * `GET /media/folder?tree=true`, labelled with its file count.
 *
 * The root folder's value is the empty string — what every write endpoint
 * expects — even though the tree reports it as `/`.
 *
 * Degrades gracefully: an empty list never breaks the parameter panel, and any
 * folder can still be typed in through an expression.
 */
export async function getMediaFolders(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	try {
		const response = await json2VideoApiRequest.call(this, 'GET', '/media/folder', {
			qs: { tree: true },
		});
		const tree = Array.isArray(response.tree) ? (response.tree as IDataObject[]) : [];

		return buildFolderOptions(tree);
	} catch {
		return [];
	}
}

/**
 * Files of the folder currently selected in the `folder` parameter
 * (`loadOptionsDependsOn: ['folder']`), from
 * `GET /media/folder?path=<folder>&page_size=100`.
 */
async function loadMediaFiles(
	context: ILoadOptionsFunctions,
	valueMode: 'path' | 'name',
): Promise<INodePropertyOptions[]> {
	try {
		const folder = context.getCurrentNodeParameter('folder');

		const response = await json2VideoApiRequest.call(context, 'GET', '/media/folder', {
			qs: { path: toListFolderPath(folder), page: 0, page_size: MAX_FILE_OPTIONS },
		});

		const files = Array.isArray(response.files) ? (response.files as IDataObject[]) : [];

		return buildFileOptions(files.slice(0, MAX_FILE_OPTIONS), valueMode);
	} catch {
		return [];
	}
}

/**
 * "File" dropdown for Storage: Get File — the value is the full
 * `folder/name` path, because `GET /media/file` addresses files by `path`.
 */
export async function getMediaFiles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadMediaFiles(this, 'path');
}

/**
 * "File" dropdown for Storage: Move File and Storage: Delete File — the value
 * is the bare file name, because those endpoints take `name` plus a separate
 * `folder` (Appendix B / B12).
 */
export async function getMediaFileNames(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return await loadMediaFiles(this, 'name');
}

/**
 * Loads `GET /v2/reels/options` and builds one Reel dropdown from it, for the
 * reel type selected in the form. Degrades to an empty list like every other
 * dropdown here: any value can still be set through an expression.
 */
async function loadReelOptions(
	context: ILoadOptionsFunctions,
	build: (options: IDataObject, type: string) => INodePropertyOptions[],
): Promise<INodePropertyOptions[]> {
	try {
		const type = String(context.getCurrentNodeParameter('type') ?? 'photo');
		const options = await json2VideoApiRequest.call(context, 'GET', '/reels/options');
		return build(options, type);
	} catch {
		return [];
	}
}

/** Reel "Format" dropdown: vertical, horizontal, square (photo reels). */
export async function getReelFormats(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelFormatOptions);
}

/** Reel "Font" dropdown of Subtitle Settings: the fonts of the subtitles. */
export async function getReelFonts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelFontOptions);
}

/** Reel "Language" dropdown: Auto, then every language of the reels. */
export async function getReelLanguages(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelLanguageOptions);
}

/** Reel "Music" dropdown: Auto, No music, then the catalogue's tracks. */
export async function getReelMusic(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelMusicOptions);
}

/** Reel "Pictures" dropdown (photo reels): auto, stock, illustrations, photos. */
export async function getReelPictures(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, (options) => buildReelPictureOptions(options));
}

/** Reel "Style" dropdown: the styles of the selected reel type. */
export async function getReelStyles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelStyleOptions);
}

/** Reel "Subtitles" dropdown: none and the subtitle styles. */
export async function getReelSubtitles(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return await loadReelOptions(this, buildReelSubtitleOptions);
}
