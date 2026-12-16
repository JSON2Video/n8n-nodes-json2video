import type { INodeProperties } from 'n8n-workflow';

// UI definition of the Reel resource (`/v2/reels`). Every description is also
// the prompt an n8n AI Agent reads, so prices, times and ID formats are spelled
// out. Wording rule: pictures are "illustrations", never "AI" anything.

/** Operations that create a reel and therefore share the whole Create form. */
const CREATE_OPERATIONS = ['create', 'createAndWait'];

/** Operations that wait for the reel to stop. */
const WAIT_OPERATIONS = ['createAndWait', 'continue'];

export const reelOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['reel'],
			},
		},
		options: [
			{
				name: 'Continue',
				value: 'continue',
				description:
					'Run the next steps of a reel that stopped after a step (Stop After Step on Create), such as a script waiting for approval. Starting the storyboard charges the reel. Safe to retry: a second call never charges twice.',
				action: 'Continue a reel',
			},
			{
				name: 'Create',
				value: 'create',
				description:
					'Start a reel from an idea or a script and return at once with its ID (starts with r_). The video is made in the background: about a minute for a photo reel, about 10 minutes for a motion reel. Get it with Reel: Get, or a Webhook URL.',
				action: 'Create a reel',
			},
			{
				name: 'Create and Wait',
				value: 'createAndWait',
				description:
					'Make a reel from an idea or a script and wait until it is done, then return it with the video URL, duration and size. A photo reel takes about a minute, a motion reel about 10 minutes.',
				action: 'Create a reel and wait',
			},
			{
				name: 'Get',
				value: 'get',
				description:
					'Get a reel by its ID: status (running, waiting, done or error), the step it is at, its scenes and, once done, the video URL',
				action: 'Get a reel',
			},
		],
		default: 'createAndWait',
	},
];

