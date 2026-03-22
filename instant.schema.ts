import { i } from '@instantdb/react';

const _schema = i.schema({
  entities: {
    $files: i.entity({
      path: i.string().unique().indexed(),
      url: i.string(),
    }),
    $users: i.entity({
      email: i.string().unique().indexed(),
    }),
    memes: i.entity({
      caption: i.string().optional(),
      createdAt: i.number().indexed(),
    }),
    votes: i.entity({
      createdAt: i.number(),
    }),
  },
  links: {
    memeAuthor: {
      forward: { on: 'memes', has: 'one', label: 'author', required: true },
      reverse: { on: '$users', has: 'many', label: 'memes' },
    },
    memeImage: {
      forward: { on: 'memes', has: 'one', label: 'image', required: true },
      reverse: { on: '$files', has: 'many', label: 'memes' },
    },
    voteMeme: {
      forward: { on: 'votes', has: 'one', label: 'meme', required: true },
      reverse: { on: 'memes', has: 'many', label: 'votes' },
    },
    voteVoter: {
      forward: { on: 'votes', has: 'one', label: 'voter', required: true },
      reverse: { on: '$users', has: 'many', label: 'votes' },
    },
  },
  rooms: {},
});

type _AppSchema = typeof _schema;
interface AppSchema extends _AppSchema {}
const schema: AppSchema = _schema;

export type { AppSchema };
export default schema;
