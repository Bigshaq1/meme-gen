'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { id as instantId } from '@instantdb/react';
import { db } from '@/lib/db';
type MemeRow = {
  id: string;
  caption?: string;
  createdAt?: number;
  author?: { id?: string; email?: string } | null;
  image?: { id?: string; url?: string } | null;
  votes?: Array<{
    id: string;
    voter?: { id?: string } | null;
  }> | null;
};

export function FeedGallery() {
  const [lightbox, setLightbox] = useState<MemeRow | null>(null);
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalEl(document.body);
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [lightbox]);

  const { isLoading, error, data } = db.useQuery({
    memes: {
      $: { order: { createdAt: 'desc' } },
      author: {},
      image: {},
      votes: { voter: {} },
    },
  });

  const { user } = db.useAuth();

  const toggleVote = useCallback(
    async (meme: MemeRow) => {
      if (!user) return;
      const myVote = meme.votes?.find((v) => v.voter?.id === user.id);
      if (myVote) {
        await db.transact(db.tx.votes[myVote.id].delete());
        return;
      }
      const voteId = instantId();
      await db.transact([
        db.tx.votes[voteId].update({ createdAt: Date.now() }),
        db.tx.votes[voteId].link({ meme: meme.id, voter: user.id }),
      ]);
    },
    [user],
  );

  const rows = useMemo(() => {
    const memes = (data?.memes ?? []) as MemeRow[];
    return memes.map((m) => {
      const count = m.votes?.length ?? 0;
      const mine = user ? m.votes?.some((v) => v.voter?.id === user.id) : false;
      return { m, count, mine };
    });
  }, [data?.memes, user]);

  if (isLoading) {
    return (
      <div className="page-feed">
        <p className="page-feed__sub">Loading gallery…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-feed">
        <p className="auth-error">{error.message}</p>
      </div>
    );
  }

  const lightboxNode =
    lightbox && portalEl
      ? createPortal(
          <div className="feed-lightbox" role="dialog" aria-modal="true" aria-label="Meme full screen">
            <button
              type="button"
              className="feed-lightbox__backdrop"
              aria-label="Close"
              onClick={() => setLightbox(null)}
            />
            <button
              type="button"
              className="feed-lightbox__close"
              aria-label="Close"
              onClick={() => setLightbox(null)}
            >
              ×
            </button>
            <div className="feed-lightbox__frame">
              {lightbox.image?.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote Instant Storage URL
                <img className="feed-lightbox__img" src={lightbox.image.url} alt="" />
              ) : null}
              {lightbox.caption ? (
                <p className="feed-lightbox__caption">{lightbox.caption}</p>
              ) : null}
            </div>
          </div>,
          portalEl,
        )
      : null;

  return (
    <div className="page-feed">
      <h1 className="page-feed__title">Gallery</h1>
      <p className="page-feed__sub">Newest memes from the community. Sign in to upvote. Tap a meme to view full screen.</p>

      {rows.length === 0 ? (
        <div className="empty-feed">No memes yet. Create one and post it from the Create tab.</div>
      ) : (
        <div className="feed-grid">
          {rows.map(({ m, count, mine }) => (
            <article key={m.id} className="feed-card">
              <button
                type="button"
                className="feed-card__img-wrap"
                onClick={() => setLightbox(m)}
                aria-label="View meme full screen"
              >
                {m.image?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="feed-card__img" src={m.image.url} alt="" />
                ) : (
                  <div className="feed-card__img" />
                )}
              </button>
              <div className="feed-card__meta">
                <p className="feed-card__caption">{m.caption || ' '}</p>
                <div className="feed-card__vote">
                  <button
                    type="button"
                    disabled={!user}
                    title={user ? (mine ? 'Remove upvote' : 'Upvote') : 'Sign in to upvote'}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleVote(m);
                    }}
                    aria-pressed={mine}
                  >
                    {mine ? '♥' : '♡'}
                  </button>
                  <span className="feed-card__vote-count">{count}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {lightboxNode}
    </div>
  );
}