const createFields: INodeProperties[] = [
	{
		displayName: 'Reel Type',
		name: 'type',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
			},
		},
		options: [
			{
				name: 'Photo Reel',
				value: 'photo',
				description:
					'Scenes with pictures that slowly move: stock photos, illustrations drawn in one style for the whole video, or your own photos. 100 credits, about a minute.',
			},
			{
				name: 'Motion Reel',
				value: 'motion',
				description:
					'Every scene designed and animated in one style. 1,200 credits, about 10 minutes. Paid accounts only.',
			},
		],
		default: 'photo',
		description:
			'The kind of reel. Both are up to 90 seconds with a voice-over, music and subtitles, everything included in the price.',
	},
	{
		displayName: 'Source',
		name: 'source',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
			},
		},
		options: [
			{
				name: 'Idea',
				value: 'idea',
				description: 'A topic or a short brief. JSON2Video writes the script.',
			},
			{
				name: 'Script',
				value: 'script',
				description: 'Your own narration, read word for word: never cut or rewritten',
			},
		],
		default: 'idea',
		description: 'What the reel is made from: an idea, or your own script',
	},
	{
		displayName: 'Idea',
		name: 'idea',
		type: 'string',
		typeOptions: {
			rows: 3,
		},
		required: true,
		default: '',
		placeholder: 'e.g. Why octopuses are smarter than we think',
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
				source: ['idea'],
			},
		},
		description:
			'The topic or a brief of the video, up to 4,000 characters. The script is written in the language set in Options, or in the language of the idea.',
	},
	{
		displayName: 'Script',
		name: 'script',
		type: 'string',
		typeOptions: {
			rows: 6,
		},
		required: true,
		default: '',
		placeholder: 'e.g. An octopus has nine brains. Each arm can taste what it touches.',
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
				source: ['script'],
			},
		},
		description:
			'The narration, read word for word, up to 4,000 characters. It is split into scenes at the end of each sentence (or one scene per line, see Options). An expression that returns a list makes one scene per item, up to 40.',
	},
	{
		displayName: 'Voice',
		name: 'voice',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
			},
		},
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchVoices',
					searchable: true,
				},
			},
			{
				displayName: 'By ID or Name',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. UgBBYS2sOqTuMpoF3BR0',
			},
		],
		description:
			'The voice of the voice-over, from the JSON2Video voice catalogue: search by name, language or accent, and open a voice\'s link to hear it. Leave empty for the default voice, Mark. The list follows the Language option when set. Motion reels use ElevenLabs voices, or "none" for words on screen without a voice.',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: CREATE_OPERATIONS,
			},
		},
		description: 'Settings of the reel. Anything left out takes the default of the reel type.',
		options: [
			{
				displayName: 'Brand',
				name: 'brand',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Whether to use the Brand profile of the account (logo, colors, font and ending call to action). Photo reels only.',
			},
			{
				displayName: 'Client Data',
				name: 'clientData',
				type: 'fixedCollection',
				typeOptions: {
					multipleValues: true,
				},
				placeholder: 'Add Entry',
				default: {},
				description:
					'Key-value pairs sent back as they are in Reel: Get and in the webhook. Use it to carry your own record IDs, such as a sheet row. Up to 2 KB.',
				options: [
					{
						name: 'data',
						displayName: 'Entry',
						values: [
							{
								displayName: 'Name',
								name: 'name',
								type: 'string',
								default: '',
								description: 'Key returned with the reel',
							},
							{
								displayName: 'Value',
								name: 'value',
								type: 'string',
								default: '',
								description: 'Value returned with the reel',
							},
						],
					},
				],
			},
			{
				displayName: 'Client Request ID',
				name: 'clientRequestId',
				type: 'string',
				default: '',
				placeholder: 'e.g. row-1842',
				description:
					'Your own unique ID for this reel, up to 64 characters. The same ID within 24 hours returns the same reel and never charges twice. When empty, the node sends one made from the execution, the item and the request, so Retry On Fail never pays twice.',
			},
			{
				displayName: 'Dry Run',
				name: 'dryRun',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						'/operation': ['create'],
					},
				},
				description:
					'Whether to only check the request and return the estimate (credits and seconds) without making a reel. Free. The result has no reel ID.',
			},
			{
				displayName: 'Emojis',
				name: 'emojis',
				type: 'options',
				options: [
					{ name: 'None', value: 'none', description: 'No emojis' },
					{
						name: 'Some',
						value: 'some',
						description:
							'An animated emoji over the scenes whose line has one clear idea (about a third to half of them)',
					},
					{ name: 'All', value: 'all', description: 'An animated emoji over every scene' },
				],
				default: 'none',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Animated emojis over the scenes. Photo reels only. Animated emoji: Noto Emoji Animation by Google, CC BY 4.0. Whoever publishes the video must give this credit.',
			},
			{
				displayName: 'Format Name or ID',
				name: 'format',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelFormats',
					// A dependency path is read from the node's root parameters ("&" would
					// make it relative to this collection), unlike displayOptions, where a
					// root parameter needs the "/" prefix inside a collection.
					loadOptionsDependsOn: ['type'],
				},
				default: 'vertical',
				description:
					'Vertical (1080x1920, the default), horizontal (1920x1080) or square (1080x1080, photo reels only). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Hook',
				name: 'hook',
				type: 'string',
				default: '',
				placeholder: 'e.g. An octopus has nine brains.',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'A big opening title shown in the first 2 seconds, up to 150 characters. Empty: the first line of the script. "none": no opening title. Photo reels only.',
			},
			{
				displayName: 'Hook Background',
				name: 'hookBackground',
				type: 'color',
				default: '#FFE14D',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Color of the box behind the opening title (Hook). Default yellow, #FFE14D. Photo reels only.',
			},
			{
				displayName: 'Hook Color',
				name: 'hookColor',
				type: 'color',
				default: '#111111',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Color of the letters of the opening title (Hook). Default near-black, #111111. Photo reels only.',
			},
			{
				displayName: 'Language Name or ID',
				name: 'language',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelLanguages',
					// A dependency path is read from the node's root parameters ("&" would
					// make it relative to this collection), unlike displayOptions, where a
					// root parameter needs the "/" prefix inside a collection.
					loadOptionsDependsOn: ['type'],
				},
				default: 'auto',
				description:
					'The language of the voice-over and the subtitles. With an idea, the script is written in it. Auto: the language of the idea or the script. ISO codes such as en or es. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Length',
				name: 'length',
				type: 'number',
				typeOptions: {
					minValue: 15,
					maxValue: 90,
				},
				default: 30,
				description:
					'Target length in seconds, from 15 to 90, when JSON2Video writes the script from an idea. Ignored with a script: the reel is as long as your words.',
			},
			{
				displayName: 'Music Name or ID',
				name: 'music',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelMusic',
					// A dependency path is read from the node's root parameters ("&" would
					// make it relative to this collection), unlike displayOptions, where a
					// root parameter needs the "/" prefix inside a collection.
					loadOptionsDependsOn: ['type'],
				},
				default: 'auto',
				description:
					'The background music: chosen by the topic (Auto), none, or a track of the catalogue. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Music URL',
				name: 'musicUrl',
				type: 'string',
				default: '',
				placeholder: 'e.g. https://example.com/my-track.mp3',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'The https URL of your own music track. Used instead of Music when set. Photo reels only.',
			},
			{
				displayName: 'One Scene Per Line',
				name: 'onePerLine',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						'/source': ['script'],
					},
				},
				description:
					'Whether each line of the script is one scene. Off: the script is split into scenes at the end of each sentence.',
			},
			{
				displayName: 'Photos',
				name: 'photos',
				type: 'string',
				typeOptions: {
					rows: 3,
				},
				default: '',
				placeholder: 'e.g. https://example.com/photo-1.jpg, https://example.com/photo-2.jpg',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Your own pictures: https URLs of JPEG, PNG or WebP files (JSON2Video Storage URLs work), up to 20, one per line or separated by commas, or an expression that returns a list. They are used first, in this order, one per scene. Photo reels only.',
			},
			{
				displayName: 'Pictures Name or ID',
				name: 'pictures',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelPictures',
				},
				default: 'auto',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Where the pictures come from: chosen by the topic (Auto), stock photos, illustrations drawn in one style for the whole video, or only your own photos. Photo reels only. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Save as Template',
				name: 'saveAsTemplate',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'Whether to save the reel as a template of the account once it is done, to render it again with your own lines and pictures (Movie: Render and Wait, 1 credit a second). Its ID is in template_id. Photo reels only.',
			},
			{
				displayName: 'Stop After Step',
				name: 'stopAfter',
				type: 'options',
				options: [
					{
						name: 'Script',
						value: 'script',
						description:
							'Stop once the script is written, free of charge: review it, then use Reel: Continue',
					},
					{
						name: 'Storyboard',
						value: 'storyboard',
						description: 'Stop once the pictures and the voice-over are made. The reel is charged.',
					},
					{
						name: 'Animate',
						value: 'animate',
						description: 'Stop once the scenes are animated, before the video file is made',
					},
					{
						name: 'Export',
						value: 'export',
						description: 'Make the whole video (the default)',
					},
				],
				default: 'export',
				description:
					'Where the reel stops and waits for Reel: Continue. The reel is charged when the storyboard starts.',
			},
			{
				displayName: 'Style Name or ID',
				name: 'style',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelStyles',
					// A dependency path is read from the node's root parameters ("&" would
					// make it relative to this collection), unlike displayOptions, where a
					// root parameter needs the "/" prefix inside a collection.
					loadOptionsDependsOn: ['type'],
				},
				default: 'auto',
				description:
					'One look for the whole video: the style of the illustrations of a photo reel, or the design style of a motion reel. Auto: chosen by the topic. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Subtitles Name or ID',
				name: 'subtitles',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getReelSubtitles',
					// A dependency path is read from the node's root parameters ("&" would
					// make it relative to this collection), unlike displayOptions, where a
					// root parameter needs the "/" prefix inside a collection.
					loadOptionsDependsOn: ['type'],
				},
				default: 'boxed-word',
				description:
					'The subtitle style, or none. By default photo reels have boxed-word subtitles and motion reels none. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Template Name',
				name: 'templateName',
				type: 'string',
				default: '',
				placeholder: 'e.g. Product reel',
				displayOptions: {
					show: {
						'/type': ['photo'],
					},
				},
				description:
					'The name of the template made by Save as Template, up to 100 characters. Empty: the title of the reel.',
			},
			{
				displayName: 'Webhook URL',
				name: 'webhookUrl',
				type: 'string',
				default: '',
				placeholder: 'e.g. https://n8n.example.com/webhook/json2video-reel',
				description:
					'An https URL called with an HTTP POST each time the reel stops after a step, when it is done and if it fails. The body is the same as Reel: Get. An n8n Webhook node production URL works.',
			},
		],
	},
];

