import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { channelsOf, request } from './api';

const TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	webp: 'image/webp',
	mp4: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
};

/** A list that is typed, one on each line or with commas, or comes from an expression. */
const listOf = (given: unknown, between: RegExp): string[] =>
	(Array.isArray(given) ? given : String(given ?? '').split(between))
		.map((one) => String(one).trim())
		.filter(Boolean);

/** The date field gives a text, an expression may give a date. */
const timeOf = (given: unknown): string => {
	if (given instanceof Date) return given.toISOString();
	const { toISO } = given as { toISO?: () => string };
	return typeof toISO === 'function' ? toISO.call(given) : String(given);
};

/** Sends a file of an earlier step and returns its ID. */
async function upload(this: IExecuteFunctions, index: number, field: string): Promise<string> {
	const { fileName, mimeType } = this.helpers.assertBinaryData(index, field);
	const file = await this.helpers.getBinaryDataBuffer(index, field);
	const ending = fileName?.split('.').pop()?.toLowerCase() ?? '';
	const form = new FormData();
	form.append(
		'file',
		new Blob([new Uint8Array(file)], { type: mimeType || TYPES[ending] }),
		fileName ?? 'file',
	);
	const { media } = await request.call(
		this,
		'POST',
		'/media',
		{ body: form, json: undefined },
		index,
	);
	return String((media as IDataObject).id);
}

async function mediaOf(this: IExecuteFunctions, index: number, extra: IDataObject) {
	const alts = String(extra.altText ?? '').split('\n');
	const ids: IDataObject[] = [];
	for (const field of listOf(extra.binaryFields, /[\n,]/)) {
		ids.push({ id: await upload.call(this, index, field) });
	}
	const urls = listOf(extra.fileUrls, /\s+/).map((url) => ({ url }));
	return [...ids, ...urls].map((file, i) => ({
		...file,
		...(alts[i]?.trim() ? { alt: alts[i].trim() } : {}),
	}));
}

async function targetsOf(
	this: IExecuteFunctions,
	index: number,
	ids: string[],
	extra: IDataObject,
) {
	const { networkOptions, youtubeTitle } = extra;
	if (!networkOptions && !youtubeTitle) return ids.map((id) => ({ id }));
	let given: Record<string, IDataObject>;
	try {
		given =
			typeof networkOptions === 'string'
				? JSON.parse(networkOptions)
				: ((networkOptions ?? {}) as Record<string, IDataObject>);
	} catch {
		throw new NodeOperationError(this.getNode(), 'Network Options aren’t valid JSON', {
			itemIndex: index,
		});
	}
	const channels = await channelsOf.call(this);
	return ids.map((id) => {
		const network = channels.find((channel) => channel.id === id)?.network ?? '';
		const options = {
			...given[network],
			...(network === 'youtube' && youtubeTitle ? { title: youtubeTitle } : {}),
		};
		return { id, ...(Object.keys(options).length ? { options } : {}) };
	});
}

/** The fields that a new post and a changed one share. */
async function bodyOf(
	this: IExecuteFunctions,
	index: number,
	ids: string[] | undefined,
	extra: IDataObject,
): Promise<IDataObject> {
	const { firstComment, label } = extra;
	const media = await mediaOf.call(this, index, extra);
	return {
		...(ids ? { channels: await targetsOf.call(this, index, ids, extra) } : {}),
		...(media.length ? { media } : {}),
		...(firstComment ? { first_comment: { text: firstComment } } : {}),
		...(label ? { label } : {}),
	};
}

/**
 * The same step of the same run, however often n8n tries it. A loop comes by
 * several times in one run, so the turn counts too.
 */
function keyOf(this: IExecuteFunctions, index: number): string {
	const turn = this.evaluateExpression('{{ $runIndex }}', index);
	return ['n8n', this.getWorkflow().id, this.getExecutionId(), this.getNode().id, turn, index].join(
		'-',
	);
}

export async function createPost(this: IExecuteFunctions, index: number) {
	const extra = this.getNodeParameter('extra', index, {}) as IDataObject;
	const when = this.getNodeParameter('when', index) as string;
	const channels = listOf(this.getNodeParameter('channels', index), /[\s,]+/);
	const time =
		when === 'at'
			? timeOf(this.getNodeParameter('time', index))
			: when === 'draft'
				? undefined
				: when;
	const body = {
		text: this.getNodeParameter('text', index) as string,
		...(await bodyOf.call(this, index, channels, extra)),
		...(time ? { time } : {}),
	};
	const key = String(extra.requestKey || '').trim() || keyOf.call(this, index);
	const { post, notes } = await request.call(
		this,
		'POST',
		'/posts',
		{ body, headers: { 'Idempotency-Key': encodeURIComponent(key) } },
		index,
	);
	return { ...(post as IDataObject), notes };
}

export async function updatePost(this: IExecuteFunctions, index: number, id: string) {
	const extra = this.getNodeParameter('extra', index, {}) as IDataObject;
	const { text, status, time } = extra;
	let ids = extra.channels ? listOf(extra.channels, /[\s,]+/) : undefined;
	if (!ids?.length && (extra.networkOptions || extra.youtubeTitle)) {
		const { post } = await request.call(this, 'GET', `/posts/${id}`, {}, index);
		ids = ((post as IDataObject).channels as IDataObject[]).map((channel) => String(channel.id));
	}
	const body = {
		...(await bodyOf.call(this, index, ids?.length ? ids : undefined, extra)),
		...(text ? { text } : {}),
		...(time ? { time: timeOf(time) } : {}),
		...(status ? { save_as: status } : {}),
	};
	const { post, notes } = await request.call(this, 'PATCH', `/posts/${id}`, { body }, index);
	return { ...(post as IDataObject), notes: notes ?? [] };
}

export async function listPosts(this: IExecuteFunctions, index: number) {
	const { status, from, to } = this.getNodeParameter('filters', index, {}) as IDataObject;
	const { posts } = await request.call(
		this,
		'GET',
		'/posts',
		{
			qs: {
				limit: this.getNodeParameter('limit', index) as number,
				...((status as string[] | undefined)?.length
					? { status: (status as string[]).join(',') }
					: {}),
				...(from ? { from: timeOf(from) } : {}),
				...(to ? { to: timeOf(to) } : {}),
			},
		},
		index,
	);
	return posts as IDataObject[];
}
