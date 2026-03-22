import type { InstantRules } from '@instantdb/react';

/**
 * Public feed: anyone can view memes, votes, and file URLs.
 * Create meme / vote / upload: signed-in only; author and voter must match auth.
 */
const rules = {
  $files: {
    allow: {
      view: 'true',
      create: 'isLoggedIn',
      delete: 'isLoggedIn',
      update: 'false',
    },
    bind: {
      isLoggedIn: 'auth.id != null',
    },
  },
  memes: {
    allow: {
      view: 'true',
      create: 'isMemeAuthor',
      update: 'false',
      delete: 'false',
    },
    bind: {
      isMemeAuthor:
        'auth.id != null && auth.id in data.ref("author.id")',
    },
  },
  votes: {
    allow: {
      view: 'true',
      create: 'isVoteVoter',
      delete: 'isVoteVoter',
      update: 'false',
    },
    bind: {
      isVoteVoter: 'auth.id != null && auth.id in data.ref("voter.id")',
    },
  },
} satisfies InstantRules;

export default rules;