/** How the subtitles look (`subtitle_settings`): only what is added is sent. */
const subtitleSettingsCollection: INodeProperties = {
	displayName: 'Subtitle Settings',
	name: 'subtitleSettings',
	type: 'collection',
	placeholder: 'Add Setting',
	default: {},
	displayOptions: {
		show: {
			resource: ['reel'],
			operation: CREATE_OPERATIONS,
		},
	},
	description:
		'How the subtitles look. Add only what you want to change: the rest keeps the usual look of the reel. Needs subtitles on (a motion reel has none by default: set Subtitles in Options).',
	options: [
		{
			displayName: 'All Caps',
			name: 'allCaps',
			type: 'boolean',
			default: true,
			description: 'Whether to write the subtitles in capital letters',
		},
		{
			displayName: 'Box Color',
			name: 'boxColor',
			type: 'color',
			default: '#000000',
			description: 'Color of the box of the boxed-line and boxed-word subtitle styles',
		},
		{
			displayName: 'Font Name or ID',
			name: 'fontFamily',
			type: 'options',
			typeOptions: {
				loadOptionsMethod: 'getReelFonts',
				// A dependency path is read from the node's root parameters.
				loadOptionsDependsOn: ['type'],
			},
			default: '',
			description:
				'The font of the subtitles. A language the font has no letters for keeps the usual font. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		},
		{
			displayName: 'Font Size',
			name: 'fontSize',
			type: 'number',
			typeOptions: { minValue: 36, maxValue: 160 },
			default: 70,
			description: 'Height of a line of subtitles, from 36 to 160',
		},
		{
			displayName: 'Font Weight',
			name: 'fontWeight',
			type: 'number',
			typeOptions: { minValue: 100, maxValue: 900 },
			default: 700,
			description:
				'Boldness, from 100 to 900. The nearest weight the chosen font has is used. Needs a font',
		},
		{
			displayName: 'Line Color',
			name: 'lineColor',
			type: 'color',
			default: '#FFFFFF',
			description: 'Color of the other words of the line, not the one being said',
		},
		{
			displayName: 'Max Words Per Line',
			name: 'maxWordsPerLine',
			type: 'number',
			typeOptions: { minValue: 1, maxValue: 8 },
			default: 3,
			description: 'The most words shown at once, from 1 to 8',
		},
		{
			displayName: 'Outline Color',
			name: 'outlineColor',
			type: 'color',
			default: '#000000',
			description: 'Color of the outline of the letters',
		},
		{
			displayName: 'Outline Width',
			name: 'outlineWidth',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 20 },
			default: 6,
			description: 'Width of the outline, from 0 (none) to 20',
		},
		{
			displayName: 'Position',
			name: 'position',
			type: 'options',
			options: [
				{ name: 'Bottom', value: 'bottom-center' },
				{ name: 'Center', value: 'center-center' },
				{ name: 'Lower Middle', value: 'mid-bottom-center' },
				{ name: 'Top', value: 'top-center' },
				{ name: 'Upper Middle', value: 'mid-top-center' },
			],
			default: 'mid-bottom-center',
			description: 'Where the subtitles sit on the screen',
		},
		{
			displayName: 'Shadow Blur',
			name: 'shadowBlur',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 60 },
			default: 8,
			description: 'How soft the shadow is, from 0 to 60',
		},
		{
			displayName: 'Shadow Color',
			name: 'shadowColor',
			type: 'color',
			default: '#000000',
			description: 'Color of the shadow of the letters',
		},
		{
			displayName: 'Shadow Offset',
			name: 'shadowOffset',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 20 },
			default: 3,
			description: 'How far the shadow is from the letters, from 0 to 20',
		},
		{
			displayName: 'Word Color',
			name: 'wordColor',
			type: 'color',
			default: '#FFE14D',
			description: 'Color of the word being said',
		},
	],
};

