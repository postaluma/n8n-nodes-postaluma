# Postaluma for n8n

Plan and publish social media posts from your n8n workflows with [Postaluma](https://postaluma.com). One step posts to all the accounts you connected there.

## Installation

> The package isn’t on npm yet. Until it is, use n8n’s “HTTP Request” step: [how that works](https://postaluma.com/integrations/n8n).

In n8n, open **Settings → Community Nodes → Install** and enter `@postaluma/n8n-nodes-postaluma`. More in [n8n's guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. In Postaluma, open **Settings**, find **API** and press **New key**.
2. In n8n, add a credential **Postaluma API** and paste the key.

A key opens one project. For a second project, add a second credential.

## Operations

**Post**

- **Create**: post now, at a time, at your next free posting time, or save a draft
- **Get**, **Get Many**, **Update**, **Delete**

**Channel**

- **Get Many**: your accounts and what each network takes

**Postaluma Trigger** starts a workflow when a post is out, is out on some channels only, or didn't go out.

## Good to know

- Images and videos come from an earlier step ("Input Binary Fields") or from a public address ("File URLs").
- When n8n tries a step again, no second post is made. To stop that across runs too, fill in **Only Once For** with something that stays the same, such as the ID of a row.
- TikTok posts are saved as drafts. TikTok wants a person to choose who can see each one.
- If a network would refuse a post, nothing is saved and the step says why.

## Compatibility

Tested with n8n 1.123.0.

## Resources

- [Postaluma and n8n](https://postaluma.com/integrations/n8n)
- [The API](https://postaluma.com/docs/api)

## License

[MIT](LICENSE.md)
