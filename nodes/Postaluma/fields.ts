import type { INodeProperties } from 'n8n-workflow';

const on = (operation: string[], more: Record<string, string[]> = {}) => ({
	show: { resource: ['post'], operation, ...more },
});

/** What a post can also have. The same when it's changed. */
const EXTRAS: INodeProperties[] = [
	{
		displayName: 'Alt Text',
		name: 'altText',
		type: 'string',
		default: '',
		description:
			'What the image or video shows, for people who can’t see it. One line for each file, in the same order.',
		typeOptions: { rows: 2 },
	},
	{
		displayName: 'File URLs',
		name: 'fileUrls',
		type: 'string',
		default: '',
		placeholder: 'e.g. https://example.com/image.png',
		description:
			'Public https addresses of images or a video, up to 10, one on each line. They have to open the file itself.',
		typeOptions: { rows: 2 },
	},
	{
		displayName: 'First Comment',
		name: 'firstComment',
		type: 'string',
		default: '',
		description:
			'Goes under the post once it’s out, on Instagram, Facebook, YouTube, Threads, Bluesky and Mastodon',
		typeOptions: { rows: 2 },
	},
	{
		displayName: 'Input Binary Fields',
		name: 'binaryFields',
		type: 'string',
		default: 'data',
		placeholder: 'e.g. data, data2',
		description:
			'Names of the fields with files from an earlier step, with commas between them. They come before the ones from File URLs.',
		hint: 'The name of the field with the file, not the file itself',
	},
	{
		displayName: 'Label',
		name: 'label',
		type: 'string',
		default: '',
		description: 'The name of one of the labels in your project',
	},
	{
		displayName: 'Network Options (JSON)',
		name: 'networkOptions',
		type: 'json',
		default: '{\n  "telegram": { "silent": true }\n}',
		description:
			'What only one network has, by its name. All of them are in <a href="https://postaluma.com/docs/api-reference#options-of-each-network">the API reference</a>.',
	},
	{
		displayName: 'YouTube Title',
		name: 'youtubeTitle',
		type: 'string',
		default: '',
		description: 'The title of the video. YouTube needs one.',
	},
];

const REQUEST_KEY: INodeProperties = {
	displayName: 'Only Once For',
	name: 'requestKey',
	type: 'string',
	default: '',
	placeholder: 'e.g. article-812',
	description:
		'Something that stays the same when the workflow runs again, such as the ID of a row or an article. If there is a post for it already, you get that one and no second one is made.',
};

const CHANNELS: INodeProperties = {
	displayName: 'Channel Names or IDs',
	name: 'channels',
	type: 'multiOptions',
	typeOptions: { loadOptionsMethod: 'getChannels' },
	required: true,
	default: [],
	description:
		'The accounts it goes to. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};
const TEXT: INodeProperties = {
	displayName: 'Text',
	name: 'text',
	type: 'string',
	typeOptions: { rows: 4 },
	default: '',
	placeholder: 'e.g. The winter blend is back',
	description: 'The same text for all channels. Give one a text of its own in Postaluma.',
};
const TIME: INodeProperties = {
	displayName: 'Time',
	name: 'time',
	type: 'dateTime',
	required: true,
	default: '',
	description: 'In the time zone of your Postaluma project, unless the time says its own',
};
const EXTRA: INodeProperties = {
	displayName: 'Additional Fields',
	name: 'extra',
	type: 'collection',
	placeholder: 'Add Field',
	default: {},
};

export const postOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['post'] } },
	default: 'create',
	options: [
		{
			name: 'Create',
			value: 'create',
			description: 'Post now, plan a post for later or save a draft',
			action: 'Create post',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a post that hasn’t gone out yet',
			action: 'Delete post',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Retrieve a post with its links, or why it didn’t go out',
			action: 'Get post',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of posts',
			action: 'Get many posts',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Change or move a post that hasn’t gone out yet',
			action: 'Update post',
		},
	],
};

export const channelOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['channel'] } },
	default: 'getAll',
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of your channels and what each one takes',
			action: 'Get many channels',
		},
	],
};

export const postFields: INodeProperties[] = [
	{
		displayName: 'Post ID',
		name: 'postId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: on(['delete', 'get', 'update']),
	},
	{ ...CHANNELS, displayOptions: on(['create']) },
	{ ...TEXT, displayOptions: on(['create']) },
	{
		displayName: 'When',
		name: 'when',
		type: 'options',
		default: 'draft',
		displayOptions: on(['create']),
		options: [
			{
				name: 'At a Time',
				value: 'at',
				description: 'It goes out by itself at that time',
			},
			{
				name: 'Next Free Posting Time',
				value: 'next',
				description: 'The next of the posting times in your settings that has no post yet',
			},
			{
				name: 'Now',
				value: 'now',
				description: 'It goes out right away',
			},
			{
				name: 'Save as Draft',
				value: 'draft',
				description: 'Somebody looks at it and schedules it in Postaluma',
			},
		],
	},
	{ ...TIME, displayOptions: on(['create'], { when: ['at'] }) },
	{
		...EXTRA,
		displayOptions: on(['create']),
		options: [...EXTRAS, REQUEST_KEY].sort((a, b) => a.displayName.localeCompare(b.displayName)),
	},
	{
		displayName: 'Update Fields',
		name: 'extra',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: on(['update']),
		description: 'What you leave out stays as it is',
		options: [
			...EXTRAS,
			{ ...CHANNELS, required: false },
			TEXT,
			{ ...TIME, required: false },
			{
				displayName: 'Status',
				name: 'status',
				type: 'options' as const,
				default: 'scheduled',
				options: [
					{ name: 'Draft', value: 'draft' },
					{ name: 'Scheduled', value: 'scheduled' },
				],
			},
		].sort((a, b) => a.displayName.localeCompare(b.displayName)),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: on(['getAll']),
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: on(['getAll']),
		options: [
			{
				displayName: 'From',
				name: 'from',
				type: 'dateTime',
				default: '',
				description: 'Only posts from this time on',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'multiOptions',
				default: [],
				options: [
					{ name: 'Didn’t Go Out', value: 'failed' },
					{ name: 'Draft', value: 'draft' },
					{ name: 'Going Out Now', value: 'publishing' },
					{ name: 'Out on Some Channels', value: 'partial' },
					{ name: 'Published', value: 'published' },
					{ name: 'Scheduled', value: 'scheduled' },
				],
			},
			{
				displayName: 'Until',
				name: 'to',
				type: 'dateTime',
				default: '',
				description: 'Only posts before this time',
			},
		],
	},
];