const reelIdField: INodeProperties = {
	displayName: 'Reel ID',
	name: 'reelId',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. r_k3j9x0q2m8tz',
	displayOptions: {
		show: {
			resource: ['reel'],
			operation: ['get', 'continue'],
		},
	},
	description: 'The ID of the reel returned by Reel: Create. It starts with r_.',
};

const continueFields: INodeProperties[] = [
	{
		displayName: 'Stop After Step',
		name: 'stopAfter',
		type: 'options',
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: ['continue'],
			},
		},
		options: [
			{
				name: 'Storyboard',
				value: 'storyboard',
				description: 'Stop once the pictures and the voice-over are made. The reel is charged.',
			},
			{
				name: 'Animate',
				value: 'animate',
				description: 'Stop once the scenes are animated, before the video file is made',
			},
			{
				name: 'Export',
				value: 'export',
				description: 'Make the whole video',
			},
		],
		default: 'export',
		description:
			'Where the reel stops next. Starting the storyboard charges the reel (100 credits a photo reel, 1,200 a motion reel), unless it was charged before.',
	},
	{
		displayName: 'Wait for Result',
		name: 'wait',
		type: 'boolean',
		default: true,
		displayOptions: {
			show: {
				resource: ['reel'],
				operation: ['continue'],
			},
		},
		description:
			'Whether to wait until the reel stops again (done, waiting after a step, or failed) before returning. Off: return at once; get the result with Reel: Get or a webhook.',
	},
];

const simplifyField: INodeProperties = {
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	displayOptions: {
		show: {
			resource: ['reel'],
			operation: ['createAndWait', 'get', 'continue'],
		},
	},
	hint: 'Simplified output leaves out the movie JSON, the preview and the pictures of each scene. Video links work for 1 hour: use Reel: Get for fresh ones.',
	description: 'Whether to return a simplified version of the response instead of the raw data',
};

const waitOptionsCollection: INodeProperties = {
	displayName: 'Wait Options',
	name: 'waitOptions',
	type: 'collection',
	placeholder: 'Add Option',
	default: {},
	displayOptions: {
		show: {
			resource: ['reel'],
			operation: WAIT_OPERATIONS,
		},
		hide: {
			wait: [false],
		},
	},
	description: 'How long to wait for the reel, how often to check, and what to do if it fails',
	options: [
		{
			displayName: 'Fail On Reel Error',
			name: 'failOnError',
			type: 'boolean',
			default: true,
			description:
				'Whether a failed reel throws an error. Disable to return the failed reel instead and branch on its status yourself. The credits of a failed reel are given back.',
		},
		{
			displayName: 'Poll Interval',
			name: 'pollInterval',
			type: 'number',
			typeOptions: {
				minValue: 5,
				maxValue: 300,
			},
			default: 5,
			description:
				'Seconds between status checks, at least 5. The interval backs off gradually up to 30 seconds on long reels.',
		},
		{
			displayName: 'Timeout',
			name: 'timeout',
			type: 'number',
			typeOptions: {
				minValue: 30,
				maxValue: 3600,
			},
			default: 1200,
			hint: 'A motion reel takes about 10 minutes. If that outlives your n8n execution limit, use Create with a Webhook URL instead.',
			description:
				'Maximum number of seconds to wait. When exceeded the node fails but the reel keeps going: the reel ID is in the error, so you can get it later with Reel: Get.',
		},
	],
};

export const reelFields: INodeProperties[] = [
	...createFields,
	subtitleSettingsCollection,
	reelIdField,
	...continueFields,
	simplifyField,
	waitOptionsCollection,
];
